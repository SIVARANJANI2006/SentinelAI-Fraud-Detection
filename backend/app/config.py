from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = PROJECT_ROOT / "backend"
DATASET_DIR = PROJECT_ROOT / "dataset"
MODELS_DIR = PROJECT_ROOT / "models"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "SentinelAI Fraud Detection"
    APP_VERSION: str = "1.0.0"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True

    JWT_SECRET_KEY: str = "sentinelai-dev-secret-key-change-in-production-9f8a7b6c5d4e3f2a"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 120
    ENABLE_DEMO_RESET_TOKEN: bool = True

    DATABASE_URL: str = f"sqlite:///{(BACKEND_DIR / 'fraud_detection.db').as_posix()}"

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    MAX_UPLOAD_SIZE_MB: int = 10
    MAX_CSV_ROWS: int = 5000
    DEFAULT_SUSPICIOUS_THRESHOLD: float = 50.0
    DEFAULT_HIGH_RISK_THRESHOLD: float = 75.0

    SEED_ADMIN_EMAIL: str = "admin@sentinelai.demo"
    SEED_ADMIN_PASSWORD: str = "Admin@12345"
    SEED_USER_EMAIL: str = "analyst@sentinelai.demo"
    SEED_USER_PASSWORD: str = "User@12345"

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]


settings = Settings()
