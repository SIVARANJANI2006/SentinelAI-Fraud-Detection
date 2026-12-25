import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import pandas as pd
from sqlalchemy.orm import Session

from app.auth.security import hash_password
from app.config import MODELS_DIR, settings
from app.ml.predictor import predictor
from app.ml.trainer import DEFAULT_DATASET_PATH, ensure_dataset_exists
from app.models.entities import (
    Alert,
    AuditLog,
    ModelVersion,
    SystemSetting,
    Transaction,
    User,
)


def log_audit(
    db: Session,
    action: str,
    user_id: Optional[int] = None,
    details: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> None:
    entry = AuditLog(
        user_id=user_id,
        action=action,
        details=details,
        ip_address=ip_address,
    )
    db.add(entry)
    db.commit()


def get_thresholds(db: Session) -> Tuple[float, float]:
    susp = db.query(SystemSetting).filter(SystemSetting.key == "suspicious_threshold").first()
    high = db.query(SystemSetting).filter(SystemSetting.key == "high_risk_threshold").first()
    s_val = float(susp.value) if susp else settings.DEFAULT_SUSPICIOUS_THRESHOLD
    h_val = float(high.value) if high else settings.DEFAULT_HIGH_RISK_THRESHOLD
    return s_val, h_val


def set_thresholds(db: Session, suspicious_threshold: float, high_risk_threshold: float) -> Tuple[float, float]:
    for key, val, desc in [
        ("suspicious_threshold", str(round(suspicious_threshold, 2)), "Minimum risk score to flag a transaction as Suspicious"),
        ("high_risk_threshold", str(round(high_risk_threshold, 2)), "Minimum risk score to classify an alert as High/Critical"),
    ]:
        row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
        if row:
            row.value = val
        else:
            db.add(SystemSetting(key=key, value=val, description=desc))
    db.commit()
    return suspicious_threshold, high_risk_threshold


def serialize_transaction(tx: Transaction) -> Dict[str, Any]:
    try:
        reasons = json.loads(tx.risk_reasons or "[]")
    except Exception:
        reasons = []
    return {
        "id": tx.id,
        "transaction_uid": tx.transaction_uid,
        "user_id": tx.user_id,
        "user_email": tx.user.email if tx.user else None,
        "amount": round(float(tx.amount), 2),
        "transaction_type": tx.transaction_type,
        "merchant_category": tx.merchant_category,
        "location": tx.location,
        "is_international": bool(tx.is_international),
        "device_type": tx.device_type,
        "transaction_hour": tx.transaction_hour,
        "account_age_days": int(tx.account_age_days),
        "tx_count_last_24h": int(tx.tx_count_last_24h),
        "avg_amount_last_30d": round(float(tx.avg_amount_last_30d), 2),
        "is_new_device": bool(tx.is_new_device),
        "distance_from_home_km": round(float(tx.distance_from_home_km), 1),
        "transaction_timestamp": tx.transaction_timestamp,
        "source": tx.source,
        "prediction": tx.prediction,
        "risk_level": tx.risk_level,
        "risk_score": round(float(tx.risk_score), 2),
        "rf_score": round(float(tx.rf_score), 2),
        "iso_score": round(float(tx.iso_score), 2),
        "risk_reasons": reasons,
        "model_version": tx.model_version,
        "created_at": tx.created_at,
    }


def serialize_alert(alert: Alert) -> Dict[str, Any]:
    try:
        reasons = json.loads(alert.reasons or "[]")
    except Exception:
        reasons = []
    tx = alert.transaction
    return {
        "id": alert.id,
        "transaction_id": alert.transaction_id,
        "transaction_uid": tx.transaction_uid if tx else "",
        "user_id": alert.user_id,
        "user_email": alert.user.email if alert.user else None,
        "amount": round(float(tx.amount), 2) if tx else 0.0,
        "transaction_type": tx.transaction_type if tx else "",
        "merchant_category": tx.merchant_category if tx else "",
        "location": tx.location if tx else None,
        "severity": alert.severity,
        "status": alert.status,
        "risk_score": round(float(alert.risk_score), 2),
        "title": alert.title,
        "reasons": reasons,
        "admin_notes": alert.admin_notes,
        "created_at": alert.created_at,
        "updated_at": alert.updated_at,
    }


def create_alert_if_needed(
    db: Session,
    tx: Transaction,
    reasons: List[str],
    high_risk_threshold: float,
) -> Optional[Alert]:
    if tx.prediction != "Suspicious":
        return None
    if tx.risk_score >= max(88.0, high_risk_threshold + 10.0):
        severity = "Critical"
    elif tx.risk_score >= high_risk_threshold:
        severity = "High"
    else:
        severity = "Medium"

    title = (
        f"{severity} Risk {tx.transaction_type} "
        f"(${tx.amount:,.2f}) — {tx.merchant_category}"
    )
    alert = Alert(
        transaction_id=tx.id,
        user_id=tx.user_id,
        severity=severity,
        status="Open",
        risk_score=tx.risk_score,
        title=title,
        reasons=json.dumps(reasons),
        created_at=tx.transaction_timestamp,
        updated_at=tx.transaction_timestamp,
    )
    db.add(alert)
    return alert


def register_model_version_in_db(db: Session, metadata: Dict[str, Any], set_active: bool = True) -> ModelVersion:
    if set_active:
        db.query(ModelVersion).update({ModelVersion.is_active: False})

    metrics = metadata.get("metrics", {})
    existing = db.query(ModelVersion).filter(ModelVersion.version == metadata["version"]).first()
    trained_at_raw = metadata.get("trained_at")
    try:
        trained_at = datetime.fromisoformat(trained_at_raw) if trained_at_raw else datetime.now(timezone.utc)
    except Exception:
        trained_at = datetime.now(timezone.utc)

    if existing:
        existing.is_active = set_active
        existing.accuracy = float(metrics.get("accuracy", 0.0))
        existing.precision = float(metrics.get("precision", 0.0))
        existing.recall = float(metrics.get("recall", 0.0))
        existing.f1_score = float(metrics.get("f1_score", 0.0))
        existing.roc_auc = float(metrics.get("roc_auc", 0.0))
        existing.total_samples = int(metadata.get("total_samples", 0))
        existing.fraud_rate = float(metadata.get("fraud_rate", 0.0))
        existing.metadata_json = json.dumps(metadata)
        existing.notes = metadata.get("notes")
        existing.trained_at = trained_at
        db.commit()
        db.refresh(existing)
        return existing

    mv = ModelVersion(
        version=metadata["version"],
        algorithm=metadata.get("algorithm", "RandomForest + IsolationForest"),
        dataset_name=metadata.get("dataset_name", "transactions_synthetic.csv"),
        is_active=set_active,
        accuracy=float(metrics.get("accuracy", 0.0)),
        precision=float(metrics.get("precision", 0.0)),
        recall=float(metrics.get("recall", 0.0)),
        f1_score=float(metrics.get("f1_score", 0.0)),
        roc_auc=float(metrics.get("roc_auc", 0.0)),
        total_samples=int(metadata.get("total_samples", 0)),
        fraud_rate=float(metadata.get("fraud_rate", 0.0)),
        metadata_json=json.dumps(metadata),
        artifact_path=metadata.get("artifact_path", f"models/{metadata['version']}"),
        notes=metadata.get("notes"),
        trained_at=trained_at,
    )
    db.add(mv)
    db.commit()
    db.refresh(mv)
    return mv


def sync_disk_models_to_db(db: Session) -> None:
    predictor.ensure_loaded()
    active_ver = predictor.version
    if not MODELS_DIR.exists():
        return
    for child in sorted(MODELS_DIR.iterdir()):
        if not child.is_dir():
            continue
        meta_file = child / "metadata.json"
        if not meta_file.exists():
            continue
        try:
            meta = json.loads(meta_file.read_text(encoding="utf-8"))
        except Exception:
            continue
        exists = db.query(ModelVersion).filter(ModelVersion.version == meta["version"]).first()
        if not exists:
            register_model_version_in_db(db, meta, set_active=(meta["version"] == active_ver))


def seed_initial_data(db: Session) -> None:
    """Seed default settings, ML model metadata, demo accounts, and realistic historical transactions."""
    # 1. Default thresholds
    get_thresholds_exists = db.query(SystemSetting).count()
    if get_thresholds_exists == 0:
        set_thresholds(
            db,
            settings.DEFAULT_SUSPICIOUS_THRESHOLD,
            settings.DEFAULT_HIGH_RISK_THRESHOLD,
        )

    # 2. Ensure model loaded & synced
    sync_disk_models_to_db(db)

    # 3. Seed demo users
    admin = db.query(User).filter(User.email == settings.SEED_ADMIN_EMAIL.lower()).first()
    if not admin:
        admin = User(
            full_name="System Administrator",
            email=settings.SEED_ADMIN_EMAIL.lower(),
            password_hash=hash_password(settings.SEED_ADMIN_PASSWORD),
            role="admin",
            is_active=True,
        )
        db.add(admin)
        db.commit()
        db.refresh(admin)

    analyst = db.query(User).filter(User.email == settings.SEED_USER_EMAIL.lower()).first()
    if not analyst:
        analyst = User(
            full_name="Priya Sharma",
            email=settings.SEED_USER_EMAIL.lower(),
            password_hash=hash_password(settings.SEED_USER_PASSWORD),
            role="user",
            is_active=True,
        )
        db.add(analyst)
        db.commit()
        db.refresh(analyst)

    # 4. Seed realistic sample transactions (scored by the real ML pipeline!) if empty
    if db.query(Transaction).count() > 0:
        return

    dataset_path = ensure_dataset_exists(DEFAULT_DATASET_PATH)
    df = pd.read_csv(dataset_path)
    # Take a balanced recent slice so charts & fraud alerts look rich and informative
    fraud_rows = df[df["is_fraud"] == 1].head(42)
    normal_rows = df[df["is_fraud"] == 0].head(228)
    sample_df = pd.concat([fraud_rows, normal_rows], ignore_index=True)
    sample_df = sample_df.sample(frac=1.0, random_state=42).reset_index(drop=True)

    susp_th, high_th = get_thresholds(db)

    records: List[Dict[str, Any]] = []
    parsed_meta: List[Tuple[str, datetime]] = []

    for i, row in sample_df.iterrows():
        raw_ts = row.get("timestamp")
        try:
            ts = datetime.fromisoformat(str(raw_ts))
            if ts.tzinfo is None:
                ts = ts.replace(tzinfo=timezone.utc)
        except Exception:
            ts = datetime.now(timezone.utc)

        uid = f"TXN-{100001 + i}"
        rec = {
            "amount": float(row["amount"]) if pd.notna(row["amount"]) else 120.0,
            "transaction_type": str(row["transaction_type"]) if pd.notna(row["transaction_type"]) else "Card",
            "merchant_category": str(row["merchant_category"]) if pd.notna(row["merchant_category"]) else "Retail",
            "location": str(row["location"]) if pd.notna(row["location"]) else "Mumbai, IN",
            "is_international": int(row["is_international"]) if pd.notna(row["is_international"]) else 0,
            "device_type": str(row["device_type"]) if pd.notna(row["device_type"]) else "Mobile",
            "transaction_hour": int(row["transaction_hour"]) if pd.notna(row["transaction_hour"]) else ts.hour,
            "day_of_week": int(row["day_of_week"]) if pd.notna(row["day_of_week"]) else ts.weekday(),
            "account_age_days": int(row["account_age_days"]) if pd.notna(row["account_age_days"]) else 365,
            "tx_count_last_24h": int(row["tx_count_last_24h"]) if pd.notna(row["tx_count_last_24h"]) else 2,
            "avg_amount_last_30d": float(row["avg_amount_last_30d"]) if pd.notna(row["avg_amount_last_30d"]) else 150.0,
            "is_new_device": int(row["is_new_device"]) if pd.notna(row["is_new_device"]) else 0,
            "distance_from_home_km": float(row["distance_from_home_km"]) if pd.notna(row["distance_from_home_km"]) else 12.0,
            "timestamp": ts.isoformat(),
        }
        records.append(rec)
        parsed_meta.append((uid, ts))

    predictions = predictor.predict_batch(
        records,
        suspicious_threshold=susp_th,
        high_risk_threshold=high_th,
    )

    created_txs: List[Tuple[Transaction, List[str]]] = []
    for i, (rec, pred, (uid, ts)) in enumerate(zip(records, predictions, parsed_meta)):
        owner = analyst if i % 4 != 0 else admin
        tx = Transaction(
            transaction_uid=uid,
            user_id=owner.id,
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
            source="seed",
            prediction=pred["prediction"],
            risk_level=pred["risk_level"],
            risk_score=pred["risk_score"],
            rf_score=pred["rf_score"],
            iso_score=pred["iso_score"],
            risk_reasons=json.dumps(pred["reasons"]),
            model_version=pred["model_version"],
            created_at=ts,
        )
        db.add(tx)
        created_txs.append((tx, pred["reasons"]))

    db.commit()

    # Create alerts for suspicious seeded transactions with varied statuses
    statuses = ["Open", "Open", "Reviewing", "Resolved", "False Positive"]
    alert_idx = 0
    for tx, reasons in created_txs:
        if tx.prediction == "Suspicious":
            db.refresh(tx)
            alert = create_alert_if_needed(db, tx, reasons, high_th)
            if alert:
                alert.status = statuses[alert_idx % len(statuses)]
                if alert.status == "Resolved":
                    alert.admin_notes = "Verified with account holder — card reissued (demo record)."
                    alert.resolved_by_id = admin.id
                elif alert.status == "False Positive":
                    alert.admin_notes = "Confirmed legitimate travel purchase (demo record)."
                    alert.resolved_by_id = admin.id
                alert_idx += 1
    db.commit()

    log_audit(
        db,
        action="SYSTEM_SEEDED",
        user_id=admin.id,
        details=f"Seeded {len(created_txs)} synthetic transactions scored by model {predictor.version}.",
    )
