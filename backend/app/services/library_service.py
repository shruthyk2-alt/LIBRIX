import base64
import io
import math
import secrets
from datetime import timedelta
from decimal import Decimal
from typing import Optional

import qrcode
from fastapi import HTTPException, status
from sqlalchemy import update
from sqlalchemy.orm import Session, joinedload

from app.models import (
    Book,
    BookCopy,
    BorrowRecord,
    BorrowStatus,
    CopyStatus,
    NotificationType,
    PurchaseRequest,
    PurchaseRequestStatus,
    RenewalRequest,
    RenewalStatus,
    Reservation,
    ReservationStatus,
    Sale,
    Student,
    User,
    UserRole,
    WaitingListEntry,
    WaitingListStatus,
    ensure_utc,
    utcnow,
)
from app.services.audit import create_notification, log_audit
from app.services.extended_service import (
    expire_waiting_list_offers,
    offer_copy_to_next_waitlisted,
    record_condition_change,
)
from app.services.settings_service import get_int_setting


def generate_digital_card_id(db: Session) -> str:
    """Generate a guaranteed-unique LIBRIX Digital Library Card ID (e.g. LIB-2026-0004)."""
    year = utcnow().year
    existing_count = db.query(Student.id).count()
    for offset in range(1, 500):
        candidate = f"LIB-{year}-{existing_count + offset:04d}"
        if not db.query(Student.id).filter(Student.digital_card_id == candidate).first():
            return candidate
    for _ in range(25):
        candidate = f"LIB-{year}-{secrets.randbelow(900000) + 100000}"
        if not db.query(Student.id).filter(Student.digital_card_id == candidate).first():
            return candidate
    raise RuntimeError("Unable to generate unique Digital Card ID.")


def generate_qr_verification_token(db: Session) -> str:
    """Generate an opaque, non-sensitive QR verification token for a Digital Library Card."""
    for _ in range(25):
        token = f"LIBRIX-VRF-{secrets.token_hex(8).upper()}"
        if not db.query(Student.id).filter(Student.qr_verification_token == token).first():
            return token
    raise RuntimeError("Unable to generate unique QR verification token.")


def generate_reservation_code(db: Session) -> str:
    """Generate a human-readable unique reservation code (e.g. RES-2026-4821)."""
    year = utcnow().year
    for _ in range(50):
        code = f"RES-{year}-{secrets.randbelow(9000) + 1000}"
        if not db.query(Reservation.id).filter(Reservation.reservation_code == code).first():
            return code
    return f"RES-{year}-{secrets.token_hex(4).upper()}"


def generate_qr_base64(payload: str) -> str:
    """Return a PNG QR code encoded as a data URI for the Digital Library Card."""
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=8,
        border=2,
    )
    qr.add_data(payload)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#10264A", back_color="#FFFFFF")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{b64}"


def _notify_librarians(
    db: Session,
    *,
    title: str,
    message: str,
    notification_type: NotificationType = NotificationType.INFO,
) -> None:
    librarians = (
        db.query(User)
        .filter(User.role == UserRole.LIBRARIAN, User.is_active.is_(True))
        .all()
    )
    for lib in librarians:
        create_notification(
            db,
            user_id=lib.id,
            title=title,
            message=message,
            notification_type=notification_type,
        )


def release_expired_reservations(db: Session) -> int:
    """Expire active reservations past expires_at UTC, send expiring-soon alerts, and restore copies."""
    now = utcnow()
    active_reservations = (
        db.query(Reservation)
        .options(
            joinedload(Reservation.book_copy).joinedload(BookCopy.book),
            joinedload(Reservation.student).joinedload(Student.user),
        )
        .filter(Reservation.status == ReservationStatus.ACTIVE)
        .all()
    )

    expired_count = 0
    dirty = False
    for res in active_reservations:
        expires_at = ensure_utc(res.expires_at)
        if not expires_at:
            continue
        title = res.book_copy.book.title if (res.book_copy and res.book_copy.book) else "Book"
        acc = res.book_copy.accession_number if res.book_copy else ""

        if expires_at <= now:
            res.status = ReservationStatus.EXPIRED
            if res.book_copy and res.book_copy.status == CopyStatus.RESERVED:
                res.book_copy.status = CopyStatus.AVAILABLE
                db.flush()
                offer_copy_to_next_waitlisted(db, res.book_copy)
            if res.student:
                create_notification(
                    db,
                    user_id=res.student.user_id,
                    title="Reservation Expired",
                    message=(
                        f"Your 24-hour reservation ({res.reservation_code}) for '{title}' "
                        f"(Copy #{acc}) has expired and the copy is now AVAILABLE again."
                    ),
                    notification_type=NotificationType.WARNING,
                )
            log_audit(
                db,
                action="RESERVATION_EXPIRED",
                entity_type="reservation",
                entity_id=res.id,
                details={
                    "reservation_code": res.reservation_code,
                    "book_copy_id": res.book_copy_id,
                    "student_id": res.student_id,
                },
            )
            expired_count += 1
            dirty = True
        elif (expires_at - now) <= timedelta(hours=3) and not res.expiring_soon_notified:
            res.expiring_soon_notified = True
            dirty = True
            if res.student:
                create_notification(
                    db,
                    user_id=res.student.user_id,
                    title="Reservation Expiring Soon",
                    message=(
                        f"Your reservation ({res.reservation_code}) for '{title}' (Copy #{acc}) "
                        f"expires in under 3 hours. Please collect it from the library desk soon."
                    ),
                    notification_type=NotificationType.REMINDER,
                )
                _notify_librarians(
                    db,
                    title="Upcoming Reservation Expiry",
                    message=(
                        f"Reservation {res.reservation_code} for {res.student.user.full_name} "
                        f"({res.student.usn}) — Copy #{acc} expires in under 3 hours."
                    ),
                    notification_type=NotificationType.WARNING,
                )

    if dirty:
        db.commit()
    return expired_count


