import csv
import io
import json
import math
import uuid
from datetime import datetime, timezone
from typing import Optional

import pandas as pd
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlalchemy import desc, asc, or_
from sqlalchemy.orm import Session, joinedload

from app.auth.limiter import limiter
from app.auth.security import get_current_user
from app.config import settings
from app.database.connection import get_db
from app.ml.predictor import predictor
from app.models.entities import Transaction, User
from app.schemas.schemas import (
    BatchUploadSummary,
    PaginatedTransactionsResponse,
    TransactionAnalyzeRequest,
    TransactionResponse,
)
from app.services.core import (
    create_alert_if_needed,
    get_thresholds,
    log_audit,
    serialize_transaction,
)

router = APIRouter(prefix="/api/transactions", tags=["Transactions"])


def _generate_uid(prefix: str = "TXN") -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8].upper()}"


def _parse_bool(val, default: bool = False) -> bool:
    if val is None or (isinstance(val, float) and math.isnan(val)):
        return default
    if isinstance(val, bool):
        return val
    s = str(val).strip().lower()
    if s in ("1", "true", "yes", "y"):
        return True
    if s in ("0", "false", "no", "n"):
        return False
    return default


@router.post("/analyze", response_model=TransactionResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("60/minute")
def analyze_transaction(
    request: Request,
    payload: TransactionAnalyzeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    susp_th, high_th = get_thresholds(db)

    ts = payload.transaction_timestamp or datetime.now(timezone.utc)
    if ts.tzinfo is None:
        ts = ts.replace(tzinfo=timezone.utc)

    tx_hour = payload.transaction_hour if payload.transaction_hour is not None else ts.hour
    tx_uid = payload.transaction_id.strip() if payload.transaction_id else _generate_uid("TXN")

    if db.query(Transaction).filter(Transaction.transaction_uid == tx_uid).first():
        tx_uid = _generate_uid("TXN")

    ml_input = {
        "amount": float(payload.amount),
        "transaction_type": payload.transaction_type.strip(),
        "merchant_category": payload.merchant_category.strip() or "Retail",
        "location": (payload.location or "Mumbai, IN").strip(),
        "is_international": int(payload.is_international),
        "device_type": payload.device_type.strip() or "Web",
        "transaction_hour": int(tx_hour),
        "day_of_week": ts.weekday(),
        "account_age_days": int(payload.account_age_days),
        "tx_count_last_24h": int(payload.tx_count_last_24h),
        "avg_amount_last_30d": float(payload.avg_amount_last_30d or 150.0),
        "is_new_device": int(payload.is_new_device),
        "distance_from_home_km": float(payload.distance_from_home_km),
        "timestamp": ts.isoformat(),
    }

    result = predictor.predict_one(
        ml_input,
        suspicious_threshold=susp_th,
        high_risk_threshold=high_th,
    )

    tx = Transaction(
        transaction_uid=tx_uid,
        user_id=current_user.id,
        amount=ml_input["amount"],
        transaction_type=ml_input["transaction_type"],
        merchant_category=ml_input["merchant_category"],
        location=ml_input["location"],
        is_international=bool(ml_input["is_international"]),
        device_type=ml_input["device_type"],
        transaction_hour=ml_input["transaction_hour"],
        day_of_week=ml_input["day_of_week"],
        account_age_days=ml_input["account_age_days"],
        tx_count_last_24h=ml_input["tx_count_last_24h"],
        avg_amount_last_30d=ml_input["avg_amount_last_30d"],
        is_new_device=bool(ml_input["is_new_device"]),
        distance_from_home_km=ml_input["distance_from_home_km"],
        transaction_timestamp=ts,
        source="manual",
        prediction=result["prediction"],
        risk_level=result["risk_level"],
        risk_score=result["risk_score"],
        rf_score=result["rf_score"],
        iso_score=result["iso_score"],
        risk_reasons=json.dumps(result["reasons"]),
        model_version=result["model_version"],
    )
    db.add(tx)
    db.commit()
    db.refresh(tx)

    create_alert_if_needed(db, tx, result["reasons"], high_th)
    db.commit()

    log_audit(
        db,
        action="TRANSACTION_ANALYZED",
        user_id=current_user.id,
        details=f"{tx.transaction_uid}: ${tx.amount:,.2f} {tx.transaction_type} -> {tx.prediction} ({tx.risk_score}%)",
    )

    return TransactionResponse(**serialize_transaction(tx))


@router.post("/upload-csv", response_model=BatchUploadSummary)
@limiter.limit("15/minute")
async def upload_csv(
    request: Request,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only .csv files are accepted.",
        )

    content = await file.read()
    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    if len(content) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded CSV file is empty.",
        )
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds the {settings.MAX_UPLOAD_SIZE_MB} MB upload limit.",
        )

    try:
        df = pd.read_csv(io.BytesIO(content))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Could not parse CSV file: {str(exc)}",
        )

    if df.empty:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="CSV file contains headers but no transaction rows.",
        )

    # Normalize column names
    df.columns = [str(c).strip().lower().replace(" ", "_") for c in df.columns]

    if "amount" not in df.columns:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="CSV must include at least an 'amount' column (recommended: amount, transaction_type, merchant_category, timestamp).",
        )

    if len(df) > settings.MAX_CSV_ROWS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"CSV contains {len(df)} rows; maximum allowed per batch is {settings.MAX_CSV_ROWS}.",
        )

    records = []
    meta = []
    sample_errors = []
    skipped = 0

    for idx, row in df.iterrows():
        raw_amount = pd.to_numeric(row.get("amount"), errors="coerce")
        if pd.isna(raw_amount) or float(raw_amount) <= 0:
            skipped += 1
            if len(sample_errors) < 5:
                sample_errors.append(f"Row {idx + 2}: invalid or non-positive amount")
            continue

        raw_ts = row.get("timestamp") if "timestamp" in df.columns else row.get("transaction_timestamp")
        try:
            if pd.notna(raw_ts):
                ts = pd.to_datetime(raw_ts, utc=True).to_pydatetime()
            else:
                ts = datetime.now(timezone.utc)
        except Exception:
            ts = datetime.now(timezone.utc)

        tx_uid_raw = row.get("transaction_id") if "transaction_id" in df.columns else None
        tx_uid = (
            str(tx_uid_raw).strip()
            if pd.notna(tx_uid_raw) and str(tx_uid_raw).strip()
            else _generate_uid("CSV")
        )
        # Ensure uniqueness inside DB
        if db.query(Transaction).filter(Transaction.transaction_uid == tx_uid).first():
            tx_uid = f"{tx_uid}-{uuid.uuid4().hex[:4].upper()}"

        tx_type = str(row.get("transaction_type")).strip() if pd.notna(row.get("transaction_type")) else "Online Payment"
        merchant = str(row.get("merchant_category")).strip() if pd.notna(row.get("merchant_category")) else "Retail"
        location = str(row.get("location")).strip() if pd.notna(row.get("location")) else "Mumbai, IN"
        device = str(row.get("device_type")).strip() if pd.notna(row.get("device_type")) else "Web"

        raw_hour = pd.to_numeric(row.get("transaction_hour"), errors="coerce") if "transaction_hour" in df.columns else None
        tx_hour = int(raw_hour) if raw_hour is not None and pd.notna(raw_hour) and 0 <= int(raw_hour) <= 23 else ts.hour

        raw_age = pd.to_numeric(row.get("account_age_days"), errors="coerce") if "account_age_days" in df.columns else None
        raw_vel = pd.to_numeric(row.get("tx_count_last_24h"), errors="coerce") if "tx_count_last_24h" in df.columns else None
        raw_avg = pd.to_numeric(row.get("avg_amount_last_30d"), errors="coerce") if "avg_amount_last_30d" in df.columns else None
        raw_dist = pd.to_numeric(row.get("distance_from_home_km"), errors="coerce") if "distance_from_home_km" in df.columns else None

        rec = {
            "amount": float(raw_amount),
            "transaction_type": tx_type or "Online Payment",
            "merchant_category": merchant or "Retail",
            "location": location or "Mumbai, IN",
            "is_international": int(_parse_bool(row.get("is_international"), False)),
            "device_type": device or "Web",
            "transaction_hour": tx_hour,
            "day_of_week": ts.weekday(),
            "account_age_days": int(raw_age) if raw_age is not None and pd.notna(raw_age) else 365,
            "tx_count_last_24h": int(raw_vel) if raw_vel is not None and pd.notna(raw_vel) else 2,
            "avg_amount_last_30d": float(raw_avg) if raw_avg is not None and pd.notna(raw_avg) else 180.0,
            "is_new_device": int(_parse_bool(row.get("is_new_device"), False)),
            "distance_from_home_km": float(raw_dist) if raw_dist is not None and pd.notna(raw_dist) else 15.0,
            "timestamp": ts.isoformat(),
        }
        records.append(rec)
        meta.append((tx_uid, ts))

    if not records:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No valid transaction rows found in CSV file.",
        )

    susp_th, high_th = get_thresholds(db)
    preds = predictor.predict_batch(
        records,
        suspicious_threshold=susp_th,
        high_risk_threshold=high_th,
    )

    created_txs = []
    seen_uids = set()
    normal_count = 0
    suspicious_count = 0
    high_risk_count = 0
    alerts_created = 0

    for rec, pred, (uid, ts) in zip(records, preds, meta):
        final_uid = uid
        if final_uid in seen_uids:
            final_uid = f"{uid}-{uuid.uuid4().hex[:4].upper()}"
        seen_uids.add(final_uid)

        tx = Transaction(
            transaction_uid=final_uid,
            user_id=current_user.id,
            amount=rec["amount"],
            transaction_type=rec["transaction_type"],
            merchant_category=rec["merchant_category"],
            location=rec["location"],
            is_international=bool(rec["is_international"]),
            device_type=rec["device_type"],
            transaction_hour=rec["transaction_hour"],
            day_of_week=rec["day_of_week"],
            account_age_days=rec["account_age_days"],
            tx_count_last_24h=rec["tx_count_last_24h"],
            avg_amount_last_30d=rec["avg_amount_last_30d"],
            is_new_device=bool(rec["is_new_device"]),
            distance_from_home_km=rec["distance_from_home_km"],
            transaction_timestamp=ts,
            source="csv",
            prediction=pred["prediction"],
            risk_level=pred["risk_level"],
            risk_score=pred["risk_score"],
            rf_score=pred["rf_score"],
            iso_score=pred["iso_score"],
            risk_reasons=json.dumps(pred["reasons"]),
            model_version=pred["model_version"],
        )
        db.add(tx)
        created_txs.append((tx, pred["reasons"]))

        if pred["prediction"] == "Suspicious":
            suspicious_count += 1
            if pred["risk_level"] == "High":
                high_risk_count += 1
        else:
            normal_count += 1

    db.commit()

    serialized_preview = []
    for tx, reasons in created_txs:
        db.refresh(tx)
        if create_alert_if_needed(db, tx, reasons, high_th):
            alerts_created += 1
        if len(serialized_preview) < 100:
            serialized_preview.append(TransactionResponse(**serialize_transaction(tx)))
    db.commit()

    log_audit(
        db,
        action="CSV_BATCH_ANALYZED",
        user_id=current_user.id,
        details=f"File '{file.filename}': {len(created_txs)} processed, {suspicious_count} suspicious, {alerts_created} alerts created.",
    )

    return BatchUploadSummary(
        filename=file.filename,
        total_rows=int(len(df)),
        processed_rows=len(created_txs),
        skipped_rows=skipped,
        normal_count=normal_count,
        suspicious_count=suspicious_count,
        high_risk_count=high_risk_count,
        alerts_created=alerts_created,
        model_version=predictor.version or "v1.0.0",
        sample_errors=sample_errors,
        results=serialized_preview,
    )


