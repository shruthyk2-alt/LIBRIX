from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.deps import get_client_ip, get_current_user, require_roles
from app.models import (
    Book,
    BookCopy,
    BorrowRecord,
    BorrowStatus,
    Reservation,
    Sale,
    Student,
    User,
    UserRole,
    ensure_utc,
)
from app.schemas import BorrowRecordOut, ConfirmPickupRequest, DirectIssueRequest, ReturnBookRequest
from app.services.library_service import (
    confirm_reservation_pickup,
    issue_book_directly,
    process_book_return,
    process_overdue_and_reminders,
    release_expired_reservations,
    serialize_borrow_record,
)

router = APIRouter(prefix="/api/borrows", tags=["Borrowing & Returns"])


def _base_borrow_query(db: Session):
    return db.query(BorrowRecord).options(
        joinedload(BorrowRecord.student).joinedload(Student.user),
        joinedload(BorrowRecord.book_copy).joinedload(BookCopy.book),
        joinedload(BorrowRecord.issued_by),
        joinedload(BorrowRecord.returned_by),
        joinedload(BorrowRecord.purchase_requests),
        joinedload(BorrowRecord.renewal_requests),
    )


@router.post("/confirm-pickup", response_model=BorrowRecordOut, status_code=status.HTTP_201_CREATED)
def confirm_pickup(
    payload: ConfirmPickupRequest,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    borrow = confirm_reservation_pickup(
        db,
        librarian_user=current_user,
        reservation_id=payload.reservation_id,
        expected_accession=payload.accession_number,
        ip_address=get_client_ip(request),
    )
    loaded = _base_borrow_query(db).filter(BorrowRecord.id == borrow.id).first()
    return serialize_borrow_record(loaded)


@router.post("/direct-issue", response_model=BorrowRecordOut, status_code=status.HTTP_201_CREATED)
def direct_issue(
    payload: DirectIssueRequest,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    borrow = issue_book_directly(
        db,
        librarian_user=current_user,
        student_id=payload.student_id,
        book_copy_id=payload.book_copy_id,
        ip_address=get_client_ip(request),
    )
    loaded = _base_borrow_query(db).filter(BorrowRecord.id == borrow.id).first()
    return serialize_borrow_record(loaded)


@router.post("/{borrow_id}/return", response_model=BorrowRecordOut)
def return_book(
    borrow_id: int,
    request: Request,
    payload: Optional[ReturnBookRequest] = None,
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    borrow = process_book_return(
        db,
        librarian_user=current_user,
        borrow_record_id=borrow_id,
        condition=payload.condition if payload else None,
        condition_notes=payload.condition_notes if payload else None,
        ip_address=get_client_ip(request),
    )
    loaded = _base_borrow_query(db).filter(BorrowRecord.id == borrow.id).first()
    return serialize_borrow_record(loaded)


@router.get("/my", response_model=List[BorrowRecordOut])
def my_borrows(
    active_only: bool = False,
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
    db: Session = Depends(get_db),
):
    process_overdue_and_reminders(db)
    student = db.query(Student).filter(Student.user_id == current_user.id).first()
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student profile not found.")

    query = _base_borrow_query(db).filter(BorrowRecord.student_id == student.id)
    if active_only:
        query = query.filter(BorrowRecord.status.in_([BorrowStatus.ISSUED, BorrowStatus.OVERDUE]))
    rows = query.order_by(BorrowRecord.issued_at.desc()).all()
    return [serialize_borrow_record(r) for r in rows]


@router.get("", response_model=List[BorrowRecordOut])
def list_borrows(
    status_filter: Optional[BorrowStatus] = Query(None, alias="status"),
    active_only: bool = False,
    overdue_only: bool = False,
    q: Optional[str] = None,
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    process_overdue_and_reminders(db)
    query = _base_borrow_query(db)
    if status_filter:
        query = query.filter(BorrowRecord.status == status_filter)
    if active_only:
        query = query.filter(BorrowRecord.status.in_([BorrowStatus.ISSUED, BorrowStatus.OVERDUE]))
    if overdue_only:
        query = query.filter(BorrowRecord.status == BorrowStatus.OVERDUE)
    if q and q.strip():
        term = f"%{q.strip().lstrip('#')}%"
        query = (
            query.join(Student, BorrowRecord.student_id == Student.id)
            .join(User, Student.user_id == User.id)
            .join(BookCopy, BorrowRecord.book_copy_id == BookCopy.id)
            .join(Book, BookCopy.book_id == Book.id)
            .filter(
                or_(
                    Student.digital_card_id.ilike(term),
                    Student.usn.ilike(term),
                    User.full_name.ilike(term),
                    BookCopy.accession_number.ilike(term),
                    Book.title.ilike(term),
                )
            )
        )
    rows = query.order_by(BorrowRecord.issued_at.desc()).all()
    return [serialize_borrow_record(r) for r in rows]


@router.get("/transactions")
def transaction_history(
    q: Optional[str] = None,
    event_type: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Unified transaction timeline (Reservations, Issues, Returns, Purchases) scoped by user role."""
    release_expired_reservations(db)
    process_overdue_and_reminders(db)

    student_filter_id = None
    if current_user.role == UserRole.STUDENT:
        st = db.query(Student).filter(Student.user_id == current_user.id).first()
        if not st:
            return []
        student_filter_id = st.id

    events = []

    # Borrow / Return events
    bq = _base_borrow_query(db)
    if student_filter_id:
        bq = bq.filter(BorrowRecord.student_id == student_filter_id)
    for b in bq.all():
        events.append(
            {
                "id": f"issue-{b.id}",
                "type": "ISSUED",
                "timestamp": ensure_utc(b.issued_at).isoformat(),
                "book_title": b.book_copy.book.title,
                "accession_number": b.book_copy.accession_number,
                "student_name": b.student.user.full_name,
                "student_card_id": b.student.digital_card_id,
                "actor": b.issued_by.full_name if b.issued_by else "Librarian",
                "details": f"Due {ensure_utc(b.due_date).strftime('%Y-%m-%d')}",
                "status": b.status.value,
            }
        )
        if b.returned_at and b.status == BorrowStatus.RETURNED:
            events.append(
                {
                    "id": f"return-{b.id}",
                    "type": "RETURNED",
                    "timestamp": ensure_utc(b.returned_at).isoformat(),
                    "book_title": b.book_copy.book.title,
                    "accession_number": b.book_copy.accession_number,
                    "student_name": b.student.user.full_name,
                    "student_card_id": b.student.digital_card_id,
                    "actor": b.returned_by.full_name if b.returned_by else "Librarian",
                    "details": "Physical copy returned to inventory",
                    "status": "RETURNED",
                }
            )

    # Reservations
    rq = db.query(Reservation).options(
        joinedload(Reservation.student).joinedload(Student.user),
        joinedload(Reservation.book_copy).joinedload(BookCopy.book),
    )
    if student_filter_id:
        rq = rq.filter(Reservation.student_id == student_filter_id)
    for r in rq.all():
        events.append(
            {
                "id": f"res-{r.id}",
                "type": "RESERVATION",
                "timestamp": ensure_utc(r.reserved_at).isoformat(),
                "book_title": r.book_copy.book.title,
                "accession_number": r.book_copy.accession_number,
                "student_name": r.student.user.full_name,
                "student_card_id": r.student.digital_card_id,
                "actor": r.student.user.full_name,
                "details": f"24-hour reservation ({r.status.value})",
                "status": r.status.value,
            }
        )

    # Sales
    sq = db.query(Sale).options(
        joinedload(Sale.student).joinedload(Student.user),
        joinedload(Sale.book_copy).joinedload(BookCopy.book),
        joinedload(Sale.processed_by),
    )
    if student_filter_id:
        sq = sq.filter(Sale.student_id == student_filter_id)
    for s in sq.all():
        events.append(
            {
                "id": f"sale-{s.id}",
                "type": "SALE",
                "timestamp": ensure_utc(s.sold_at).isoformat(),
                "book_title": s.book_copy.book.title,
                "accession_number": s.book_copy.accession_number,
                "student_name": s.student.user.full_name,
                "student_card_id": s.student.digital_card_id,
                "actor": s.processed_by.full_name if s.processed_by else "Librarian",
                "details": f"Purchased for ₹{s.sale_price} (Ref: {s.payment_reference})",
                "status": "SOLD",
            }
        )

    if event_type and event_type.upper() != "ALL":
        events = [e for e in events if e["type"] == event_type.upper()]

    if q and q.strip():
        needle = q.strip().lower().lstrip("#")
        events = [
            e
            for e in events
            if needle in e["book_title"].lower()
            or needle in e["accession_number"].lower()
            or needle in e["student_name"].lower()
            or needle in e["student_card_id"].lower()
            or needle in e["details"].lower()
        ]

    events.sort(key=lambda x: x["timestamp"], reverse=True)
    return events
