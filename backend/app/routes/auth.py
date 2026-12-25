from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.auth.limiter import limiter
from app.auth.security import (
    create_access_token,
    generate_reset_token,
    get_client_ip,
    get_current_user,
    get_current_user_and_payload,
    hash_password,
    hash_reset_token,
    verify_password,
)
from app.config import settings
from app.database.connection import get_db
from app.models.entities import (
    Alert,
    AuditLog,
    PasswordResetToken,
    RevokedToken,
    Transaction,
    User,
)
from app.schemas.schemas import (
    AuthResponse,
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    UpdateProfileRequest,
    UserResponse,
)
from app.services.core import log_audit

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
def register(
    request: Request,
    payload: RegisterRequest,
    db: Session = Depends(get_db),
):
    email = payload.email.lower().strip()
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        full_name=payload.full_name.strip(),
        email=email,
        password_hash=hash_password(payload.password),
        role="user",  # Never allow self-escalation to admin
        is_active=True,
        last_login_at=datetime.now(timezone.utc),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token_data = create_access_token(user.id, user.email, user.role)
    log_audit(
        db,
        action="USER_REGISTERED",
        user_id=user.id,
        details=f"Registered account {user.email}",
        ip_address=get_client_ip(request),
    )

    return AuthResponse(
        access_token=token_data["access_token"],
        expires_at=token_data["expires_at"],
        expires_in_minutes=token_data["expires_in_minutes"],
        user=UserResponse.model_validate(user),
    )


