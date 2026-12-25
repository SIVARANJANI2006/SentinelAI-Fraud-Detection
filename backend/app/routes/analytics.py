import json
from collections import defaultdict
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session, joinedload

from app.auth.security import get_current_user
from app.database.connection import get_db
from app.ml.predictor import predictor
from app.models.entities import Alert, ModelVersion, Transaction, User
from app.services.core import get_thresholds, serialize_transaction

router = APIRouter(prefix="/api/analytics", tags=["Analytics"])


def _scoped_transactions(db: Session, user: User, days: int | None = None):
    query = db.query(Transaction).options(joinedload(Transaction.user))
    if user.role != "admin":
        query = query.filter(Transaction.user_id == user.id)
    if days is not None:
        cutoff = datetime.now(timezone.utc) - timedelta(days=days)
        query = query.filter(Transaction.transaction_timestamp >= cutoff)
    return query.all()


@router.get("/dashboard")
def get_dashboard_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    txs = _scoped_transactions(db, current_user)
    total = len(txs)
    suspicious = sum(1 for t in txs if t.prediction == "Suspicious")
    normal = total - suspicious
    fraud_rate = round((suspicious / total * 100.0), 2) if total > 0 else 0.0
    total_amount = round(sum(float(t.amount) for t in txs), 2)
    flagged_amount = round(sum(float(t.amount) for t in txs if t.prediction == "Suspicious"), 2)
    avg_risk = round(sum(float(t.risk_score) for t in txs) / total, 2) if total > 0 else 0.0

    # Open alerts
    alert_q = db.query(Alert)
    if current_user.role != "admin":
        alert_q = alert_q.filter(Alert.user_id == current_user.id)
    open_alerts = alert_q.filter(Alert.status.in_(["Open", "Reviewing"])).count()
    critical_alerts = alert_q.filter(Alert.severity == "Critical", Alert.status == "Open").count()

    # Daily trend (last 30 days grouped cleanly by date)
    now = datetime.now(timezone.utc)
    daily_map = defaultdict(lambda: {"normal": 0, "suspicious": 0, "volume": 0.0})
    monthly_map = defaultdict(lambda: {"normal": 0, "suspicious": 0, "volume": 0.0})
    type_map = defaultdict(lambda: {"count": 0, "suspicious": 0, "volume": 0.0})

    for t in txs:
        ts = t.transaction_timestamp
        if ts.tzinfo is None:
            ts = ts.replace(tzinfo=timezone.utc)
        month_key = ts.strftime("%Y-%m")
        monthly_map[month_key]["volume"] += float(t.amount)
        if t.prediction == "Suspicious":
            monthly_map[month_key]["suspicious"] += 1
        else:
            monthly_map[month_key]["normal"] += 1

        if (now - ts).days <= 30:
            day_key = ts.strftime("%b %d")
            day_sort = ts.strftime("%Y-%m-%d")
            daily_map[(day_sort, day_key)]["volume"] += float(t.amount)
            if t.prediction == "Suspicious":
                daily_map[(day_sort, day_key)]["suspicious"] += 1
            else:
                daily_map[(day_sort, day_key)]["normal"] += 1

        type_map[t.transaction_type]["count"] += 1
        type_map[t.transaction_type]["volume"] += float(t.amount)
        if t.prediction == "Suspicious":
            type_map[t.transaction_type]["suspicious"] += 1

    daily_trend = [
        {
            "date": label,
            "normal": vals["normal"],
            "suspicious": vals["suspicious"],
            "total": vals["normal"] + vals["suspicious"],
            "volume": round(vals["volume"], 2),
        }
        for (_, label), vals in sorted(daily_map.items())
    ]

    monthly_trend = [
        {
            "month": datetime.strptime(k, "%Y-%m").strftime("%b %Y"),
            "normal": v["normal"],
            "suspicious": v["suspicious"],
            "total": v["normal"] + v["suspicious"],
            "volume": round(v["volume"], 2),
        }
        for k, v in sorted(monthly_map.items())
    ]

    type_distribution = sorted(
        [
            {
                "name": k,
                "count": v["count"],
                "suspicious": v["suspicious"],
                "volume": round(v["volume"], 2),
            }
            for k, v in type_map.items()
        ],
        key=lambda x: x["count"],
        reverse=True,
    )

    recent_txs = sorted(txs, key=lambda x: x.transaction_timestamp, reverse=True)[:8]
    susp_th, high_th = get_thresholds(db)

    return {
        "kpis": {
            "total_transactions": total,
            "normal_transactions": normal,
            "suspicious_transactions": suspicious,
            "fraud_detection_rate": fraud_rate,
            "total_amount_analyzed": total_amount,
            "flagged_amount": flagged_amount,
            "average_risk_score": avg_risk,
            "open_alerts": open_alerts,
            "critical_alerts": critical_alerts,
        },
        "thresholds": {
            "suspicious_threshold": susp_th,
            "high_risk_threshold": high_th,
        },
        "active_model_version": predictor.version or "v1.0.0",
        "daily_trend": daily_trend,
        "monthly_trend": monthly_trend,
        "type_distribution": type_distribution,
        "recent_transactions": [serialize_transaction(t) for t in recent_txs],
        "scope": "all" if current_user.role == "admin" else "mine",
        "disclaimer": (
            "Analytics are computed from live SQLite records scored by an ML ensemble trained "
            "on synthetic labeled data. Not intended for real-world financial determinations."
        ),
    }


