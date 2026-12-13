from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.deps import require_roles
from app.models import (
    Book,
    BookCopy,
    BorrowRecord,
    BorrowStatus,
    Notification,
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
from app.services.extended_service import expire_waiting_list_offers
from app.services.library_service import (
    generate_qr_base64,
    process_overdue_and_reminders,
    release_expired_reservations,
    serialize_book,
    serialize_borrow_record,
    serialize_reservation,
)

router = APIRouter(prefix="/api/students", tags=["Students & Digital Card"])


def _recommended_categories_for_department(department: str) -> list[str]:
    dept = (department or "").lower()
    if "electronic" in dept or "ece" in dept:
        return ["Electronics", "Engineering", "Physics", "Programming"]
    if "computer" in dept or "cs" in dept or "information" in dept:
        return ["Computer Science", "Programming", "Mathematics"]
    if "mechanical" in dept or "civil" in dept:
        return ["Engineering", "Physics", "Mathematics"]
    return ["Computer Science", "Science", "General Knowledge"]


def _build_card_dict(student: Student, user: User) -> dict:
    # Secure opaque verification identifier — never encodes passwords or private info
    qr_payload = f"LIBRIX:CARD:{student.qr_verification_token}"
    return {
        "digital_card_id": student.digital_card_id,
        "student_name": user.full_name,
        "student_id": student.usn,
        "usn": student.usn,
        "department": student.department,
        "semester": student.semester,
        "status": "ACTIVE" if user.is_active else "INACTIVE",
        "qr_verification_token": student.qr_verification_token,
        "qr_payload": qr_payload,
        "qr_data_url": generate_qr_base64(qr_payload),
    }


@router.get("/me/qr")
def get_my_digital_card_qr(
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
    db: Session = Depends(get_db),
):
    student = db.query(Student).filter(Student.user_id == current_user.id).first()
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student profile not found.")
    return _build_card_dict(student, current_user)


@router.get("/me/dashboard")
def get_student_dashboard(
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
    db: Session = Depends(get_db),
):
    release_expired_reservations(db)
    expire_waiting_list_offers(db)
    process_overdue_and_reminders(db)

    student = db.query(Student).filter(Student.user_id == current_user.id).first()
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student profile not found.")

    now = utcnow()
    active_borrows = (
        db.query(BorrowRecord)
        .options(
            joinedload(BorrowRecord.student).joinedload(Student.user),
            joinedload(BorrowRecord.book_copy).joinedload(BookCopy.book),
            joinedload(BorrowRecord.issued_by),
            joinedload(BorrowRecord.returned_by),
            joinedload(BorrowRecord.purchase_requests),
            joinedload(BorrowRecord.renewal_requests),
        )
        .filter(
            BorrowRecord.student_id == student.id,
            BorrowRecord.status.in_([BorrowStatus.ISSUED, BorrowStatus.OVERDUE]),
        )
        .order_by(BorrowRecord.due_date.asc())
        .all()
    )

    due_soon = []
    overdue = []
    for b in active_borrows:
        due = ensure_utc(b.due_date)
        if due < now:
            overdue.append(b)
        elif due - now <= timedelta(days=3):
            due_soon.append(b)

    active_reservations = (
        db.query(Reservation)
        .options(
            joinedload(Reservation.student).joinedload(Student.user),
            joinedload(Reservation.book_copy).joinedload(BookCopy.book),
        )
        .filter(
            Reservation.student_id == student.id,
            Reservation.status == ReservationStatus.ACTIVE,
        )
        .order_by(Reservation.expires_at.asc())
        .all()
    )

    recent_books = (
        db.query(Book)
        .options(joinedload(Book.copies), joinedload(Book.waiting_list_entries))
        .order_by(Book.created_at.desc(), Book.id.desc())
        .limit(6)
        .all()
    )

    # Personalised recommendations combining department + reading/borrowing history
    past_borrows = (
        db.query(BorrowRecord)
        .options(joinedload(BorrowRecord.book_copy).joinedload(BookCopy.book))
        .filter(BorrowRecord.student_id == student.id)
        .all()
    )
    borrowed_book_ids = {b.book_copy.book_id for b in past_borrows if b.book_copy}
    history_cats = [b.book_copy.book.category for b in past_borrows if b.book_copy and b.book_copy.book]
    pref_cats = list(dict.fromkeys(history_cats + _recommended_categories_for_department(student.department)))

    candidate_books = (
        db.query(Book)
        .options(joinedload(Book.copies), joinedload(Book.waiting_list_entries))
        .filter(Book.category.in_(pref_cats))
        .order_by(Book.id.asc())
        .all()
    )
    # Prefer books with available copies that the student hasn't already borrowed
    rec_books = [
        b for b in candidate_books
        if b.id not in borrowed_book_ids and any(c.status.value == "AVAILABLE" for c in b.copies)
    ][:6]
    if len(rec_books) < 4:
        rec_books = candidate_books[:6] or recent_books[:4]

    active_waitlist_count = (
        db.query(WaitingListEntry)
        .filter(
            WaitingListEntry.student_id == student.id,
            WaitingListEntry.status.in_([WaitingListStatus.WAITING, WaitingListStatus.OFFERED]),
        )
        .count()
    )

    notifications = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc())
        .limit(6)
        .all()
    )
    unread_count = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id, Notification.is_read.is_(False))
        .count()
    )

    # Recent activity timeline (borrows, returns, reservations, sales)
    activity = []
    for r in (
        db.query(Reservation)
        .options(joinedload(Reservation.book_copy).joinedload(BookCopy.book))
        .filter(Reservation.student_id == student.id)
        .order_by(Reservation.reserved_at.desc())
        .limit(5)
        .all()
    ):
        activity.append(
            {
                "id": f"res-{r.id}",
                "type": "RESERVATION",
                "status": r.status.value,
                "title": r.book_copy.book.title,
                "accession_number": r.book_copy.accession_number,
                "timestamp": ensure_utc(r.reserved_at).isoformat(),
                "summary": f"Reserved copy #{r.book_copy.accession_number} ({r.status.value})",
            }
        )
    for b in (
        db.query(BorrowRecord)
        .options(joinedload(BorrowRecord.book_copy).joinedload(BookCopy.book))
        .filter(BorrowRecord.student_id == student.id)
        .order_by(BorrowRecord.issued_at.desc())
        .limit(5)
        .all()
    ):
        activity.append(
            {
                "id": f"brw-{b.id}",
                "type": "BORROW",
                "status": b.status.value,
                "title": b.book_copy.book.title,
                "accession_number": b.book_copy.accession_number,
                "timestamp": ensure_utc(b.issued_at).isoformat(),
                "summary": f"Issued copy #{b.book_copy.accession_number} ({b.status.value})",
            }
        )
    for s in (
        db.query(Sale)
        .options(joinedload(Sale.book_copy).joinedload(BookCopy.book))
        .filter(Sale.student_id == student.id)
        .order_by(Sale.sold_at.desc())
        .limit(3)
        .all()
    ):
        activity.append(
            {
                "id": f"sale-{s.id}",
                "type": "PURCHASE",
                "status": "SOLD",
                "title": s.book_copy.book.title,
                "accession_number": s.book_copy.accession_number,
                "timestamp": ensure_utc(s.sold_at).isoformat(),
                "summary": f"Purchased copy #{s.book_copy.accession_number} (₹{s.sale_price})",
            }
        )
    activity.sort(key=lambda x: x["timestamp"], reverse=True)

    serialized_borrows = [serialize_borrow_record(b) for b in active_borrows]
    upcoming_deadlines = [b for b in serialized_borrows if b["remaining_days"] <= 7]

    return {
        "digital_card": _build_card_dict(student, current_user),
        "stats": {
            "total_borrowed": len(active_borrows),
            "active_reservations": len(active_reservations),
            "due_soon": len(due_soon),
            "overdue": len(overdue),
            "unread_notifications": unread_count,
            "waiting_list": active_waitlist_count,
        },
        "active_borrows": serialized_borrows,
        "active_reservations": [serialize_reservation(r) for r in active_reservations],
        "upcoming_deadlines": upcoming_deadlines,
        "recently_added_books": [serialize_book(b) for b in recent_books],
        "recommended_books": [serialize_book(b) for b in rec_books],
        "notifications": [
            {
                "id": n.id,
                "title": n.title,
                "message": n.message,
                "type": n.type.value,
                "is_read": n.is_read,
                "created_at": ensure_utc(n.created_at).isoformat(),
            }
            for n in notifications
        ],
        "recent_activity": activity[:8],
    }