@router.post("/login", response_model=AuthResponse)
@limiter.limit("15/minute")
def login(
    request: Request,
    payload: LoginRequest,
    db: Session = Depends(get_db),
):
    email = payload.email.lower().strip()
    user = db.query(User).filter(User.email == email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        log_audit(
            db,
            action="LOGIN_FAILED",
            details=f"Failed login attempt for {email}",
            ip_address=get_client_ip(request),
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been deactivated. Please contact an administrator.",
        )

    user.last_login_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(user)

    token_data = create_access_token(user.id, user.email, user.role)
    log_audit(
        db,
        action="USER_LOGIN",
        user_id=user.id,
        details=f"Signed in as {user.role}",
        ip_address=get_client_ip(request),
    )

    return AuthResponse(
        access_token=token_data["access_token"],
        expires_at=token_data["expires_at"],
        expires_in_minutes=token_data["expires_in_minutes"],
        user=UserResponse.model_validate(user),
    )


@router.post("/logout")
def logout(
    request: Request,
    auth: tuple[User, dict] = Depends(get_current_user_and_payload),
    db: Session = Depends(get_db),
):
    user, payload = auth
    jti = payload.get("jti")
    exp_ts = payload.get("exp")
    if jti and exp_ts:
        exp_dt = datetime.fromtimestamp(exp_ts, tz=timezone.utc)
        existing = db.query(RevokedToken).filter(RevokedToken.jti == jti).first()
        if not existing:
            db.add(RevokedToken(jti=jti, expires_at=exp_dt))
            db.commit()

    log_audit(
        db,
        action="USER_LOGOUT",
        user_id=user.id,
        details="JWT token revoked on logout",
        ip_address=get_client_ip(request),
    )
    return {"message": "Successfully logged out."}


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return UserResponse.model_validate(current_user)


@router.get("/profile")
def get_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tx_query = db.query(Transaction).filter(Transaction.user_id == current_user.id)
    total_transactions = tx_query.count()
    suspicious_count = tx_query.filter(Transaction.prediction == "Suspicious").count()
    total_amount = (
        db.query(func.coalesce(func.sum(Transaction.amount), 0.0))
        .filter(Transaction.user_id == current_user.id)
        .scalar()
        or 0.0
    )
    open_alerts = (
        db.query(Alert)
        .filter(Alert.user_id == current_user.id, Alert.status.in_(["Open", "Reviewing"]))
        .count()
    )

    recent_activity = (
        db.query(AuditLog)
        .filter(AuditLog.user_id == current_user.id)
        .order_by(AuditLog.created_at.desc())
        .limit(12)
        .all()
    )

    return {
        "user": UserResponse.model_validate(current_user),
        "stats": {
            "total_transactions": total_transactions,
            "suspicious_transactions": suspicious_count,
            "normal_transactions": total_transactions - suspicious_count,
            "total_amount_analyzed": round(float(total_amount), 2),
            "open_alerts": open_alerts,
        },
        "recent_activity": [
            {
                "id": a.id,
                "action": a.action,
                "details": a.details,
                "created_at": a.created_at,
            }
            for a in recent_activity
        ],
    }


@router.put("/profile", response_model=UserResponse)
def update_profile(
    payload: UpdateProfileRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current_user.full_name = payload.full_name.strip()
    db.commit()
    db.refresh(current_user)
    log_audit(
        db,
        action="PROFILE_UPDATED",
        user_id=current_user.id,
        details="Updated display name",
    )
    return UserResponse.model_validate(current_user)


@router.post("/change-password")
def change_password(
    request: Request,
    payload: ChangePasswordRequest,
    auth: tuple[User, dict] = Depends(get_current_user_and_payload),
    db: Session = Depends(get_db),
):
    user, token_payload = auth
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    if payload.current_password == payload.new_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from the current password.",
        )

    user.password_hash = hash_password(payload.new_password)
    db.commit()

    log_audit(
        db,
        action="PASSWORD_CHANGED",
        user_id=user.id,
        details="User changed account password",
        ip_address=get_client_ip(request),
    )
    return {"message": "Password updated successfully."}


@router.post("/forgot-password")
@limiter.limit("6/minute")
def forgot_password(
    request: Request,
    payload: ForgotPasswordRequest,
    db: Session = Depends(get_db),
):
    email = payload.email.lower().strip()
    user = db.query(User).filter(User.email == email).first()

    response = {
        "message": (
            "If an account exists for that email, a password reset token has been generated. "
            "It expires in 15 minutes."
        )
    }

    if user and user.is_active:
        # Invalidate older unused tokens for this user
        db.query(PasswordResetToken).filter(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used == False,  # noqa: E712
        ).update({PasswordResetToken.used: True})

        raw_token = generate_reset_token()
        token_hash = hash_reset_token(raw_token)
        expires_at = datetime.now(timezone.utc) + timedelta(minutes=15)

        db.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=token_hash,
                expires_at=expires_at,
                used=False,
            )
        )
        db.commit()

        log_audit(
            db,
            action="PASSWORD_RESET_REQUESTED",
            user_id=user.id,
            details="Reset token created (15 min expiry)",
            ip_address=get_client_ip(request),
        )

        # In local development/demo without SMTP, return token explicitly labeled
        if settings.ENABLE_DEMO_RESET_TOKEN:
            response["demo_reset_token"] = raw_token
            response["expires_at"] = expires_at.isoformat()
            response["demo_notice"] = (
                "Development mode: SMTP is not configured, so the single-use reset token "
                "is returned here for demonstration."
            )

    return response


@router.post("/reset-password")
@limiter.limit("10/minute")
def reset_password(
    request: Request,
    payload: ResetPasswordRequest,
    db: Session = Depends(get_db),
):
    token_hash = hash_reset_token(payload.token.strip())
    record = (
        db.query(PasswordResetToken)
        .filter(
            PasswordResetToken.token_hash == token_hash,
            PasswordResetToken.used == False,  # noqa: E712
        )
        .first()
    )
    if not record:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or already used password reset token.",
        )

    exp = record.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < datetime.now(timezone.utc):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password reset token has expired. Please request a new one.",
        )

    user = db.query(User).filter(User.id == record.user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Associated user account not found.",
        )

    user.password_hash = hash_password(payload.new_password)
    record.used = True
    db.commit()

    log_audit(
        db,
        action="PASSWORD_RESET_COMPLETED",
        user_id=user.id,
        details="Password reset using valid single-use token",
        ip_address=get_client_ip(request),
    )
    return {"message": "Your password has been reset successfully. You can now sign in."}
