"""Runtime ML predictor with cached active model version and explainability."""

import json
import threading
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import joblib
import numpy as np
import pandas as pd

from app.config import MODELS_DIR
from app.ml.features import engineer_features, explain_transaction
from app.ml.trainer import ACTIVE_MODEL_FILE, _compute_iso_anomaly_scores, train_and_save_model


class FraudPredictor:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.version: Optional[str] = None
        self.preprocessor = None
        self.rf_model = None
        self.iso_model = None
        self.metadata: Dict[str, Any] = {}

    def _get_active_version_from_disk(self) -> Optional[str]:
        if ACTIVE_MODEL_FILE.exists():
            try:
                data = json.loads(ACTIVE_MODEL_FILE.read_text(encoding="utf-8"))
                return data.get("active_version")
            except Exception:
                return None
        return None

    def load_version(self, version: str) -> Dict[str, Any]:
        version_dir = MODELS_DIR / version
        if not version_dir.exists():
            raise FileNotFoundError(f"Model version '{version}' not found at {version_dir}")

        with self._lock:
            self.preprocessor = joblib.load(version_dir / "preprocessor.joblib")
            self.rf_model = joblib.load(version_dir / "random_forest.joblib")
            self.iso_model = joblib.load(version_dir / "isolation_forest.joblib")
            self.metadata = json.loads(
                (version_dir / "metadata.json").read_text(encoding="utf-8")
            )
            self.version = version
            MODELS_DIR.mkdir(parents=True, exist_ok=True)
            ACTIVE_MODEL_FILE.write_text(
                json.dumps({"active_version": version}, indent=2), encoding="utf-8"
            )
        return self.metadata

    def ensure_loaded(self) -> None:
        if self.rf_model is not None and self.iso_model is not None:
            return
        active = self._get_active_version_from_disk()
        if active and (MODELS_DIR / active).exists():
            self.load_version(active)
            return
        # First boot: generate synthetic dataset and train v1.0.0 automatically
        meta = train_and_save_model(version="v1.0.0", set_active=True)
        self.load_version(meta["version"])

    def predict_batch(
        self,
        records: List[Dict[str, Any]],
        suspicious_threshold: float = 50.0,
        high_risk_threshold: float = 75.0,
    ) -> List[Dict[str, Any]]:
        self.ensure_loaded()
        if not records:
            return []

        df = pd.DataFrame(records)
        engineered = engineer_features(df)

        with self._lock:
            X = self.preprocessor.transform(engineered)
            rf_probs = self.rf_model.predict_proba(X)[:, 1] * 100.0
            iso_scores = _compute_iso_anomaly_scores(self.iso_model, X)
            version = self.version or "v1.0.0"

        ensemble_scores = np.clip(0.70 * rf_probs + 0.30 * iso_scores, 0.0, 100.0)

        results: List[Dict[str, Any]] = []
        for idx, rec in enumerate(records):
            rf_s = round(float(rf_probs[idx]), 2)
            iso_s = round(float(iso_scores[idx]), 2)
            ens_s = round(float(ensemble_scores[idx]), 2)

            if ens_s >= high_risk_threshold:
                prediction = "Suspicious"
                risk_level = "High"
            elif ens_s >= suspicious_threshold:
                prediction = "Suspicious"
                risk_level = "Medium"
            else:
                prediction = "Normal"
                risk_level = "Low"

            merged_for_explain = dict(rec)
            # Fill derived hour if absent
            if merged_for_explain.get("transaction_hour") is None:
                merged_for_explain["transaction_hour"] = int(
                    engineered.iloc[idx]["transaction_hour"]
                )
            reasons = explain_transaction(merged_for_explain, rf_s, iso_s, ens_s)

            results.append(
                {
                    "prediction": prediction,
                    "risk_level": risk_level,
                    "risk_score": ens_s,
                    "rf_score": rf_s,
                    "iso_score": iso_s,
                    "reasons": reasons,
                    "model_version": version,
                }
            )
        return results

    def predict_one(
        self,
        record: Dict[str, Any],
        suspicious_threshold: float = 50.0,
        high_risk_threshold: float = 75.0,
    ) -> Dict[str, Any]:
        return self.predict_batch(
            [record],
            suspicious_threshold=suspicious_threshold,
            high_risk_threshold=high_risk_threshold,
        )[0]


predictor = FraudPredictor()