@router.get("")
def list_students(
    q: Optional[str] = None,
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    release_expired_reservations(db)
    expire_waiting_list_offers(db)
    process_overdue_and_reminders(db)

    query = db.query(Student).options(joinedload(Student.user)).join(User)
    if q and q.strip():
        clean = q.strip()
        for prefix in ("LIBRIX:CARD:", "LIBRIX-CARD:"):
            if clean.upper().startswith(prefix):
                clean = clean[len(prefix) :].strip()
        term = f"%{clean}%"
        query = query.filter(
            or_(
                Student.digital_card_id.ilike(term),
                Student.qr_verification_token.ilike(term),
                Student.usn.ilike(term),
                User.full_name.ilike(term),
                User.email.ilike(term),
                Student.department.ilike(term),
            )
        )

    students = query.order_by(Student.created_at.desc()).all()
    results = []
    for s in students:
        active_res_count = (
            db.query(Reservation)
            .filter(Reservation.student_id == s.id, Reservation.status == ReservationStatus.ACTIVE)
            .count()
        )
        active_borrow_count = (
            db.query(BorrowRecord)
            .filter(
                BorrowRecord.student_id == s.id,
                BorrowRecord.status.in_([BorrowStatus.ISSUED, BorrowStatus.OVERDUE]),
            )
            .count()
        )
        overdue_count = (
            db.query(BorrowRecord)
            .filter(BorrowRecord.student_id == s.id, BorrowRecord.status == BorrowStatus.OVERDUE)
            .count()
        )
        results.append(
            {
                "id": s.id,
                "user_id": s.user_id,
                "full_name": s.user.full_name,
                "email": s.user.email,
                "phone": s.user.phone,
                "is_active": s.user.is_active,
                "usn": s.usn,
                "department": s.department,
                "semester": s.semester,
                "digital_card_id": s.digital_card_id,
                "active_reservations": active_res_count,
                "active_borrows": active_borrow_count,
                "overdue_borrows": overdue_count,
                "created_at": ensure_utc(s.created_at).isoformat(),
            }
        )
    return results


@router.get("/lookup")
def lookup_student_by_card_or_qr(
    query: str = Query(..., min_length=2, description="Student ID, Digital Card ID, or QR token"),
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    """Look up a student via scanned QR payload (LIBRIX:CARD:...), Digital Card ID, or 10-char Student ID."""
    release_expired_reservations(db)
    expire_waiting_list_offers(db)
    process_overdue_and_reminders(db)

    clean = query.strip()
    for prefix in ("LIBRIX:CARD:", "LIBRIX-CARD:"):
        if clean.upper().startswith(prefix):
            clean = clean[len(prefix) :].strip()

    student = (
        db.query(Student)
        .options(joinedload(Student.user))
        .filter(
            or_(
                Student.qr_verification_token.ilike(clean),
                Student.digital_card_id.ilike(clean),
                Student.usn.ilike(clean),
            )
        )
        .first()
    )
    if not student:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No student found matching Student ID, Digital Card ID, or QR token '{clean}'.",
        )

    reservations = (
        db.query(Reservation)
        .options(
            joinedload(Reservation.student).joinedload(Student.user),
            joinedload(Reservation.book_copy).joinedload(BookCopy.book),
        )
        .filter(
            Reservation.student_id == student.id,
            Reservation.status == ReservationStatus.ACTIVE,
        )
        .order_by(Reservation.expires_at.asc())
        .all()
    )
    borrows = (
        db.query(BorrowRecord)
        .options(
            joinedload(BorrowRecord.student).joinedload(Student.user),
            joinedload(BorrowRecord.book_copy).joinedload(BookCopy.book),
            joinedload(BorrowRecord.issued_by),
            joinedload(BorrowRecord.returned_by),
            joinedload(BorrowRecord.purchase_requests),
            joinedload(BorrowRecord.renewal_requests),
        )
        .filter(
            BorrowRecord.student_id == student.id,
            BorrowRecord.status.in_([BorrowStatus.ISSUED, BorrowStatus.OVERDUE]),
        )
        .order_by(BorrowRecord.due_date.asc())
        .all()
    )

    return {
        "student": {
            "id": student.id,
            "user_id": student.user_id,
            "full_name": student.user.full_name,
            "email": student.user.email,
            "phone": student.user.phone,
            "usn": student.usn,
            "department": student.department,
            "semester": student.semester,
            "digital_card_id": student.digital_card_id,
            "is_active": student.user.is_active,
        },
        "active_reservations": [serialize_reservation(r) for r in reservations],
        "active_borrows": [serialize_borrow_record(b) for b in borrows],
    }
