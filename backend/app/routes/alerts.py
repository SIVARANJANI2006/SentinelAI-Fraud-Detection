from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload

from app.auth.security import get_current_user, require_admin
from app.database.connection import get_db
from app.models.entities import Alert, User
from app.schemas.schemas import AlertResponse, AlertUpdateRequest
from app.services.core import get_thresholds, log_audit, serialize_alert

router = APIRouter(prefix="/api/alerts", tags=["Alerts"])


@router.get("")
def list_alerts(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    severity: Optional[str] = None,
    limit: int = Query(default=100, ge=1, le=500),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Alert).options(
        joinedload(Alert.transaction), joinedload(Alert.user)
    )
    # Enforce user isolation
    if current_user.role != "admin":
        query = query.filter(Alert.user_id == current_user.id)

    if status_filter and status_filter != "All":
        query = query.filter(Alert.status == status_filter)
    if severity and severity != "All":
        query = query.filter(Alert.severity == severity)

    alerts = query.order_by(Alert.created_at.desc()).limit(limit).all()

    base_q = db.query(Alert)
    if current_user.role != "admin":
        base_q = base_q.filter(Alert.user_id == current_user.id)

    susp_th, high_th = get_thresholds(db)

    summary = {
        "total": base_q.count(),
        "open": base_q.filter(Alert.status == "Open").count(),
        "reviewing": base_q.filter(Alert.status == "Reviewing").count(),
        "resolved": base_q.filter(Alert.status == "Resolved").count(),
        "false_positive": base_q.filter(Alert.status == "False Positive").count(),
        "critical": base_q.filter(Alert.severity == "Critical").count(),
        "high": base_q.filter(Alert.severity == "High").count(),
        "medium": base_q.filter(Alert.severity == "Medium").count(),
        "thresholds": {
            "suspicious_threshold": susp_th,
            "high_risk_threshold": high_th,
        },
    }

    return {
        "items": [AlertResponse(**serialize_alert(a)) for a in alerts],
        "summary": summary,
    }


@router.patch("/{alert_id}", response_model=AlertResponse)
def update_alert(
    alert_id: int,
    payload: AlertUpdateRequest,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    alert = (
        db.query(Alert)
        .options(joinedload(Alert.transaction), joinedload(Alert.user))
        .filter(Alert.id == alert_id)
        .first()
    )
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found.")

    alert.status = payload.status
    if payload.admin_notes is not None:
        alert.admin_notes = payload.admin_notes.strip()
    if payload.status in ("Resolved", "False Positive"):
        alert.resolved_by_id = admin_user.id

    db.commit()
    db.refresh(alert)

    log_audit(
        db,
        action="ALERT_UPDATED",
        user_id=admin_user.id,
        details=f"Alert #{alert.id} set to '{alert.status}'",
    )
    return AlertResponse(**serialize_alert(alert))
