"""Feature engineering and preprocessing pipeline for fraud detection."""

from datetime import datetime, timezone
from typing import Any, Dict, List
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

NUMERIC_FEATURES: List[str] = [
    "amount",
    "log_amount",
    "is_international",
    "transaction_hour",
    "day_of_week",
    "account_age_days",
    "tx_count_last_24h",
    "avg_amount_last_30d",
    "amount_to_avg_ratio",
    "is_new_device",
    "distance_from_home_km",
    "distance_log",
    "is_night_tx",
    "is_weekend",
    "high_risk_merchant",
    "velocity_risk",
    "international_new_device",
    "hour_sin",
    "hour_cos",
]

CATEGORICAL_FEATURES: List[str] = [
    "transaction_type",
    "merchant_category",
    "device_type",
]

HIGH_RISK_MERCHANTS = {"Crypto", "Gambling"}

TRANSACTION_TYPE_DEFAULTS = {
    "UPI": "UPI",
    "Card": "Card",
    "Bank Transfer": "Bank Transfer",
    "Online Payment": "Online Payment",
    "Wire Transfer": "Wire Transfer",
    "ATM Withdrawal": "ATM Withdrawal",
}


def engineer_features(df: pd.DataFrame) -> pd.DataFrame:
    """Apply safe missing-value coercion and deterministic feature engineering."""
    out = df.copy()

    # Derive timestamp components when missing
    if "timestamp" in out.columns:
        parsed_ts = pd.to_datetime(out["timestamp"], errors="coerce", utc=True)
    else:
        parsed_ts = pd.Series([pd.NaT] * len(out), index=out.index)

    now_utc = datetime.now(timezone.utc)
    if "transaction_hour" not in out.columns:
        out["transaction_hour"] = parsed_ts.dt.hour.fillna(now_utc.hour)
    else:
        out["transaction_hour"] = pd.to_numeric(
            out["transaction_hour"], errors="coerce"
        ).fillna(parsed_ts.dt.hour.fillna(now_utc.hour))

    if "day_of_week" not in out.columns:
        out["day_of_week"] = parsed_ts.dt.dayofweek.fillna(now_utc.weekday())
    else:
        out["day_of_week"] = pd.to_numeric(
            out["day_of_week"], errors="coerce"
        ).fillna(parsed_ts.dt.dayofweek.fillna(now_utc.weekday()))

    # Numeric columns with safe fallbacks before engineered ratios
    numeric_defaults = {
        "amount": np.nan,
        "is_international": 0.0,
        "account_age_days": 365.0,
        "tx_count_last_24h": 1.0,
        "avg_amount_last_30d": np.nan,
        "is_new_device": 0.0,
        "distance_from_home_km": 10.0,
    }
    for col, default in numeric_defaults.items():
        if col not in out.columns:
            out[col] = default
        else:
            out[col] = pd.to_numeric(out[col], errors="coerce")

    # Fill amount/avg_amount only for ratio computation while allowing imputer for raw cols
    amt_safe = out["amount"].fillna(out["amount"].median() if out["amount"].notna().any() else 100.0).clip(lower=0.0)
    avg_safe = out["avg_amount_last_30d"].fillna(
        out["avg_amount_last_30d"].median() if out["avg_amount_last_30d"].notna().any() else 150.0
    ).clip(lower=1.0)
    dist_safe = out["distance_from_home_km"].fillna(10.0).clip(lower=0.0)
    hour_safe = out["transaction_hour"].clip(0, 23)
    dow_safe = out["day_of_week"].clip(0, 6)
    vel_safe = out["tx_count_last_24h"].fillna(1.0).clip(lower=0.0)
    intl_safe = out["is_international"].fillna(0.0).clip(0, 1)
    new_dev_safe = out["is_new_device"].fillna(0.0).clip(0, 1)

    # Categorical columns normalization
    for col, fallback in [
        ("transaction_type", "Online Payment"),
        ("merchant_category", "Retail"),
        ("device_type", "Unknown"),
    ]:
        if col not in out.columns:
            out[col] = fallback
        else:
            out[col] = out[col].fillna(fallback).astype(str).str.strip().replace("", fallback)

    # Engineered features
    out["log_amount"] = np.log1p(amt_safe)
    out["amount_to_avg_ratio"] = amt_safe / (avg_safe + 1.0)
    out["is_night_tx"] = hour_safe.isin([0, 1, 2, 3, 4, 5, 23]).astype(float)
    out["is_weekend"] = (dow_safe >= 5).astype(float)
    out["high_risk_merchant"] = out["merchant_category"].isin(HIGH_RISK_MERCHANTS).astype(float)
    out["velocity_risk"] = vel_safe * np.log1p(amt_safe)
    out["international_new_device"] = intl_safe * new_dev_safe
    out["distance_log"] = np.log1p(dist_safe)
    out["hour_sin"] = np.sin(2 * np.pi * hour_safe / 24.0)
    out["hour_cos"] = np.cos(2 * np.pi * hour_safe / 24.0)

    return out[NUMERIC_FEATURES + CATEGORICAL_FEATURES]


