import json
import os
import secrets
import shutil
import subprocess
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session, joinedload

from app.config import settings
from app.database import get_db
from app.deps import get_client_ip, require_roles
from app.models import (
    AuditLog,
    Book,
    BookCopy,
    BorrowRecord,
    Librarian,
    PurchaseRequest,
    Reservation,
    Sale,
    Student,
    SystemSetting,
    User,
    UserRole,
    ensure_utc,
    utcnow,
)
from app.schemas import (
    AdminCreateStaffRequest,
    AdminUpdateUserRequest,
    AuditLogOut,
    SystemSettingOut,
    SystemSettingUpdate,
    UserOut,
)
from app.security import hash_password
from app.services.audit import log_audit
from app.services.settings_service import ensure_default_settings

router = APIRouter(prefix="/api/admin", tags=["Administrator"])

BACKUPS_DIR = Path(__file__).resolve().parent.parent.parent / "backups"
BACKUPS_DIR.mkdir(parents=True, exist_ok=True)


@router.get("/users", response_model=List[UserOut])
def list_users(
    role: Optional[UserRole] = None,
    q: Optional[str] = None,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    query = db.query(User).options(
        joinedload(User.student_profile),
        joinedload(User.librarian_profile),
    )
    if role:
        query = query.filter(User.role == role)
    if q and q.strip():
        term = f"%{q.strip()}%"
        query = query.filter((User.full_name.ilike(term)) | (User.email.ilike(term)))
    return query.order_by(User.created_at.desc()).all()


@router.post("/staff", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_staff_account(
    payload: AdminCreateStaffRequest,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    """Authorized administrative endpoint to create Librarian or Administrator accounts."""
    normalized_email = payload.email.lower().strip()
    if db.query(User.id).filter(User.email == normalized_email).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with this email already exists.",
        )

    username = (payload.username or normalized_email.split("@")[0]).strip().lower()
    if db.query(User.id).filter(User.username == username).first():
        username = f"{username}_{secrets.randbelow(900) + 100}"

    user = User(
        username=username,
        email=normalized_email,
        password_hash=hash_password(payload.password),
        role=payload.role,
        full_name=payload.full_name.strip(),
        phone=payload.phone.strip() if payload.phone else None,
        is_active=True,
    )
    db.add(user)
    db.flush()

    if payload.role == UserRole.LIBRARIAN:
        emp_id = (payload.employee_id or f"LIB-{utcnow().year}-{secrets.randbelow(9000) + 1000}").strip().upper()
        if db.query(Librarian.id).filter(Librarian.employee_id == emp_id).first():
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Employee ID '{emp_id}' is already assigned.",
            )
        db.add(
            Librarian(
                user_id=user.id,
                employee_id=emp_id,
                desk_section=(payload.desk_section or "Main Circulation Desk").strip(),
            )
        )

    log_audit(
        db,
        actor_user_id=current_user.id,
        action="STAFF_ACCOUNT_CREATED",
        entity_type="user",
        entity_id=user.id,
        details={"email": user.email, "role": user.role.value},
        ip_address=get_client_ip(request),
    )
    db.commit()

    loaded = (
        db.query(User)
        .options(joinedload(User.student_profile), joinedload(User.librarian_profile))
        .filter(User.id == user.id)
        .first()
    )
    return loaded


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: int,
    payload: AdminUpdateUserRequest,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    user = (
        db.query(User)
        .options(joinedload(User.student_profile), joinedload(User.librarian_profile))
        .filter(User.id == user_id)
        .first()
    )
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if user.id == current_user.id and payload.is_active is False:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot deactivate your own administrator account.",
        )
    if user.id == current_user.id and payload.role and payload.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot remove your own ADMIN role.",
        )

    changes = payload.model_dump(exclude_unset=True)
    if "full_name" in changes and changes["full_name"]:
        user.full_name = changes["full_name"].strip()
    if "phone" in changes:
        user.phone = changes["phone"].strip() if changes["phone"] else None
    if "is_active" in changes and changes["is_active"] is not None:
        user.is_active = changes["is_active"]
    if "role" in changes and changes["role"] is not None:
        new_role = changes["role"]
        if new_role == UserRole.STUDENT and not user.student_profile:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot convert a non-student account to STUDENT without a USN and student registration.",
            )
        user.role = new_role
        if new_role == UserRole.LIBRARIAN and not user.librarian_profile:
            emp_id = f"LIB-{utcnow().year}-{secrets.randbelow(9000) + 1000}"
            db.add(
                Librarian(
                    user_id=user.id,
                    employee_id=emp_id,
                    desk_section=(payload.desk_section or "Main Circulation Desk"),
                )
            )
    if "desk_section" in changes and changes["desk_section"] and user.librarian_profile:
        user.librarian_profile.desk_section = changes["desk_section"].strip()

    log_audit(
        db,
        actor_user_id=current_user.id,
        action="USER_UPDATED",
        entity_type="user",
        entity_id=user.id,
        details=changes,
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(user)
    return user


# --- System Settings ---

@router.get("/settings", response_model=List[SystemSettingOut])
def get_system_settings(
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    ensure_default_settings(db)
    return db.query(SystemSetting).order_by(SystemSetting.key.asc()).all()


@router.put("/settings/{key}", response_model=SystemSettingOut)
def update_system_setting(
    key: str,
    payload: SystemSettingUpdate,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    ensure_default_settings(db)
    row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Setting key not found.")

    int_keys = {"reservation_hours", "borrow_days", "max_active_reservations", "max_active_borrows"}
    if key in int_keys:
        try:
            val = int(payload.value)
            if val < 1 or val > 365:
                raise ValueError()
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Setting '{key}' must be a positive integer between 1 and 365.",
            )

    old_val = row.value
    row.value = payload.value.strip()
    log_audit(
        db,
        actor_user_id=current_user.id,
        action="SYSTEM_SETTING_UPDATED",
        entity_type="system_setting",
        entity_id=key,
        details={"old_value": old_val, "new_value": row.value},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(row)
    return row


# --- Audit Logs ---

@router.get("/audit-logs", response_model=List[AuditLogOut])
def get_audit_logs(
    action: Optional[str] = None,
    entity_type: Optional[str] = None,
    limit: int = Query(100, ge=1, le=300),
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    query = db.query(AuditLog).options(joinedload(AuditLog.actor))
    if action and action.strip():
        query = query.filter(AuditLog.action.ilike(f"%{action.strip()}%"))
    if entity_type and entity_type.strip():
        query = query.filter(AuditLog.entity_type == entity_type.strip())
    rows = query.order_by(AuditLog.created_at.desc()).limit(limit).all()
    return [
        AuditLogOut(
            id=r.id,
            actor_user_id=r.actor_user_id,
            actor_name=r.actor.full_name if r.actor else "System",
            actor_role=r.actor.role.value if r.actor else "SYSTEM",
            action=r.action,
            entity_type=r.entity_type,
            entity_id=r.entity_id,
            details=r.details,
            ip_address=r.ip_address,
            created_at=ensure_utc(r.created_at),
        )
        for r in rows
    ]


# --- Database Backups ---

@router.get("/backups")
def list_backups(current_user: User = Depends(require_roles(UserRole.ADMIN))):
    files = []
    for p in sorted(BACKUPS_DIR.iterdir(), key=lambda f: f.stat().st_mtime, reverse=True):
        if p.is_file() and p.suffix in (".json", ".sql", ".db"):
            stat = p.stat()
            files.append(
                {
                    "filename": p.name,
                    "size_bytes": stat.st_size,
                    "created_at": stat.st_mtime,
                }
            )
    return files


@router.post("/backups", status_code=status.HTTP_201_CREATED)
def create_database_backup(
    request: Request,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    """Create a real database snapshot (pg_dump for PostgreSQL if available, plus JSON logical export)."""
    stamp = utcnow().strftime("%Y%m%d_%H%M%S")
    db_url = settings.normalized_database_url
    backup_file: Optional[Path] = None

    if db_url.startswith("postgresql") and shutil.which("pg_dump"):
        sql_path = BACKUPS_DIR / f"librix_pg_backup_{stamp}.sql"
        pg_url = db_url.replace("postgresql+psycopg2://", "postgresql://", 1)
        res = subprocess.run(["pg_dump", pg_url, "-f", str(sql_path)], capture_output=True, text=True)
        if res.returncode == 0:
            backup_file = sql_path

    if backup_file is None:
        # Portable logical JSON backup (excludes password hashes for security)
        json_path = BACKUPS_DIR / f"librix_backup_{stamp}.json"
        snapshot = {
            "exported_at_utc": utcnow().isoformat(),
            "database_dialect": db.bind.dialect.name if db.bind else "unknown",
            "counts": {
                "users": db.query(User).count(),
                "students": db.query(Student).count(),
                "books": db.query(Book).count(),
                "book_copies": db.query(BookCopy).count(),
                "reservations": db.query(Reservation).count(),
                "borrow_records": db.query(BorrowRecord).count(),
                "purchase_requests": db.query(PurchaseRequest).count(),
                "sales": db.query(Sale).count(),
            },
            "books": [
                {
                    "id": b.id,
                    "title": b.title,
                    "author": b.author,
                    "isbn": b.isbn,
                    "publisher": b.publisher,
                    "edition": b.edition,
                    "category": b.category,
                    "eligible_for_sale": b.eligible_for_sale,
                    "sale_price": str(b.sale_price) if b.sale_price is not None else None,
                }
                for b in db.query(Book).all()
            ],
            "book_copies": [
                {
                    "id": c.id,
                    "book_id": c.book_id,
                    "accession_number": c.accession_number,
                    "status": c.status.value,
                    "shelf_location": c.shelf_location,
                    "condition": c.condition,
                }
                for c in db.query(BookCopy).all()
            ],
            "students": [
                {
                    "id": s.id,
                    "usn": s.usn,
                    "digital_card_id": s.digital_card_id,
                    "department": s.department,
                    "semester": s.semester,
                }
                for s in db.query(Student).all()
            ],
            "settings": [
                {"key": s.key, "value": s.value} for s in db.query(SystemSetting).all()
            ],
        }
        json_path.write_text(json.dumps(snapshot, indent=2), encoding="utf-8")
        backup_file = json_path

    log_audit(
        db,
        actor_user_id=current_user.id,
        action="DATABASE_BACKUP_CREATED",
        entity_type="backup",
        entity_id=backup_file.name,
        details={"size_bytes": backup_file.stat().st_size},
        ip_address=get_client_ip(request),
    )
    db.commit()
    return {
        "filename": backup_file.name,
        "size_bytes": backup_file.stat().st_size,
        "message": "Database backup created successfully.",
    }


@router.get("/backups/{filename}/download")
def download_backup(
    filename: str,
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
):
    safe_name = os.path.basename(filename)
    target = (BACKUPS_DIR / safe_name).resolve()
    if not str(target).startswith(str(BACKUPS_DIR.resolve())) or not target.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Backup file not found.")
    return FileResponse(path=target, filename=safe_name, media_type="application/octet-stream")
