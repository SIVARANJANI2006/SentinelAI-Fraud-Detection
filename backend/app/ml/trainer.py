"""Model training, evaluation, and versioning pipeline.

Trains both:
  1. Isolation Forest (unsupervised anomaly detector)
  2. Random Forest Classifier (supervised fraud classifier)
on a shared preprocessing pipeline with missing-value imputation and scaling.
"""

from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any, Dict, Optional

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split

from app.config import DATASET_DIR, MODELS_DIR
from app.ml.dataset_generator import generate_synthetic_dataset
from app.ml.features import build_preprocessor, engineer_features, get_feature_names

DEFAULT_DATASET_PATH = DATASET_DIR / "transactions_synthetic.csv"
ACTIVE_MODEL_FILE = MODELS_DIR / "active_model.json"


def _compute_iso_anomaly_scores(iso_model: IsolationForest, X: np.ndarray) -> np.ndarray:
    """Convert IsolationForest decision_function scores into a 0..100 risk score."""
    raw_scores = iso_model.decision_function(X)
    # Typical decision_function range is roughly [-0.30, +0.25]; lower = more anomalous
    normalized = np.clip((0.18 - raw_scores) / 0.42 * 100.0, 0.0, 100.0)
    return normalized


def _safe_metrics(y_true: np.ndarray, y_pred: np.ndarray, y_prob: np.ndarray) -> Dict[str, Any]:
    cm = confusion_matrix(y_true, y_pred, labels=[0, 1])
    tn, fp, fn, tp = [int(v) for v in cm.ravel()]
    try:
        auc = float(roc_auc_score(y_true, y_prob))
    except ValueError:
        auc = 0.0

    return {
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        "precision": round(float(precision_score(y_true, y_pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, y_pred, zero_division=0)), 4),
        "f1_score": round(float(f1_score(y_true, y_pred, zero_division=0)), 4),
        "roc_auc": round(auc, 4),
        "confusion_matrix": {
            "matrix": [[tn, fp], [fn, tp]],
            "tn": tn,
            "fp": fp,
            "fn": fn,
            "tp": tp,
        },
    }


def ensure_dataset_exists(dataset_path: Path = DEFAULT_DATASET_PATH) -> Path:
    if not dataset_path.exists():
        generate_synthetic_dataset(dataset_path)
    return dataset_path


def train_and_save_model(
    version: Optional[str] = None,
    n_estimators: int = 200,
    max_depth: Optional[int] = 14,
    contamination: float = 0.08,
    test_size: float = 0.2,
    random_state: int = 42,
    notes: str = "Ensemble of Random Forest Classifier + Isolation Forest on synthetic labeled dataset",
    dataset_path: Path = DEFAULT_DATASET_PATH,
    set_active: bool = True,
) -> Dict[str, Any]:
    ensure_dataset_exists(dataset_path)
    df = pd.read_csv(dataset_path)

    if "is_fraud" not in df.columns:
        raise ValueError("Dataset must contain 'is_fraud' ground-truth label column.")

    missing_summary = {
        col: int(cnt) for col, cnt in df.isna().sum().items() if cnt > 0
    }

    y = df["is_fraud"].astype(int).to_numpy()
    X_raw = engineer_features(df)

    X_train_raw, X_test_raw, y_train, y_test = train_test_split(
        X_raw,
        y,
        test_size=test_size,
        stratify=y,
        random_state=random_state,
    )

    preprocessor = build_preprocessor()
    X_train = preprocessor.fit_transform(X_train_raw)
    X_test = preprocessor.transform(X_test_raw)
    feature_names = get_feature_names(preprocessor)

    # 1. Supervised Random Forest Classifier
    rf_model = RandomForestClassifier(
        n_estimators=n_estimators,
        max_depth=max_depth,
        class_weight="balanced",
        min_samples_split=4,
        min_samples_leaf=2,
        random_state=random_state,
        n_jobs=-1,
    )
    rf_model.fit(X_train, y_train)
    rf_prob_test = rf_model.predict_proba(X_test)[:, 1]
    rf_pred_test = (rf_prob_test >= 0.5).astype(int)
    rf_metrics = _safe_metrics(y_test, rf_pred_test, rf_prob_test)

    # 2. Unsupervised Isolation Forest (fit on normal transactions in train split)
    iso_model = IsolationForest(
        n_estimators=min(max(100, n_estimators), 300),
        contamination=contamination,
        random_state=random_state,
        n_jobs=-1,
    )
    iso_model.fit(X_train)
    iso_raw_pred = iso_model.predict(X_test)
    iso_pred_test = (iso_raw_pred == -1).astype(int)
    iso_scores_test = _compute_iso_anomaly_scores(iso_model, X_test)
    iso_metrics = _safe_metrics(y_test, iso_pred_test, iso_scores_test / 100.0)

    # 3. Combined Ensemble Evaluation (0.70 * RF + 0.30 * IF)
    ensemble_scores_test = 0.70 * (rf_prob_test * 100.0) + 0.30 * iso_scores_test
    ensemble_pred_test = (ensemble_scores_test >= 50.0).astype(int)
    ensemble_metrics = _safe_metrics(
        y_test, ensemble_pred_test, ensemble_scores_test / 100.0
    )

    # Top feature importances from Random Forest
    importances = sorted(
        [
            {"feature": name, "importance": round(float(imp), 4)}
            for name, imp in zip(feature_names, rf_model.feature_importances_)
        ],
        key=lambda x: x["importance"],
        reverse=True,
    )[:15]

    if not version:
        stamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
        version = f"v{stamp}"

    version_dir = MODELS_DIR / version
    version_dir.mkdir(parents=True, exist_ok=True)

    joblib.dump(preprocessor, version_dir / "preprocessor.joblib")
    joblib.dump(rf_model, version_dir / "random_forest.joblib")
    joblib.dump(iso_model, version_dir / "isolation_forest.joblib")

    metadata: Dict[str, Any] = {
        "version": version,
        "algorithm": "RandomForest + IsolationForest Ensemble",
        "dataset_name": dataset_path.name,
        "is_synthetic_dataset": True,
        "disclaimer": (
            "Model trained on a synthetic labeled transaction dataset for educational "
            "demonstration. Predictions do not constitute real-world fraud determinations."
        ),
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "total_samples": int(len(df)),
        "train_samples": int(len(X_train_raw)),
        "test_samples": int(len(X_test_raw)),
        "fraud_samples": int(y.sum()),
        "fraud_rate": round(float(y.mean()), 4),
        "missing_values_imputed": missing_summary,
        "hyperparameters": {
            "n_estimators": n_estimators,
            "max_depth": max_depth,
            "contamination": contamination,
            "test_size": test_size,
            "random_state": random_state,
            "ensemble_weights": {"random_forest": 0.70, "isolation_forest": 0.30},
        },
        "metrics": ensemble_metrics,
        "random_forest_metrics": rf_metrics,
        "isolation_forest_metrics": iso_metrics,
        "feature_importances": importances,
        "artifact_path": str(version_dir.relative_to(MODELS_DIR.parent)).replace("\\", "/"),
        "notes": notes,
    }

    with open(version_dir / "metadata.json", "w", encoding="utf-8") as f:
        json.dump(metadata, f, indent=2)

    if set_active:
        MODELS_DIR.mkdir(parents=True, exist_ok=True)
        with open(ACTIVE_MODEL_FILE, "w", encoding="utf-8") as f:
            json.dump({"active_version": version}, f, indent=2)

    return metadata