def build_preprocessor() -> ColumnTransformer:
    numeric_pipeline = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ]
    )
    categorical_pipeline = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("onehot", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
        ]
    )
    return ColumnTransformer(
        transformers=[
            ("num", numeric_pipeline, NUMERIC_FEATURES),
            ("cat", categorical_pipeline, CATEGORICAL_FEATURES),
        ]
    )


def get_feature_names(preprocessor: ColumnTransformer) -> List[str]:
    names: List[str] = list(NUMERIC_FEATURES)
    cat_encoder: OneHotEncoder = preprocessor.named_transformers_["cat"].named_steps["onehot"]
    names.extend(cat_encoder.get_feature_names_out(CATEGORICAL_FEATURES).tolist())
    return names


def explain_transaction(
    row: Dict[str, Any],
    rf_score: float,
    iso_score: float,
    ensemble_score: float,
) -> List[str]:
    """Generate human-readable explanations for why a transaction scored as it did."""
    reasons: List[str] = []

    amount = float(row.get("amount") or 0.0)
    avg_30d = float(row.get("avg_amount_last_30d") or 150.0)
    ratio = amount / (avg_30d + 1.0)
    if ratio >= 5.0:
        reasons.append(
            f"Transaction amount (${amount:,.2f}) is {ratio:.1f}x higher than 30-day average (${avg_30d:,.2f})"
        )
    elif ratio >= 3.0:
        reasons.append(
            f"Transaction amount (${amount:,.2f}) is {ratio:.1f}x above typical baseline (${avg_30d:,.2f})"
        )
    elif amount >= 5000:
        reasons.append(f"High absolute transaction value (${amount:,.2f})")

    merchant = str(row.get("merchant_category") or "")
    if merchant in HIGH_RISK_MERCHANTS:
        reasons.append(f"High-risk merchant category detected: {merchant}")

    tx_type = str(row.get("transaction_type") or "")
    if tx_type == "Wire Transfer" and amount >= 1500:
        reasons.append("High-value wire transfer carries elevated irreversibility risk")

    hour = row.get("transaction_hour")
    if hour is not None and int(hour) in (0, 1, 2, 3, 4, 5, 23):
        reasons.append(f"Unusual late-night transaction window ({int(hour):02d}:00 UTC)")

    is_intl = bool(int(row.get("is_international") or 0))
    is_new_dev = bool(int(row.get("is_new_device") or 0))
    if is_intl and is_new_dev:
        reasons.append("International transaction initiated from an unrecognized device")
    elif is_intl:
        reasons.append("Cross-border / international transaction location")
    elif is_new_dev:
        reasons.append("Transaction initiated from a new or unseen device")

    velocity = int(row.get("tx_count_last_24h") or 0)
    if velocity >= 7:
        reasons.append(f"Elevated 24-hour transaction velocity ({velocity} transactions)")

    account_age = row.get("account_age_days")
    if account_age is not None and int(account_age) < 60:
        reasons.append(f"Newly created account ({int(account_age)} days old)")

    distance = float(row.get("distance_from_home_km") or 0.0)
    if distance >= 1000:
        reasons.append(f"Large distance from home location ({distance:,.0f} km)")

    if iso_score >= 65:
        reasons.append(
            f"Isolation Forest flagged an anomalous behavioral pattern ({iso_score:.1f}/100)"
        )
    if rf_score >= 70:
        reasons.append(
            f"Random Forest classifier assigned high fraud probability ({rf_score:.1f}%)"
        )

    if not reasons:
        if ensemble_score >= 50:
            reasons.append("Combined feature interactions exceeded the configured risk threshold")
        else:
            reasons.append("Transaction pattern aligns with normal historical baseline")

    return reasons