def process_overdue_and_reminders(db: Session) -> dict:
    """Update overdue borrow records and send 3-day, due-date, and overdue reminders."""
    now = utcnow()
    active_borrows = (
        db.query(BorrowRecord)
        .options(
            joinedload(BorrowRecord.book_copy).joinedload(BookCopy.book),
            joinedload(BorrowRecord.student).joinedload(Student.user),
        )
        .filter(BorrowRecord.status.in_([BorrowStatus.ISSUED, BorrowStatus.OVERDUE]))
        .all()
    )

    marked_overdue = 0
    reminders_sent = 0
    dirty = False

    for rec in active_borrows:
        due = ensure_utc(rec.due_date)
        if not due:
            continue
        delta = due - now
        title = rec.book_copy.book.title if (rec.book_copy and rec.book_copy.book) else "Book"
        acc = rec.book_copy.accession_number if rec.book_copy else ""

        if delta.total_seconds() < 0:
            if rec.status != BorrowStatus.OVERDUE:
                rec.status = BorrowStatus.OVERDUE
                marked_overdue += 1
                dirty = True
            if not rec.reminder_overdue_sent and rec.student:
                create_notification(
                    db,
                    user_id=rec.student.user_id,
                    title="Book Overdue",
                    message=(
                        f"'{title}' (Copy #{acc}) is overdue! Please return it to the library desk "
                        f"promptly or submit a purchase request if eligible."
                    ),
                    notification_type=NotificationType.OVERDUE,
                )
                _notify_librarians(
                    db,
                    title="Book Overdue",
                    message=(
                        f"{rec.student.user.full_name} ({rec.student.usn}) has an overdue copy: "
                        f"'{title}' (Copy #{acc})."
                    ),
                    notification_type=NotificationType.OVERDUE,
                )
                rec.reminder_overdue_sent = True
                reminders_sent += 1
                dirty = True
        elif delta <= timedelta(hours=24):
            if not rec.reminder_due_sent and rec.student:
                create_notification(
                    db,
                    user_id=rec.student.user_id,
                    title="Due-Date Reminder",
                    message=(
                        f"Reminder: '{title}' (Copy #{acc}) is due today "
                        f"({due.strftime('%Y-%m-%d %H:%M UTC')}). Please return it on time."
                    ),
                    notification_type=NotificationType.REMINDER,
                )
                rec.reminder_due_sent = True
                reminders_sent += 1
                dirty = True
        elif delta <= timedelta(days=3):
            if not rec.reminder_3d_sent and rec.student:
                create_notification(
                    db,
                    user_id=rec.student.user_id,
                    title="Three-Day Return Reminder",
                    message=(
                        f"Friendly reminder: '{title}' (Copy #{acc}) is due within 3 days "
                        f"({due.strftime('%Y-%m-%d')})."
                    ),
                    notification_type=NotificationType.REMINDER,
                )
                rec.reminder_3d_sent = True
                reminders_sent += 1
                dirty = True

    if dirty:
        db.commit()
    return {"marked_overdue": marked_overdue, "reminders_sent": reminders_sent}


