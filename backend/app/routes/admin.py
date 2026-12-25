import json
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.auth.security import require_admin
from app.database.connection import get_db
from app.ml.predictor import predictor
from app.ml.trainer import train_and_save_model
from app.models.entities import Alert, AuditLog, ModelVersion, Transaction, User
from app.schemas.schemas import (
    AdminUserUpdateRequest,
    ModelVersionResponse,
    ThresholdUpdateRequest,
    TrainModelRequest,
)
from app.services.core import (
    get_thresholds,
    log_audit,
    register_model_version_in_db,
    set_thresholds,
    serialize_transaction,
)

router = APIRouter(prefix="/api/admin", tags=["Admin"])


@router.get("/overview")
def admin_overview(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    total_users = db.query(User).count()
    active_users = db.query(User).filter(User.is_active == True).count()  # noqa: E712
    admin_count = db.query(User).filter(User.role == "admin").count()
    total_txs = db.query(Transaction).count()
    suspicious_txs = db.query(Transaction).filter(Transaction.prediction == "Suspicious").count()
    open_alerts = db.query(Alert).filter(Alert.status.in_(["Open", "Reviewing"])).count()
    total_volume = db.query(func.coalesce(func.sum(Transaction.amount), 0.0)).scalar() or 0.0
    model_count = db.query(ModelVersion).count()
    susp_th, high_th = get_thresholds(db)

    return {
        "total_users": total_users,
        "active_users": active_users,
        "admin_count": admin_count,
        "total_transactions": total_txs,
        "suspicious_transactions": suspicious_txs,
        "open_alerts": open_alerts,
        "total_volume": round(float(total_volume), 2),
        "model_versions_count": model_count,
        "active_model_version": predictor.version or "v1.0.0",
        "thresholds": {
            "suspicious_threshold": susp_th,
            "high_risk_threshold": high_th,
        },
    }


@router.get("/users")
def list_users(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    users = db.query(User).order_by(User.created_at.desc()).all()
    results = []
    for u in users:
        tx_count = db.query(Transaction).filter(Transaction.user_id == u.id).count()
        susp_count = (
            db.query(Transaction)
            .filter(Transaction.user_id == u.id, Transaction.prediction == "Suspicious")
            .count()
        )
        results.append(
            {
                "id": u.id,
                "full_name": u.full_name,
                "email": u.email,
                "role": u.role,
                "is_active": u.is_active,
                "created_at": u.created_at,
                "last_login_at": u.last_login_at,
                "transaction_count": tx_count,
                "suspicious_count": susp_count,
            }
        )
    return {"items": results}


@router.patch("/users/{user_id}")
def update_user(
    user_id: int,
    payload: AdminUserUpdateRequest,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")

    # Prevent self-lockout or removing own admin role
    if user.id == admin_user.id:
        if payload.is_active is False:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot deactivate your own admin account.",
            )
        if payload.role and payload.role != "admin":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot demote your own admin account.",
            )

    changes = []
    if payload.role is not None and payload.role != user.role:
        user.role = payload.role
        changes.append(f"role -> {payload.role}")
    if payload.is_active is not None and payload.is_active != user.is_active:
        user.is_active = payload.is_active
        changes.append(f"is_active -> {payload.is_active}")

    db.commit()
    db.refresh(user)

    if changes:
        log_audit(
            db,
            action="ADMIN_USER_UPDATED",
            user_id=admin_user.id,
            details=f"Updated user {user.email}: {', '.join(changes)}",
        )

    return {
        "id": user.id,
        "full_name": user.full_name,
        "email": user.email,
        "role": user.role,
        "is_active": user.is_active,
        "created_at": user.created_at,
        "last_login_at": user.last_login_at,
    }


@router.get("/suspicious-transactions")
def list_suspicious_transactions(
    limit: int = Query(default=50, ge=1, le=200),
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(Transaction)
        .options(joinedload(Transaction.user))
        .filter(Transaction.prediction == "Suspicious")
        .order_by(Transaction.risk_score.desc(), Transaction.transaction_timestamp.desc())
        .limit(limit)
        .all()
    )
    return {"items": [serialize_transaction(tx) for tx in rows]}


@router.get("/settings/thresholds")
def get_threshold_settings(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    s, h = get_thresholds(db)
    return {
        "suspicious_threshold": s,
        "high_risk_threshold": h,
    }


@router.put("/settings/thresholds")
def update_threshold_settings(
    payload: ThresholdUpdateRequest,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    s, h = set_thresholds(db, payload.suspicious_threshold, payload.high_risk_threshold)
    log_audit(
        db,
        action="THRESHOLDS_UPDATED",
        user_id=admin_user.id,
        details=f"Suspicious >= {s}%, High Risk >= {h}%",
    )
    return {
        "suspicious_threshold": s,
        "high_risk_threshold": h,
        "message": "Risk thresholds updated successfully.",
    }


@router.get("/models")
def list_models(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    versions = db.query(ModelVersion).order_by(ModelVersion.trained_at.desc()).all()
    items = []
    for mv in versions:
        try:
            meta = json.loads(mv.metadata_json or "{}")
        except Exception:
            meta = {}
        items.append(
            ModelVersionResponse(
                id=mv.id,
                version=mv.version,
                algorithm=mv.algorithm,
                dataset_name=mv.dataset_name,
                is_active=mv.is_active,
                accuracy=mv.accuracy,
                precision=mv.precision,
                recall=mv.recall,
                f1_score=mv.f1_score,
                roc_auc=mv.roc_auc,
                total_samples=mv.total_samples,
                fraud_rate=mv.fraud_rate,
                artifact_path=mv.artifact_path,
                notes=mv.notes,
                trained_at=mv.trained_at,
                metadata=meta,
            )
        )
    return {"items": items}


@router.post("/models/train", status_code=status.HTTP_201_CREATED)
def train_new_model_version(
    payload: TrainModelRequest,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    try:
        metadata = train_and_save_model(
            version=payload.version,
            n_estimators=payload.n_estimators,
            max_depth=payload.max_depth,
            contamination=payload.contamination,
            notes=payload.notes
            or f"Retrained by {admin_user.email} (RF n_estimators={payload.n_estimators}, IF contamination={payload.contamination})",
            set_active=payload.set_active,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Model training failed: {str(exc)}",
        )

    mv = register_model_version_in_db(db, metadata, set_active=payload.set_active)
    if payload.set_active:
        predictor.load_version(metadata["version"])

    log_audit(
        db,
        action="MODEL_TRAINED",
        user_id=admin_user.id,
        details=f"Trained version {metadata['version']} (F1={metadata['metrics']['f1_score']}, ROC-AUC={metadata['metrics']['roc_auc']})",
    )

    return ModelVersionResponse(
        id=mv.id,
        version=mv.version,
        algorithm=mv.algorithm,
        dataset_name=mv.dataset_name,
        is_active=mv.is_active,
        accuracy=mv.accuracy,
        precision=mv.precision,
        recall=mv.recall,
        f1_score=mv.f1_score,
        roc_auc=mv.roc_auc,
        total_samples=mv.total_samples,
        fraud_rate=mv.fraud_rate,
        artifact_path=mv.artifact_path,
        notes=mv.notes,
        trained_at=mv.trained_at,
        metadata=metadata,
    )


@router.post("/models/{version}/activate")
def activate_model_version(
    version: str,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    mv = db.query(ModelVersion).filter(ModelVersion.version == version).first()
    if not mv:
        raise HTTPException(status_code=404, detail=f"Model version '{version}' not found.")

    try:
        predictor.load_version(version)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))

    db.query(ModelVersion).update({ModelVersion.is_active: False})
    mv.is_active = True
    db.commit()

    log_audit(
        db,
        action="MODEL_ACTIVATED",
        user_id=admin_user.id,
        details=f"Activated model version {version}",
    )
    return {"message": f"Model version {version} is now active.", "active_version": version}


@router.get("/audit-logs")
def list_audit_logs(
    limit: int = Query(default=60, ge=10, le=200),
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    logs = (
        db.query(AuditLog)
        .options(joinedload(AuditLog.user))
        .order_by(AuditLog.created_at.desc())
        .limit(limit)
        .all()
    )
    return {
        "items": [
            {
                "id": l.id,
                "action": l.action,
                "details": l.details,
                "ip_address": l.ip_address,
                "user_email": l.user.email if l.user else None,
                "created_at": l.created_at,
            }
            for l in logs
        ]
    }
