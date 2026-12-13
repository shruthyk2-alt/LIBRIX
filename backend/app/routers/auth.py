from collections import defaultdict
from datetime import timedelta
import time

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.deps import get_client_ip, get_current_user
from app.models import NotificationType, Student, User, UserRole
from app.schemas import (
    AuthResponse,
    ChangePasswordRequest,
    LoginRequest,
    STUDENT_ID_PATTERN,
    StudentRegisterRequest,
    UserOut,
)
from app.security import create_access_token, hash_password, verify_password
from app.services.audit import create_notification, log_audit
from app.services.library_service import generate_digital_card_id, generate_qr_verification_token

router = APIRouter(prefix="/api/auth", tags=["Authentication"])

# Simple in-memory sliding-window rate limiter for login attempts (per IP)
_FAILED_LOGINS: dict[str, list[float]] = defaultdict(list)
RATE_LIMIT_MAX_ATTEMPTS = 15
RATE_LIMIT_WINDOW_SECONDS = 60


def reset_rate_limiter() -> None:
    _FAILED_LOGINS.clear()


def _check_rate_limit(ip: str) -> None:
    now = time.monotonic()
    recent = [t for t in _FAILED_LOGINS[ip] if now - t < RATE_LIMIT_WINDOW_SECONDS]
    _FAILED_LOGINS[ip] = recent
    if len(recent) >= RATE_LIMIT_MAX_ATTEMPTS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed login attempts. Please wait one minute before trying again.",
        )


def _record_failed_login(ip: str) -> None:
    _FAILED_LOGINS[ip].append(time.monotonic())


def _load_user_full(db: Session, user_id: int) -> User:
    return (
        db.query(User)
        .options(joinedload(User.student_profile), joinedload(User.librarian_profile))
        .filter(User.id == user_id)
        .first()
    )


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register_student(
    payload: StudentRegisterRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    normalized_email = payload.email.lower().strip()
    student_id = payload.usn.strip().upper()

    if db.query(User.id).filter(User.email == normalized_email).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address is already registered.",
        )

    if db.query(Student.id).filter(Student.usn == student_id).first() or db.query(User.id).filter(
        func.upper(User.username) == student_id
    ).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Student ID '{student_id}' is already registered.",
        )

    card_id = generate_digital_card_id(db)
    qr_token = generate_qr_verification_token(db)

    user = User(
        username=student_id,
        email=normalized_email,
        password_hash=hash_password(payload.password),
        role=UserRole.STUDENT,
        full_name=payload.full_name,
        phone=payload.phone,
        is_active=True,
    )
    db.add(user)
    db.flush()

    student = Student(
        user_id=user.id,
        usn=student_id,
        department=payload.department,
        semester=payload.semester,
        digital_card_id=card_id,
        qr_verification_token=qr_token,
    )
    db.add(student)
    db.flush()

    create_notification(
        db,
        user_id=user.id,
        title="Welcome to LIBRIX!",
        message=(
            f"Your Digital Library Card ({card_id}) for Student ID {student_id} is now active. "
            f"Explore the catalogue and reserve available physical copies anytime."
        ),
        notification_type=NotificationType.SUCCESS,
    )
    log_audit(
        db,
        actor_user_id=user.id,
        action="STUDENT_REGISTERED",
        entity_type="student",
        entity_id=student.id,
        details={"student_id": student_id, "digital_card_id": card_id, "department": student.department},
        ip_address=get_client_ip(request),
    )
    db.commit()

    full_user = _load_user_full(db, user.id)
    token = create_access_token({"sub": str(user.id), "role": user.role.value})
    return AuthResponse(access_token=token, user=UserOut.model_validate(full_user))


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    ip = get_client_ip(request)
    _check_rate_limit(ip)

    raw_ident = (payload.identifier or "").strip()
    ident_lower = raw_ident.lower()
    ident_upper = raw_ident.upper()

    # Lookup by username (10-char Student ID or staff username like 'librarian'/'admin') or email
    user = (
        db.query(User)
        .options(joinedload(User.student_profile), joinedload(User.librarian_profile))
        .filter(
            or_(
                func.lower(User.username) == ident_lower,
                func.lower(User.email) == ident_lower,
            )
        )
        .first()
    )

    if not user:
        # Also match by Student.usn in case username differs
        student_row = db.query(Student).filter(func.upper(Student.usn) == ident_upper).first()
        if student_row:
            user = _load_user_full(db, student_row.user_id)

    if not user:
        _record_failed_login(ip)
        # Provide helpful validation feedback if it doesn't look like a valid staff username, email, or 10-char Student ID
        if "@" not in raw_ident and ident_lower not in ("librarian", "admin") and not STUDENT_ID_PATTERN.match(raw_ident):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid Student ID format. Student IDs must be exactly 10 alphanumeric characters (e.g. 1KT25EC052).",
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect Student ID / username or invalid credentials.",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is inactive. Please contact the library administrator.",
        )

    if not verify_password(payload.password, user.password_hash):
        _record_failed_login(ip)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect password. Please verify your credentials and try again.",
        )

    # Clear recent failed attempts on successful authentication
    _FAILED_LOGINS.pop(ip, None)

    log_audit(
        db,
        actor_user_id=user.id,
        action="USER_LOGIN",
        entity_type="user",
        entity_id=user.id,
        details={"username": user.username, "role": user.role.value},
        ip_address=ip,
    )
    db.commit()

    expires = timedelta(days=7) if payload.remember_me else timedelta(hours=12)
    token = create_access_token({"sub": str(user.id), "role": user.role.value}, expires_delta=expires)
    return AuthResponse(access_token=token, user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    full_user = _load_user_full(db, current_user.id)
    return UserOut.model_validate(full_user)


@router.post("/logout")
def logout(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    log_audit(
        db,
        actor_user_id=current_user.id,
        action="USER_LOGOUT",
        entity_type="user",
        entity_id=current_user.id,
        ip_address=get_client_ip(request),
    )
    db.commit()
    return {"message": "Logged out successfully."}


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    current_user.password_hash = hash_password(payload.new_password)
    log_audit(
        db,
        actor_user_id=current_user.id,
        action="PASSWORD_CHANGED",
        entity_type="user",
        entity_id=current_user.id,
        ip_address=get_client_ip(request),
    )
    db.commit()
    return {"message": "Password updated successfully."}