@router.get("/reports")
def get_detailed_analytics(
    days: int = Query(default=180, ge=7, le=365),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    txs = _scoped_transactions(db, current_user, days=days)

    weekly_map = defaultdict(lambda: {"normal": 0, "suspicious": 0, "volume": 0.0})
    monthly_map = defaultdict(lambda: {"normal": 0, "suspicious": 0, "volume": 0.0})
    category_map = defaultdict(lambda: {"count": 0, "suspicious": 0, "volume": 0.0, "risk_sum": 0.0})
    risk_buckets = {
        "0-20 (Very Low)": 0,
        "20-40 (Low)": 0,
        "40-60 (Moderate)": 0,
        "60-80 (Elevated)": 0,
        "80-100 (Critical)": 0,
    }
    hourly_map = {h: {"hour": f"{h:02d}:00", "normal": 0, "suspicious": 0} for h in range(24)}

    for t in txs:
        ts = t.transaction_timestamp
        if ts.tzinfo is None:
            ts = ts.replace(tzinfo=timezone.utc)
        iso_year, iso_week, _ = ts.isocalendar()
        w_key = f"{iso_year}-W{iso_week:02d}"
        m_key = ts.strftime("%Y-%m")

        weekly_map[w_key]["volume"] += float(t.amount)
        monthly_map[m_key]["volume"] += float(t.amount)
        if t.prediction == "Suspicious":
            weekly_map[w_key]["suspicious"] += 1
            monthly_map[m_key]["suspicious"] += 1
        else:
            weekly_map[w_key]["normal"] += 1
            monthly_map[m_key]["normal"] += 1

        cat = category_map[t.merchant_category]
        cat["count"] += 1
        cat["volume"] += float(t.amount)
        cat["risk_sum"] += float(t.risk_score)
        if t.prediction == "Suspicious":
            cat["suspicious"] += 1

        rs = float(t.risk_score)
        if rs < 20:
            risk_buckets["0-20 (Very Low)"] += 1
        elif rs < 40:
            risk_buckets["20-40 (Low)"] += 1
        elif rs < 60:
            risk_buckets["40-60 (Moderate)"] += 1
        elif rs < 80:
            risk_buckets["60-80 (Elevated)"] += 1
        else:
            risk_buckets["80-100 (Critical)"] += 1

        h = int(t.transaction_hour) if t.transaction_hour is not None else ts.hour
        h = max(0, min(23, h))
        if t.prediction == "Suspicious":
            hourly_map[h]["suspicious"] += 1
        else:
            hourly_map[h]["normal"] += 1

    weekly_trends = [
        {
            "week": k,
            "normal": v["normal"],
            "suspicious": v["suspicious"],
            "volume": round(v["volume"], 2),
        }
        for k, v in sorted(weekly_map.items())[-12:]
    ]

    monthly_trends = [
        {
            "month": datetime.strptime(k, "%Y-%m").strftime("%b %Y"),
            "normal": v["normal"],
            "suspicious": v["suspicious"],
            "volume": round(v["volume"], 2),
        }
        for k, v in sorted(monthly_map.items())
    ]

    category_analysis = sorted(
        [
            {
                "category": k,
                "count": v["count"],
                "suspicious": v["suspicious"],
                "fraud_rate": round(v["suspicious"] / v["count"] * 100.0, 2) if v["count"] else 0.0,
                "volume": round(v["volume"], 2),
                "avg_risk_score": round(v["risk_sum"] / v["count"], 2) if v["count"] else 0.0,
            }
            for k, v in category_map.items()
        ],
        key=lambda x: x["suspicious"],
        reverse=True,
    )

    risk_distribution = [
        {"range": label, "count": cnt} for label, cnt in risk_buckets.items()
    ]

    active_mv = db.query(ModelVersion).filter(ModelVersion.is_active == True).first()  # noqa: E712
    model_report = {}
    if active_mv:
        try:
            model_report = json.loads(active_mv.metadata_json or "{}")
        except Exception:
            model_report = {}
    elif predictor.metadata:
        model_report = predictor.metadata

    return {
        "window_days": days,
        "total_transactions": len(txs),
        "weekly_trends": weekly_trends,
        "monthly_trends": monthly_trends,
        "category_analysis": category_analysis,
        "risk_distribution": risk_distribution,
        "hourly_activity": list(hourly_map.values()),
        "model_report": model_report,
    }


@router.get("/model-performance")
def get_active_model_performance(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    predictor.ensure_loaded()
    mv = db.query(ModelVersion).filter(ModelVersion.is_active == True).first()  # noqa: E712
    if mv and mv.metadata_json:
        try:
            return json.loads(mv.metadata_json)
        except Exception:
            pass
    return predictor.metadata