def _apply_filters(
    query,
    current_user: User,
    search: Optional[str],
    prediction: Optional[str],
    transaction_type: Optional[str],
    risk_level: Optional[str],
    min_amount: Optional[float],
    max_amount: Optional[float],
    scope: str,
):
    # Enforce user data isolation on backend
    if current_user.role != "admin" or scope == "mine":
        query = query.filter(Transaction.user_id == current_user.id)

    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                Transaction.transaction_uid.ilike(term),
                Transaction.transaction_type.ilike(term),
                Transaction.merchant_category.ilike(term),
                Transaction.location.ilike(term),
            )
        )
    if prediction and prediction != "All":
        query = query.filter(Transaction.prediction == prediction)
    if transaction_type and transaction_type != "All":
        query = query.filter(Transaction.transaction_type == transaction_type)
    if risk_level and risk_level != "All":
        query = query.filter(Transaction.risk_level == risk_level)
    if min_amount is not None:
        query = query.filter(Transaction.amount >= min_amount)
    if max_amount is not None:
        query = query.filter(Transaction.amount <= max_amount)
    return query


@router.get("", response_model=PaginatedTransactionsResponse)
def list_transactions(
    search: Optional[str] = None,
    prediction: Optional[str] = None,
    transaction_type: Optional[str] = None,
    risk_level: Optional[str] = None,
    min_amount: Optional[float] = None,
    max_amount: Optional[float] = None,
    scope: str = Query(default="all", pattern="^(all|mine)$"),
    sort_by: str = Query(default="transaction_timestamp", pattern="^(transaction_timestamp|amount|risk_score|created_at)$"),
    sort_dir: str = Query(default="desc", pattern="^(asc|desc)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=15, ge=5, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Transaction).options(joinedload(Transaction.user))
    query = _apply_filters(
        query,
        current_user,
        search,
        prediction,
        transaction_type,
        risk_level,
        min_amount,
        max_amount,
        scope,
    )

    total = query.count()
    sort_col = getattr(Transaction, sort_by)
    order_fn = desc if sort_dir == "desc" else asc
    items = (
        query.order_by(order_fn(sort_col))
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    return PaginatedTransactionsResponse(
        items=[TransactionResponse(**serialize_transaction(tx)) for tx in items],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=max(1, math.ceil(total / page_size)),
    )


@router.get("/export/csv")
def export_transactions_csv(
    search: Optional[str] = None,
    prediction: Optional[str] = None,
    transaction_type: Optional[str] = None,
    risk_level: Optional[str] = None,
    scope: str = Query(default="all", pattern="^(all|mine)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Transaction).options(joinedload(Transaction.user))
    query = _apply_filters(
        query, current_user, search, prediction, transaction_type, risk_level, None, None, scope
    )
    rows = query.order_by(Transaction.transaction_timestamp.desc()).limit(5000).all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "transaction_id",
            "amount",
            "transaction_type",
            "merchant_category",
            "location",
            "device_type",
            "is_international",
            "is_new_device",
            "tx_count_last_24h",
            "timestamp",
            "prediction",
            "risk_level",
            "risk_score",
            "rf_score",
            "iso_score",
            "model_version",
            "reasons",
        ]
    )
    for tx in rows:
        try:
            reasons_text = " | ".join(json.loads(tx.risk_reasons or "[]"))
        except Exception:
            reasons_text = ""
        writer.writerow(
            [
                tx.transaction_uid,
                f"{tx.amount:.2f}",
                tx.transaction_type,
                tx.merchant_category,
                tx.location or "",
                tx.device_type,
                tx.is_international,
                tx.is_new_device,
                tx.tx_count_last_24h,
                tx.transaction_timestamp.isoformat(),
                tx.prediction,
                tx.risk_level,
                f"{tx.risk_score:.2f}",
                f"{tx.rf_score:.2f}",
                f"{tx.iso_score:.2f}",
                tx.model_version,
                reasons_text,
            ]
        )

    buf.seek(0)
    filename = f"fraud_report_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/sample-csv")
def download_sample_csv(current_user: User = Depends(get_current_user)):
    """Provide a clean CSV template with example normal & suspicious transactions."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "transaction_id",
            "amount",
            "transaction_type",
            "merchant_category",
            "location",
            "is_international",
            "device_type",
            "account_age_days",
            "tx_count_last_24h",
            "avg_amount_last_30d",
            "is_new_device",
            "distance_from_home_km",
            "timestamp",
        ]
    )
    now = datetime.now(timezone.utc).isoformat()
    writer.writerow(["DEMO-001", "85.50", "UPI", "Grocery", "Mumbai, IN", "0", "Mobile", "640", "2", "110.00", "0", "3.2", now])
    writer.writerow(["DEMO-002", "240.00", "Card", "Food & Dining", "Bengaluru, IN", "0", "POS", "420", "1", "210.00", "0", "8.0", now])
    writer.writerow(["DEMO-003", "7850.00", "Wire Transfer", "Crypto", "Lagos, NG", "1", "Unknown", "22", "11", "180.00", "1", "7400.0", "2026-12-25T02:15:00+00:00"])
    writer.writerow(["DEMO-004", "4200.00", "Online Payment", "Gambling", "Dubai, AE", "1", "Web", "45", "9", "250.00", "1", "1950.0", "2026-12-25T01:40:00+00:00"])
    writer.writerow(["DEMO-005", "145.99", "Online Payment", "Electronics", "Pune, IN", "0", "Web", "890", "3", "190.00", "0", "12.5", now])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="sample_transactions.csv"'},
    )


@router.get("/{tx_id}", response_model=TransactionResponse)
def get_transaction(
    tx_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tx = (
        db.query(Transaction)
        .options(joinedload(Transaction.user))
        .filter(Transaction.id == tx_id)
        .first()
    )
    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found.")
    if current_user.role != "admin" and tx.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied to this transaction.")
    return TransactionResponse(**serialize_transaction(tx))
