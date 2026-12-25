import re
from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, EmailStr, Field, field_validator


def _validate_strong_password(value: str) -> str:
    if len(value) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if not re.search(r"[A-Z]", value):
        raise ValueError("Password must include at least one uppercase letter.")
    if not re.search(r"[a-z]", value):
        raise ValueError("Password must include at least one lowercase letter.")
    if not re.search(r"\d", value):
        raise ValueError("Password must include at least one number.")
    return value


# ---------------- AUTH ----------------
class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)

    @field_validator("full_name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        s = v.strip()
        if len(s) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return s

    @field_validator("password")
    @classmethod
    def strong_password(cls, v: str) -> str:
        return _validate_strong_password(v)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=10, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def strong_password(cls, v: str) -> str:
        return _validate_strong_password(v)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def strong_password(cls, v: str) -> str:
        return _validate_strong_password(v)


class UpdateProfileRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)


class UserResponse(BaseModel):
    id: int
    full_name: str
    email: str
    role: str
    is_active: bool
    created_at: datetime
    last_login_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_at: str
    expires_in_minutes: int
    user: UserResponse


# ---------------- TRANSACTIONS ----------------
class TransactionAnalyzeRequest(BaseModel):
    transaction_id: Optional[str] = Field(default=None, max_length=64)
    amount: float = Field(gt=0, le=10_000_000)
    transaction_type: str = Field(min_length=2, max_length=60)
    merchant_category: str = Field(default="Retail", max_length=80)
    location: Optional[str] = Field(default="Mumbai, IN", max_length=120)
    is_international: bool = False
    device_type: str = Field(default="Web", max_length=40)
    transaction_timestamp: Optional[datetime] = None
    transaction_hour: Optional[int] = Field(default=None, ge=0, le=23)
    account_age_days: int = Field(default=365, ge=0, le=20000)
    tx_count_last_24h: int = Field(default=1, ge=0, le=1000)
    avg_amount_last_30d: float = Field(default=150.0, ge=0, le=10_000_000)
    is_new_device: bool = False
    distance_from_home_km: float = Field(default=10.0, ge=0, le=25000)


class TransactionResponse(BaseModel):
    id: int
    transaction_uid: str
    user_id: int
    user_email: Optional[str] = None
    amount: float
    transaction_type: str
    merchant_category: str
    location: Optional[str] = None
    is_international: bool
    device_type: str
    transaction_hour: Optional[int] = None
    account_age_days: int
    tx_count_last_24h: int
    avg_amount_last_30d: float
    is_new_device: bool
    distance_from_home_km: float
    transaction_timestamp: datetime
    source: str
    prediction: str
    risk_level: str
    risk_score: float
    rf_score: float
    iso_score: float
    risk_reasons: List[str]
    model_version: str
    created_at: datetime


class PaginatedTransactionsResponse(BaseModel):
    items: List[TransactionResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


class BatchUploadSummary(BaseModel):
    filename: str
    total_rows: int
    processed_rows: int
    skipped_rows: int
    normal_count: int
    suspicious_count: int
    high_risk_count: int
    alerts_created: int
    model_version: str
    sample_errors: List[str] = []
    results: List[TransactionResponse] = []


# ---------------- ALERTS ----------------
class AlertUpdateRequest(BaseModel):
    status: str = Field(pattern="^(Open|Reviewing|Resolved|False Positive)$")
    admin_notes: Optional[str] = Field(default=None, max_length=1000)


class AlertResponse(BaseModel):
    id: int
    transaction_id: int
    transaction_uid: str
    user_id: int
    user_email: Optional[str] = None
    amount: float
    transaction_type: str
    merchant_category: str
    location: Optional[str] = None
    severity: str
    status: str
    risk_score: float
    title: str
    reasons: List[str]
    admin_notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime


# ---------------- ADMIN / SETTINGS / ML ----------------
class AdminUserUpdateRequest(BaseModel):
    role: Optional[str] = Field(default=None, pattern="^(admin|user)$")
    is_active: Optional[bool] = None


class ThresholdUpdateRequest(BaseModel):
    suspicious_threshold: float = Field(ge=10.0, le=95.0)
    high_risk_threshold: float = Field(ge=20.0, le=99.0)

    @field_validator("high_risk_threshold")
    @classmethod
    def check_order(cls, v: float, info) -> float:
        susp = info.data.get("suspicious_threshold")
        if susp is not None and v <= susp:
            raise ValueError("High-risk threshold must be greater than suspicious threshold.")
        return v


class TrainModelRequest(BaseModel):
    version: Optional[str] = Field(default=None, max_length=40, pattern="^[a-zA-Z0-9._-]+$")
    n_estimators: int = Field(default=200, ge=50, le=600)
    max_depth: Optional[int] = Field(default=14, ge=4, le=40)
    contamination: float = Field(default=0.08, ge=0.01, le=0.30)
    notes: Optional[str] = Field(default=None, max_length=400)
    set_active: bool = True


class ModelVersionResponse(BaseModel):
    id: int
    version: str
    algorithm: str
    dataset_name: str
    is_active: bool
    accuracy: float
    precision: float
    recall: float
    f1_score: float
    roc_auc: float
    total_samples: int
    fraud_rate: float
    artifact_path: str
    notes: Optional[str] = None
    trained_at: datetime
    metadata: Dict[str, Any] = {}
