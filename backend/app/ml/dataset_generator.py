"""Synthetic labeled transaction dataset generator.

NOTE: This dataset is synthetically generated for educational demonstration,
model evaluation, and software testing purposes. It does NOT represent real
banking records or real-world fraud decisions.
"""

from datetime import datetime, timedelta, timezone
from pathlib import Path
import numpy as np
import pandas as pd

TRANSACTION_TYPES = [
    "UPI",
    "Card",
    "Bank Transfer",
    "Online Payment",
    "Wire Transfer",
    "ATM Withdrawal",
]

MERCHANT_CATEGORIES = [
    "Grocery",
    "Electronics",
    "Travel",
    "Crypto",
    "Gambling",
    "Utilities",
    "Retail",
    "Healthcare",
    "Food & Dining",
    "P2P Transfer",
]

DEVICE_TYPES = ["Mobile", "Web", "POS", "ATM", "Unknown"]

DOMESTIC_LOCATIONS = [
    "Mumbai, IN",
    "Bengaluru, IN",
    "Delhi, IN",
    "Hyderabad, IN",
    "Pune, IN",
    "Chennai, IN",
]

INTL_LOCATIONS = [
    "New York, US",
    "London, UK",
    "Singapore, SG",
    "Dubai, AE",
    "Tokyo, JP",
    "Lagos, NG",
    "Frankfurt, DE",
    "Toronto, CA",
]


