from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from app.database.connection import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(120), nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False, default="user", index=True)  # "admin" | "user"
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    last_login_at = Column(DateTime(timezone=True), nullable=True)

    transactions = relationship(
        "Transaction", back_populates="user", cascade="all, delete-orphan"
    )
    alerts = relationship(
        "Alert",
        foreign_keys="Alert.user_id",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    audit_logs = relationship("AuditLog", back_populates="user")


class Transaction(Base):
    __tablename__ = "transactions"

    id = Column(Integer, primary_key=True, index=True)
    transaction_uid = Column(String(64), unique=True, index=True, nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)

    amount = Column(Float, nullable=False)
    transaction_type = Column(String(60), nullable=False, index=True)
    merchant_category = Column(String(80), nullable=False, default="Retail", index=True)
    location = Column(String(120), nullable=True)
    is_international = Column(Boolean, nullable=False, default=False)
    device_type = Column(String(40), nullable=False, default="Web")
    transaction_hour = Column(Integer, nullable=True)
    day_of_week = Column(Integer, nullable=True)
    account_age_days = Column(Integer, nullable=False, default=365)
    tx_count_last_24h = Column(Integer, nullable=False, default=1)
    avg_amount_last_30d = Column(Float, nullable=False, default=150.0)
    is_new_device = Column(Boolean, nullable=False, default=False)
    distance_from_home_km = Column(Float, nullable=False, default=10.0)

    transaction_timestamp = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    source = Column(String(30), nullable=False, default="manual")  # manual | csv | seed

    # ML prediction outputs
    prediction = Column(String(20), nullable=False, index=True)  # Normal | Suspicious
    risk_level = Column(String(20), nullable=False, index=True)  # Low | Medium | High
    risk_score = Column(Float, nullable=False, index=True)
    rf_score = Column(Float, nullable=False, default=0.0)
    iso_score = Column(Float, nullable=False, default=0.0)
    risk_reasons = Column(Text, nullable=False, default="[]")  # JSON array of explanation strings
    model_version = Column(String(60), nullable=False, default="v1.0.0")

    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    user = relationship("User", back_populates="transactions")
    alert = relationship("Alert", back_populates="transaction", uselist=False, cascade="all, delete-orphan")


class Alert(Base):
    __tablename__ = "alerts"

    id = Column(Integer, primary_key=True, index=True)
    transaction_id = Column(
        Integer, ForeignKey("transactions.id", ondelete="CASCADE"), unique=True, nullable=False, index=True
    )
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    severity = Column(String(20), nullable=False, index=True)  # Medium | High | Critical
    status = Column(String(30), nullable=False, default="Open", index=True)  # Open | Reviewing | Resolved | False Positive
    risk_score = Column(Float, nullable=False)
    title = Column(String(200), nullable=False)
    reasons = Column(Text, nullable=False, default="[]")  # JSON array
    admin_notes = Column(Text, nullable=True)
    resolved_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    transaction = relationship("Transaction", back_populates="alert")
    user = relationship("User", foreign_keys=[user_id], back_populates="alerts")


class ModelVersion(Base):
    __tablename__ = "model_versions"

    id = Column(Integer, primary_key=True, index=True)
    version = Column(String(60), unique=True, nullable=False, index=True)
    algorithm = Column(String(120), nullable=False)
    dataset_name = Column(String(120), nullable=False)
    is_active = Column(Boolean, nullable=False, default=False, index=True)
    accuracy = Column(Float, nullable=False, default=0.0)
    precision = Column(Float, nullable=False, default=0.0)
    recall = Column(Float, nullable=False, default=0.0)
    f1_score = Column(Float, nullable=False, default=0.0)
    roc_auc = Column(Float, nullable=False, default=0.0)
    total_samples = Column(Integer, nullable=False, default=0)
    fraud_rate = Column(Float, nullable=False, default=0.0)
    metadata_json = Column(Text, nullable=False, default="{}")
    artifact_path = Column(String(255), nullable=False)
    notes = Column(Text, nullable=True)
    trained_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class SystemSetting(Base):
    __tablename__ = "system_settings"

    key = Column(String(80), primary_key=True)
    value = Column(String(255), nullable=False)
    description = Column(String(255), nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = Column(String(128), unique=True, nullable=False, index=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    used = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class RevokedToken(Base):
    __tablename__ = "revoked_tokens"

    id = Column(Integer, primary_key=True, index=True)
    jti = Column(String(128), unique=True, nullable=False, index=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    revoked_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    action = Column(String(120), nullable=False)
    details = Column(Text, nullable=True)
    ip_address = Column(String(64), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    user = relationship("User", back_populates="audit_logs")