def create_reservation_for_student(
    db: Session,
    *,
    student: Student,
    book_copy_id: int,
    ip_address: Optional[str] = None,
) -> Reservation:
    """Create a 24-hour reservation with atomic concurrency protection."""
    release_expired_reservations(db)
    expire_waiting_list_offers(db)

    max_res = get_int_setting(db, "max_active_reservations", 3)
    res_hours = get_int_setting(db, "reservation_hours", 24)

    active_count = (
        db.query(Reservation)
        .filter(
            Reservation.student_id == student.id,
            Reservation.status == ReservationStatus.ACTIVE,
        )
        .count()
    )
    if active_count >= max_res:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"You have reached the maximum limit of {max_res} active reservations.",
        )

    copy_query = db.query(BookCopy).options(joinedload(BookCopy.book)).filter(BookCopy.id == book_copy_id)
    if db.bind and db.bind.dialect.name == "postgresql":
        copy_query = copy_query.with_for_update()
    copy = copy_query.first()
    if not copy:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Physical book copy not found.")

    if copy.status != CopyStatus.AVAILABLE:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Copy #{copy.accession_number} is currently {copy.status.value} and cannot be reserved.",
        )

    # Check if this copy is currently held on an active waiting-list offer
    active_offer = (
        db.query(WaitingListEntry)
        .filter(
            WaitingListEntry.offered_copy_id == book_copy_id,
            WaitingListEntry.status == WaitingListStatus.OFFERED,
        )
        .first()
    )
    if active_offer and active_offer.student_id != student.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Copy #{copy.accession_number} is currently held on a waiting-list offer for another student.",
        )

    result = db.execute(
        update(BookCopy)
        .where(BookCopy.id == book_copy_id, BookCopy.status == CopyStatus.AVAILABLE)
        .values(status=CopyStatus.RESERVED, updated_at=utcnow())
    )
    if result.rowcount != 1:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This physical copy was just reserved by another student. Please choose another copy.",
        )

    existing_active = (
        db.query(Reservation)
        .filter(
            Reservation.book_copy_id == book_copy_id,
            Reservation.status == ReservationStatus.ACTIVE,
        )
        .first()
    )
    if existing_active:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This physical copy already has an active reservation.",
        )

    now = utcnow()
    expires_at = now + timedelta(hours=res_hours)
    res_code = generate_reservation_code(db)
    reservation = Reservation(
        reservation_code=res_code,
        student_id=student.id,
        book_copy_id=book_copy_id,
        status=ReservationStatus.ACTIVE,
        reserved_at=now,
        expires_at=expires_at,
    )
    db.add(reservation)
    if active_offer and active_offer.student_id == student.id:
        active_offer.status = WaitingListStatus.FULFILLED
    db.flush()

    book_title = copy.book.title if copy.book else "Book"
    create_notification(
        db,
        user_id=student.user_id,
        title="Reservation Confirmed",
        message=(
            f"Reservation {res_code} confirmed for '{book_title}' (Copy #{copy.accession_number}). "
            f"Please collect it from the library desk within {res_hours} hours."
        ),
        notification_type=NotificationType.SUCCESS,
    )
    _notify_librarians(
        db,
        title="New Reservation — Pickup Pending",
        message=(
            f"{student.user.full_name} ({student.usn}) reserved '{book_title}' "
            f"(Copy #{copy.accession_number}, {res_code})."
        ),
        notification_type=NotificationType.INFO,
    )
    log_audit(
        db,
        actor_user_id=student.user_id,
        action="RESERVATION_CREATED",
        entity_type="reservation",
        entity_id=reservation.id,
        details={
            "reservation_code": res_code,
            "book_copy_id": book_copy_id,
            "accession_number": copy.accession_number,
            "expires_at": expires_at.isoformat(),
        },
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(reservation)
    return reservation


def cancel_student_reservation(
    db: Session,
    *,
    student: Student,
    reservation_id: int,
    ip_address: Optional[str] = None,
) -> Reservation:
    release_expired_reservations(db)

    res = (
        db.query(Reservation)
        .options(joinedload(Reservation.book_copy).joinedload(BookCopy.book))
        .filter(Reservation.id == reservation_id, Reservation.student_id == student.id)
        .first()
    )
    if not res:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reservation not found.")
    if res.status != ReservationStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot cancel reservation with status {res.status.value}.",
        )

    res.status = ReservationStatus.CANCELLED
    if res.book_copy and res.book_copy.status == CopyStatus.RESERVED:
        res.book_copy.status = CopyStatus.AVAILABLE
        db.flush()
        offer_copy_to_next_waitlisted(db, res.book_copy)

    log_audit(
        db,
        actor_user_id=student.user_id,
        action="RESERVATION_CANCELLED",
        entity_type="reservation",
        entity_id=res.id,
        details={"reservation_code": res.reservation_code, "book_copy_id": res.book_copy_id},
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(res)
    return res


def confirm_reservation_pickup(
    db: Session,
    *,
    librarian_user: User,
    reservation_id: int,
    expected_accession: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> BorrowRecord:
    """Verify student, active reservation, physical copy; mark FULFILLED & issue for 14 days."""
    release_expired_reservations(db)

    res_query = (
        db.query(Reservation)
        .options(
            joinedload(Reservation.student).joinedload(Student.user),
            joinedload(Reservation.book_copy).joinedload(BookCopy.book),
        )
        .filter(Reservation.id == reservation_id)
    )
    if db.bind and db.bind.dialect.name == "postgresql":
        res_query = res_query.with_for_update()
    res = res_query.first()
    if not res:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reservation not found.")

    if res.status == ReservationStatus.EXPIRED or (
        ensure_utc(res.expires_at) and ensure_utc(res.expires_at) <= utcnow()
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This reservation has expired and cannot be collected.",
        )
    if res.status != ReservationStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Reservation is not active (current status: {res.status.value}).",
        )

    copy = res.book_copy
    if not copy or copy.status != CopyStatus.RESERVED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Physical copy is not in RESERVED state.",
        )

    if expected_accession and copy.accession_number.upper() != expected_accession.strip().lstrip("#").upper():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Accession number mismatch: expected #{copy.accession_number}, "
                f"got #{expected_accession.strip().lstrip('#').upper()}."
            ),
        )

    max_borrows = get_int_setting(db, "max_active_borrows", 5)
    active_borrows = (
        db.query(BorrowRecord)
        .filter(
            BorrowRecord.student_id == res.student_id,
            BorrowRecord.status.in_([BorrowStatus.ISSUED, BorrowStatus.OVERDUE]),
        )
        .count()
    )
    if active_borrows >= max_borrows:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Student has reached the maximum limit of {max_borrows} borrowed books.",
        )

    updated = db.execute(
        update(BookCopy)
        .where(BookCopy.id == copy.id, BookCopy.status == CopyStatus.RESERVED)
        .values(status=CopyStatus.ISSUED, updated_at=utcnow())
    )
    if updated.rowcount != 1:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Copy status changed concurrently; please refresh and retry.",
        )

    borrow_days = get_int_setting(db, "borrow_days", 14)
    now = utcnow()
    due_date = now + timedelta(days=borrow_days)

    res.status = ReservationStatus.FULFILLED
    res.collected_at = now

    borrow = BorrowRecord(
        student_id=res.student_id,
        book_copy_id=copy.id,
        reservation_id=res.id,
        issued_by_id=librarian_user.id,
        issued_at=now,
        due_date=due_date,
        status=BorrowStatus.ISSUED,
    )
    db.add(borrow)
    db.flush()

    book_title = copy.book.title if copy.book else "Book"
    create_notification(
        db,
        user_id=res.student.user_id,
        title="Book Issued",
        message=(
            f"'{book_title}' (Copy #{copy.accession_number}) has been issued to you. "
            f"Return deadline: {due_date.strftime('%Y-%m-%d')} ({borrow_days} days)."
        ),
        notification_type=NotificationType.SUCCESS,
    )
    log_audit(
        db,
        actor_user_id=librarian_user.id,
        action="BOOK_ISSUED_FROM_RESERVATION",
        entity_type="borrow_record",
        entity_id=borrow.id,
        details={
            "reservation_id": res.id,
            "reservation_code": res.reservation_code,
            "student_id": res.student_id,
            "book_copy_id": copy.id,
            "accession_number": copy.accession_number,
            "due_date": due_date.isoformat(),
        },
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(borrow)
    return borrow


def issue_book_directly(
    db: Session,
    *,
    librarian_user: User,
    student_id: int,
    book_copy_id: int,
    ip_address: Optional[str] = None,
) -> BorrowRecord:
    """Allow a librarian to directly issue an AVAILABLE physical copy to a verified student."""
    release_expired_reservations(db)

    student = db.query(Student).options(joinedload(Student.user)).filter(Student.id == student_id).first()
    if not student or not student.user.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Active student not found.")

    copy = db.query(BookCopy).options(joinedload(BookCopy.book)).filter(BookCopy.id == book_copy_id).first()
    if not copy:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Physical book copy not found.")
    if copy.status != CopyStatus.AVAILABLE:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Copy #{copy.accession_number} is {copy.status.value} and cannot be issued.",
        )

    max_borrows = get_int_setting(db, "max_active_borrows", 5)
    active_borrows = (
        db.query(BorrowRecord)
        .filter(
            BorrowRecord.student_id == student.id,
            BorrowRecord.status.in_([BorrowStatus.ISSUED, BorrowStatus.OVERDUE]),
        )
        .count()
    )
    if active_borrows >= max_borrows:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Student has reached the maximum limit of {max_borrows} borrowed books.",
        )

    updated = db.execute(
        update(BookCopy)
        .where(BookCopy.id == copy.id, BookCopy.status == CopyStatus.AVAILABLE)
        .values(status=CopyStatus.ISSUED, updated_at=utcnow())
    )
    if updated.rowcount != 1:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Copy is no longer available.",
        )

    borrow_days = get_int_setting(db, "borrow_days", 14)
    now = utcnow()
    due_date = now + timedelta(days=borrow_days)

    borrow = BorrowRecord(
        student_id=student.id,
        book_copy_id=copy.id,
        issued_by_id=librarian_user.id,
        issued_at=now,
        due_date=due_date,
        status=BorrowStatus.ISSUED,
    )
    db.add(borrow)
    db.flush()

    book_title = copy.book.title if copy.book else "Book"
    create_notification(
        db,
        user_id=student.user_id,
        title="Book Issued",
        message=(
            f"'{book_title}' (Copy #{copy.accession_number}) was issued to your account. "
            f"Return due on {due_date.strftime('%Y-%m-%d')}."
        ),
        notification_type=NotificationType.SUCCESS,
    )
    log_audit(
        db,
        actor_user_id=librarian_user.id,
        action="BOOK_ISSUED_DIRECT",
        entity_type="borrow_record",
        entity_id=borrow.id,
        details={
            "student_id": student.id,
            "book_copy_id": copy.id,
            "accession_number": copy.accession_number,
            "due_date": due_date.isoformat(),
        },
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(borrow)
    return borrow


def process_book_return(
    db: Session,
    *,
    librarian_user: User,
    borrow_record_id: int,
    condition: Optional[str] = None,
    condition_notes: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> BorrowRecord:
    borrow = (
        db.query(BorrowRecord)
        .options(
            joinedload(BorrowRecord.student),
            joinedload(BorrowRecord.book_copy).joinedload(BookCopy.book),
        )
        .filter(BorrowRecord.id == borrow_record_id)
        .first()
    )
    if not borrow:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Borrow record not found.")

    if borrow.status not in (BorrowStatus.ISSUED, BorrowStatus.OVERDUE):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"This borrow record is already closed ({borrow.status.value}).",
        )

    now = utcnow()
    borrow.status = BorrowStatus.RETURNED
    borrow.returned_at = now
    borrow.returned_by_id = librarian_user.id

    if borrow.book_copy:
        prev_cond = borrow.book_copy.condition
        if condition:
            borrow.book_copy.condition = condition
            if condition != prev_cond or condition_notes:
                record_condition_change(
                    db,
                    copy=borrow.book_copy,
                    previous_condition=prev_cond,
                    new_condition=condition,
                    recorded_by_id=librarian_user.id,
                    notes=condition_notes or "Recorded during physical book return inspection.",
                )
        if borrow.book_copy.condition == "MAINTENANCE":
            borrow.book_copy.status = CopyStatus.MAINTENANCE
        else:
            borrow.book_copy.status = CopyStatus.AVAILABLE

    pending_prs = (
        db.query(PurchaseRequest)
        .filter(
            PurchaseRequest.borrow_record_id == borrow.id,
            PurchaseRequest.status == PurchaseRequestStatus.PENDING,
        )
        .all()
    )
    for pr in pending_prs:
        pr.status = PurchaseRequestStatus.CANCELLED
        pr.librarian_note = "Automatically cancelled because the book was returned."

    pending_renewals = (
        db.query(RenewalRequest)
        .filter(
            RenewalRequest.borrow_record_id == borrow.id,
            RenewalRequest.status == RenewalStatus.PENDING,
        )
        .all()
    )
    for rr in pending_renewals:
        rr.status = RenewalStatus.CANCELLED
        rr.librarian_note = "Automatically cancelled because the book was returned."

    db.flush()
    if borrow.book_copy and borrow.book_copy.status == CopyStatus.AVAILABLE:
        offer_copy_to_next_waitlisted(db, borrow.book_copy)

    book_title = borrow.book_copy.book.title if (borrow.book_copy and borrow.book_copy.book) else "Book"
    acc = borrow.book_copy.accession_number if borrow.book_copy else ""
    if borrow.student:
        create_notification(
            db,
            user_id=borrow.student.user_id,
            title="Book Returned",
            message=f"Your physical return of '{book_title}' (Copy #{acc}) has been confirmed.",
            notification_type=NotificationType.SUCCESS,
        )

    log_audit(
        db,
        actor_user_id=librarian_user.id,
        action="BOOK_RETURNED",
        entity_type="borrow_record",
        entity_id=borrow.id,
        details={"book_copy_id": borrow.book_copy_id, "accession_number": acc},
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(borrow)
    return borrow


def create_purchase_request(
    db: Session,
    *,
    student: Student,
    borrow_record_id: int,
    student_note: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> PurchaseRequest:
    borrow = (
        db.query(BorrowRecord)
        .options(joinedload(BorrowRecord.book_copy).joinedload(BookCopy.book))
        .filter(
            BorrowRecord.id == borrow_record_id,
            BorrowRecord.student_id == student.id,
        )
        .first()
    )
    if not borrow:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Borrow record not found.")

    if borrow.status not in (BorrowStatus.ISSUED, BorrowStatus.OVERDUE):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only currently borrowed books can be requested for purchase.",
        )

    copy = borrow.book_copy
    book = copy.book if copy else None
    if not copy or not book:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Book copy not found.")

    is_eligible = bool(copy.eligible_for_sale or book.eligible_for_sale)
    if not is_eligible:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This physical book copy is not marked eligible for purchase.",
        )

    price = copy.sale_price if copy.sale_price is not None else book.sale_price
    if price is None or Decimal(price) <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Sale price is not configured for this book copy. Please contact a librarian.",
        )

    existing_pending = (
        db.query(PurchaseRequest)
        .filter(
            PurchaseRequest.borrow_record_id == borrow.id,
            PurchaseRequest.status == PurchaseRequestStatus.PENDING,
        )
        .first()
    )
    if existing_pending:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already have a pending purchase request for this borrowed copy.",
        )

    pr = PurchaseRequest(
        borrow_record_id=borrow.id,
        student_id=student.id,
        book_copy_id=copy.id,
        status=PurchaseRequestStatus.PENDING,
        requested_price=Decimal(price),
        student_note=student_note,
    )
    db.add(pr)
    db.flush()

    create_notification(
        db,
        user_id=student.user_id,
        title="Purchase Request Updated",
        message=(
            f"Your purchase request for '{book.title}' (Copy #{copy.accession_number}) "
            f"at ₹{Decimal(price):.2f} has been submitted for manual librarian verification."
        ),
        notification_type=NotificationType.INFO,
    )
    _notify_librarians(
        db,
        title="New Purchase Request",
        message=(
            f"Student {student.user.full_name} ({student.usn}) requested to purchase "
            f"'{book.title}' (Copy #{copy.accession_number}) for ₹{Decimal(price):.2f}."
        ),
        notification_type=NotificationType.INFO,
    )

    log_audit(
        db,
        actor_user_id=student.user_id,
        action="PURCHASE_REQUEST_CREATED",
        entity_type="purchase_request",
        entity_id=pr.id,
        details={
            "borrow_record_id": borrow.id,
            "book_copy_id": copy.id,
            "accession_number": copy.accession_number,
            "requested_price": str(price),
        },
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(pr)
    return pr


def review_purchase_request(
    db: Session,
    *,
    librarian_user: User,
    request_id: int,
    approve: bool,
    payment_reference: Optional[str] = None,
    librarian_note: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> PurchaseRequest:
    pr = (
        db.query(PurchaseRequest)
        .options(
            joinedload(PurchaseRequest.student).joinedload(Student.user),
            joinedload(PurchaseRequest.book_copy).joinedload(BookCopy.book),
            joinedload(PurchaseRequest.borrow_record),
        )
        .filter(PurchaseRequest.id == request_id)
        .first()
    )
    if not pr:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Purchase request not found.")
    if pr.status != PurchaseRequestStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Purchase request has already been processed ({pr.status.value}).",
        )

    now = utcnow()
    book_title = pr.book_copy.book.title if (pr.book_copy and pr.book_copy.book) else "Book"
    acc = pr.book_copy.accession_number if pr.book_copy else ""

    if not approve:
        pr.status = PurchaseRequestStatus.REJECTED
        pr.reviewed_by_id = librarian_user.id
        pr.reviewed_at = now
        pr.librarian_note = librarian_note or "Purchase request declined by librarian."

        create_notification(
            db,
            user_id=pr.student.user_id,
            title="Purchase Request Updated",
            message=(
                f"Your purchase request for '{book_title}' (Copy #{acc}) was declined. "
                f"Note: {pr.librarian_note}"
            ),
            notification_type=NotificationType.WARNING,
        )
        log_audit(
            db,
            actor_user_id=librarian_user.id,
            action="PURCHASE_REQUEST_REJECTED",
            entity_type="purchase_request",
            entity_id=pr.id,
            details={"note": pr.librarian_note},
            ip_address=ip_address,
        )
        db.commit()
        db.refresh(pr)
        return pr

    if not payment_reference or not payment_reference.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Manual payment reference / receipt number is required to confirm a book sale.",
        )

    if pr.borrow_record.status not in (BorrowStatus.ISSUED, BorrowStatus.OVERDUE):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Associated borrow record is no longer active.",
        )

    # Ensure no conflicting active reservation exists for this copy
    conflicting_res = (
        db.query(Reservation)
        .filter(
            Reservation.book_copy_id == pr.book_copy_id,
            Reservation.status == ReservationStatus.ACTIVE,
        )
        .first()
    )
    if conflicting_res:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot complete sale while a conflicting active reservation exists on this copy.",
        )

    updated = db.execute(
        update(BookCopy)
        .where(BookCopy.id == pr.book_copy_id, BookCopy.status == CopyStatus.ISSUED)
        .values(status=CopyStatus.SOLD, updated_at=now)
    )
    if updated.rowcount != 1:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Physical copy is no longer in ISSUED state and cannot be sold.",
        )

    pr.status = PurchaseRequestStatus.APPROVED
    pr.reviewed_by_id = librarian_user.id
    pr.reviewed_at = now
    pr.librarian_note = librarian_note or "Manual payment confirmed and sale completed."

    pr.borrow_record.status = BorrowStatus.PURCHASED
    pr.borrow_record.returned_at = now
    pr.borrow_record.returned_by_id = librarian_user.id

    pending_renewals = (
        db.query(RenewalRequest)
        .filter(
            RenewalRequest.borrow_record_id == pr.borrow_record_id,
            RenewalRequest.status == RenewalStatus.PENDING,
        )
        .all()
    )
    for rr in pending_renewals:
        rr.status = RenewalStatus.CANCELLED
        rr.librarian_note = "Automatically cancelled because the book was purchased."

    sale = Sale(
        purchase_request_id=pr.id,
        student_id=pr.student_id,
        book_copy_id=pr.book_copy_id,
        processed_by_id=librarian_user.id,
        sale_price=pr.requested_price,
        payment_reference=payment_reference.strip(),
        sold_at=now,
    )
    db.add(sale)
    db.flush()

    create_notification(
        db,
        user_id=pr.student.user_id,
        title="Purchase Confirmed",
        message=(
            f"Payment confirmed (Ref: {sale.payment_reference}). You now permanently own "
            f"'{book_title}' (Copy #{acc}) for ₹{Decimal(sale.sale_price):.2f}."
        ),
        notification_type=NotificationType.SUCCESS,
    )
    log_audit(
        db,
        actor_user_id=librarian_user.id,
        action="BOOK_SALE_COMPLETED",
        entity_type="sale",
        entity_id=sale.id,
        details={
            "purchase_request_id": pr.id,
            "book_copy_id": pr.book_copy_id,
            "accession_number": acc,
            "sale_price": str(sale.sale_price),
            "payment_reference": sale.payment_reference,
        },
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(pr)
    return pr


# --- Serializers ---

def serialize_book(book: Book) -> dict:
    copies = sorted(book.copies, key=lambda c: c.accession_number)
    available = sum(1 for c in copies if c.status == CopyStatus.AVAILABLE)
    reserved = sum(1 for c in copies if c.status == CopyStatus.RESERVED)
    issued = sum(1 for c in copies if c.status == CopyStatus.ISSUED)
    sold = sum(1 for c in copies if c.status == CopyStatus.SOLD)
    maintenance = sum(1 for c in copies if c.status == CopyStatus.MAINTENANCE)
    waitlist_count = sum(
        1
        for w in (book.waiting_list_entries or [])
        if w.status in (WaitingListStatus.WAITING, WaitingListStatus.OFFERED)
    )
    return {
        "id": book.id,
        "title": book.title,
        "author": book.author,
        "isbn": book.isbn,
        "publisher": book.publisher,
        "edition": book.edition,
        "category": book.category,
        "cover_url": book.cover_url,
        "description": book.description,
        "eligible_for_sale": book.eligible_for_sale,
        "sale_price": book.sale_price,
        "total_copies": len(copies),
        "available_copies": available,
        "reserved_copies": reserved,
        "issued_copies": issued,
        "sold_copies": sold,
        "maintenance_copies": maintenance,
        "waiting_list_count": waitlist_count,
        "copies": [
            {
                "id": c.id,
                "book_id": c.book_id,
                "accession_number": c.accession_number,
                "status": c.status,
                "shelf_location": c.shelf_location,
                "building": c.building or "Main Library",
                "floor": c.floor or "1",
                "block": c.block or "A",
                "rack": c.rack or "01",
                "shelf": c.shelf or "01",
                "condition": c.condition,
                "eligible_for_sale": c.eligible_for_sale,
                "sale_price": c.sale_price,
                "created_at": ensure_utc(c.created_at),
            }
            for c in copies
        ],
        "created_at": ensure_utc(book.created_at),
    }


def serialize_reservation(res: Reservation) -> dict:
    now = utcnow()
    expires_at = ensure_utc(res.expires_at)
    remaining = max(0, int((expires_at - now).total_seconds())) if (expires_at and res.status == ReservationStatus.ACTIVE) else 0
    return {
        "id": res.id,
        "reservation_code": res.reservation_code,
        "student_id": res.student_id,
        "student_name": res.student.user.full_name,
        "student_usn": res.student.usn,
        "student_card_id": res.student.digital_card_id,
        "book_copy_id": res.book_copy_id,
        "accession_number": res.book_copy.accession_number,
        "book_id": res.book_copy.book_id,
        "book_title": res.book_copy.book.title,
        "book_author": res.book_copy.book.author,
        "book_isbn": res.book_copy.book.isbn,
        "book_cover_url": res.book_copy.book.cover_url,
        "shelf_location": res.book_copy.shelf_location,
        "status": res.status,
        "reserved_at": ensure_utc(res.reserved_at),
        "expires_at": expires_at,
        "collected_at": ensure_utc(res.collected_at),
        "remaining_seconds": remaining,
    }


def serialize_borrow_record(rec: BorrowRecord) -> dict:
    now = utcnow()
    due_date = ensure_utc(rec.due_date)
    is_active = rec.status in (BorrowStatus.ISSUED, BorrowStatus.OVERDUE)
    delta_secs = int((due_date - now).total_seconds()) if (due_date and is_active) else 0
    remaining_days = math.ceil(delta_secs / 86400) if is_active else 0
    is_overdue = is_active and delta_secs < 0
    is_due_soon = is_active and not is_overdue and delta_secs <= 3 * 86400

    if rec.status == BorrowStatus.RETURNED:
        display_status = "RETURNED"
    elif rec.status == BorrowStatus.PURCHASED:
        display_status = "PURCHASED"
    elif is_overdue:
        display_status = "OVERDUE"
    elif is_due_soon:
        display_status = "DUE SOON"
    else:
        display_status = "ACTIVE"

    copy = rec.book_copy
    book = copy.book
    eligible = bool(copy.eligible_for_sale or book.eligible_for_sale)
    price = copy.sale_price if copy.sale_price is not None else book.sale_price

    latest_pr = None
    if rec.purchase_requests:
        latest_pr = sorted(rec.purchase_requests, key=lambda p: p.created_at, reverse=True)[0]

    latest_rr = None
    if rec.renewal_requests:
        latest_rr = sorted(rec.renewal_requests, key=lambda r: r.created_at, reverse=True)[0]

    return {
        "id": rec.id,
        "student_id": rec.student_id,
        "student_name": rec.student.user.full_name,
        "student_usn": rec.student.usn,
        "student_card_id": rec.student.digital_card_id,
        "book_copy_id": rec.book_copy_id,
        "accession_number": copy.accession_number,
        "book_id": book.id,
        "book_title": book.title,
        "book_author": book.author,
        "book_isbn": book.isbn,
        "book_cover_url": book.cover_url,
        "eligible_for_sale": eligible,
        "sale_price": price,
        "reservation_id": rec.reservation_id,
        "issued_by_name": rec.issued_by.full_name if rec.issued_by else "System",
        "returned_by_name": rec.returned_by.full_name if rec.returned_by else None,
        "issued_at": ensure_utc(rec.issued_at),
        "due_date": due_date,
        "returned_at": ensure_utc(rec.returned_at),
        "status": BorrowStatus.OVERDUE if is_overdue else rec.status,
        "display_status": display_status,
        "remaining_seconds": delta_secs,
        "remaining_days": remaining_days,
        "is_overdue": is_overdue,
        "is_due_soon": is_due_soon,
        "has_pending_purchase_request": any(
            p.status == PurchaseRequestStatus.PENDING for p in (rec.purchase_requests or [])
        ),
        "purchase_request_status": latest_pr.status if latest_pr else None,
        "renewal_count": rec.renewal_count or 0,
        "has_pending_renewal_request": any(
            r.status == RenewalStatus.PENDING for r in (rec.renewal_requests or [])
        ),
        "renewal_request_status": latest_rr.status if latest_rr else None,
    }


def serialize_purchase_request(pr: PurchaseRequest) -> dict:
    return {
        "id": pr.id,
        "borrow_record_id": pr.borrow_record_id,
        "student_id": pr.student_id,
        "student_name": pr.student.user.full_name,
        "student_usn": pr.student.usn,
        "student_card_id": pr.student.digital_card_id,
        "book_copy_id": pr.book_copy_id,
        "accession_number": pr.book_copy.accession_number,
        "book_title": pr.book_copy.book.title,
        "book_author": pr.book_copy.book.author,
        "status": pr.status,
        "requested_price": pr.requested_price,
        "student_note": pr.student_note,
        "reviewed_by_name": pr.reviewed_by.full_name if pr.reviewed_by else None,
        "reviewed_at": ensure_utc(pr.reviewed_at),
        "librarian_note": pr.librarian_note,
        "created_at": ensure_utc(pr.created_at),
    }


def serialize_sale(sale: Sale) -> dict:
    return {
        "id": sale.id,
        "purchase_request_id": sale.purchase_request_id,
        "student_id": sale.student_id,
        "student_name": sale.student.user.full_name,
        "student_card_id": sale.student.digital_card_id,
        "book_copy_id": sale.book_copy_id,
        "accession_number": sale.book_copy.accession_number,
        "book_title": sale.book_copy.book.title,
        "processed_by_name": sale.processed_by.full_name if sale.processed_by else "Librarian",
        "sale_price": sale.sale_price,
        "payment_reference": sale.payment_reference,
        "sold_at": ensure_utc(sale.sold_at),
    }