def generate_synthetic_dataset(
    output_path: Path,
    n_samples: int = 6000,
    fraud_ratio: float = 0.075,
    random_state: int = 42,
    inject_missing_ratio: float = 0.015,
) -> pd.DataFrame:
    rng = np.random.default_rng(random_state)
    n_fraud = int(round(n_samples * fraud_ratio))
    n_normal = n_samples - n_fraud

    now = datetime.now(timezone.utc)

    def _build_rows(count: int, is_fraud_flag: int) -> pd.DataFrame:
        if is_fraud_flag == 0:
            tx_types = rng.choice(
                TRANSACTION_TYPES,
                size=count,
                p=[0.30, 0.28, 0.16, 0.16, 0.04, 0.06],
            )
            merchants = rng.choice(
                MERCHANT_CATEGORIES,
                size=count,
                p=[0.18, 0.12, 0.08, 0.02, 0.015, 0.12, 0.18, 0.07, 0.145, 0.07],
            )
            devices = rng.choice(
                DEVICE_TYPES, size=count, p=[0.46, 0.30, 0.16, 0.06, 0.02]
            )
            # Normal amounts: log-normal centered around realistic consumer spend
            avg_30d = np.clip(rng.lognormal(mean=4.9, sigma=0.75, size=count), 15, 4500)
            ratio = np.clip(rng.lognormal(mean=0.0, sigma=0.55, size=count), 0.15, 4.2)
            amount = np.round(np.clip(avg_30d * ratio, 2.0, 9500.0), 2)

            normal_hour_p = np.array([
                0.01, 0.008, 0.006, 0.006, 0.01, 0.02,
                0.04, 0.055, 0.065, 0.07, 0.07, 0.07,
                0.065, 0.06, 0.06, 0.06, 0.065, 0.07,
                0.065, 0.05, 0.035, 0.02, 0.015, 0.01,
            ], dtype=float)
            normal_hour_p /= normal_hour_p.sum()
            hours = rng.choice(
                np.arange(24),
                size=count,
                p=normal_hour_p,
            )
            is_intl = rng.binomial(1, 0.07, size=count)
            is_new_dev = rng.binomial(1, 0.08, size=count)
            account_age = rng.integers(90, 2200, size=count)
            tx_24h = np.clip(rng.poisson(2.1, size=count), 0, 10)
            distance = np.round(
                np.where(
                    is_intl == 1,
                    rng.uniform(800, 9500, size=count),
                    rng.exponential(18.0, size=count),
                ),
                1,
            )
            # Some borderline normal outliers so models aren't artificially 100% accurate
            outlier_idx = rng.choice(count, size=max(1, int(count * 0.025)), replace=False)
            amount[outlier_idx] = np.round(rng.uniform(1800, 8800, size=len(outlier_idx)), 2)
            is_new_dev[outlier_idx] = rng.binomial(1, 0.45, size=len(outlier_idx))
            tx_24h[outlier_idx] = rng.integers(4, 10, size=len(outlier_idx))
        else:
            tx_types = rng.choice(
                TRANSACTION_TYPES,
                size=count,
                p=[0.18, 0.24, 0.16, 0.18, 0.16, 0.08],
            )
            merchants = rng.choice(
                MERCHANT_CATEGORIES,
                size=count,
                p=[0.04, 0.16, 0.10, 0.24, 0.15, 0.02, 0.10, 0.02, 0.03, 0.14],
            )
            devices = rng.choice(
                DEVICE_TYPES, size=count, p=[0.24, 0.34, 0.06, 0.08, 0.28]
            )
            avg_30d = np.clip(rng.lognormal(mean=4.8, sigma=0.75, size=count), 20, 3200)
            # Mix of large spikes and structuring/mid-range anomalies
            high_spike = rng.random(count) < 0.72
            ratio = np.where(
                high_spike,
                rng.uniform(3.2, 18.0, size=count),
                rng.uniform(0.8, 3.8, size=count),
            )
            amount = np.round(np.clip(avg_30d * ratio, 85.0, 28000.0), 2)

            fraud_hour_p = np.array([
                0.09, 0.10, 0.10, 0.09, 0.07, 0.04,
                0.02, 0.02, 0.02, 0.02, 0.025, 0.025,
                0.025, 0.025, 0.025, 0.025, 0.025, 0.025,
                0.03, 0.03, 0.035, 0.04, 0.045, 0.05,
            ], dtype=float)
            fraud_hour_p /= fraud_hour_p.sum()
            hours = rng.choice(
                np.arange(24),
                size=count,
                p=fraud_hour_p,
            )
            is_intl = rng.binomial(1, 0.52, size=count)
            is_new_dev = rng.binomial(1, 0.64, size=count)
            account_age = np.where(
                rng.random(count) < 0.55,
                rng.integers(1, 140, size=count),
                rng.integers(140, 1400, size=count),
            )
            tx_24h = np.clip(rng.poisson(7.2, size=count), 1, 22)
            distance = np.round(
                np.where(
                    is_intl == 1,
                    rng.uniform(1200, 14500, size=count),
                    rng.uniform(40, 1200, size=count),
                ),
                1,
            )

        days_ago = rng.integers(0, 180, size=count)
        minutes = rng.integers(0, 60, size=count)
        timestamps = [
            (
                now - timedelta(days=int(d))
            ).replace(hour=int(h), minute=int(m), second=0, microsecond=0)
            for d, h, m in zip(days_ago, hours, minutes)
        ]
        day_of_week = [ts.weekday() for ts in timestamps]
        locations = [
            rng.choice(INTL_LOCATIONS) if intl == 1 else rng.choice(DOMESTIC_LOCATIONS)
            for intl in is_intl
        ]

        return pd.DataFrame(
            {
                "amount": amount,
                "transaction_type": tx_types,
                "merchant_category": merchants,
                "location": locations,
                "is_international": is_intl.astype(int),
                "device_type": devices,
                "transaction_hour": hours.astype(int),
                "day_of_week": np.array(day_of_week, dtype=int),
                "account_age_days": account_age.astype(int),
                "tx_count_last_24h": tx_24h.astype(int),
                "avg_amount_last_30d": np.round(avg_30d, 2),
                "is_new_device": is_new_dev.astype(int),
                "distance_from_home_km": distance,
                "timestamp": [ts.isoformat() for ts in timestamps],
                "is_fraud": np.full(count, is_fraud_flag, dtype=int),
            }
        )

    df_normal = _build_rows(n_normal, 0)
    df_fraud = _build_rows(n_fraud, 1)
    df = pd.concat([df_normal, df_fraud], ignore_index=True)
    df = df.sample(frac=1.0, random_state=random_state).reset_index(drop=True)
    df.insert(0, "transaction_id", [f"SYN-{i+1:06d}" for i in range(len(df))])

    # Inject realistic small missingness to test preprocessing imputation
    if inject_missing_ratio > 0:
        nullable_cols = [
            "merchant_category",
            "device_type",
            "account_age_days",
            "avg_amount_last_30d",
            "distance_from_home_km",
        ]
        for col in nullable_cols:
            mask = rng.random(len(df)) < (inject_missing_ratio / len(nullable_cols)) * 2.0
            df.loc[mask, col] = np.nan

    output_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(output_path, index=False)
    return df
