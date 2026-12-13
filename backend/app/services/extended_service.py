from datetime import timedelta
from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.models import (
    Book,
    BookCopy,
    BookSuggestion,
    BorrowRecord,
    BorrowStatus,
    ConditionHistory,
    CopyStatus,
    NotificationType,
    RenewalRequest,
    RenewalStatus,
    Reservation,
    ReservationStatus,
    Student,
    SuggestionStatus,
    User,
    UserRole,
    WaitingListEntry,
    WaitingListStatus,
    ensure_utc,
    utcnow,
)
from app.services.audit import create_notification, log_audit
from app.services.settings_service import get_int_setting


def format_shelf_location(building: str, floor: str, block: str, rack: str, shelf: str) -> str:
    return f"{building.strip()} · Floor {floor.strip()} · Block {block.strip()} · Rack {rack.strip()} · Shelf {shelf.strip()}"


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


def record_condition_change(
    db: Session,
    *,
    copy: BookCopy,
    previous_condition: Optional[str],
    new_condition: str,
    recorded_by_id: Optional[int],
    notes: Optional[str] = None,
) -> ConditionHistory:
    entry = ConditionHistory(
        book_copy_id=copy.id,
        previous_condition=previous_condition,
        new_condition=new_condition,
        notes=notes,
        recorded_by_id=recorded_by_id,
    )
    db.add(entry)
    return entry


# --- Smart Waiting List ---

def offer_copy_to_next_waitlisted(db: Session, copy: BookCopy) -> Optional[WaitingListEntry]:
    """Offer an AVAILABLE copy to the next WAITING student for that book, preventing simultaneous offers."""
    if not copy or copy.status != CopyStatus.AVAILABLE:
        return None

    # Prevent simultaneous offers for the same copy
    existing_offer = (
        db.query(WaitingListEntry)
        .filter(
            WaitingListEntry.offered_copy_id == copy.id,
            WaitingListEntry.status == WaitingListStatus.OFFERED,
        )
        .first()
    )
    if existing_offer:
        return existing_offer

    next_entry = (
        db.query(WaitingListEntry)
        .options(
            joinedload(WaitingListEntry.student).joinedload(Student.user),
            joinedload(WaitingListEntry.book),
        )
        .filter(
            WaitingListEntry.book_id == copy.book_id,
            WaitingListEntry.status == WaitingListStatus.WAITING,
        )
        .order_by(WaitingListEntry.created_at.asc(), WaitingListEntry.id.asc())
        .first()
    )
    if not next_entry:
        return None

    now = utcnow()
    offer_hours = get_int_setting(db, "waitlist_offer_hours", 12)
    next_entry.status = WaitingListStatus.OFFERED
    next_entry.offered_copy_id = copy.id
    next_entry.offered_at = now
    next_entry.offer_expires_at = now + timedelta(hours=offer_hours)

    book_title = next_entry.book.title if next_entry.book else "Book"
    if next_entry.student:
        create_notification(
            db,
            user_id=next_entry.student.user_id,
            title="Waiting-List Offer Available",
            message=(
                f"Good news! Copy #{copy.accession_number} of '{book_title}' is now available for you. "
                f"Claim your reservation from Waiting List within {offer_hours} hours before it passes to the next student."
            ),
            notification_type=NotificationType.SUCCESS,
        )
    log_audit(
        db,
        action="WAITLIST_OFFER_SENT",
        entity_type="waiting_list_entry",
        entity_id=next_entry.id,
        details={
            "book_id": copy.book_id,
            "copy_id": copy.id,
            "accession_number": copy.accession_number,
            "student_id": next_entry.student_id,
            "offer_expires_at": next_entry.offer_expires_at.isoformat(),
        },
    )
    return next_entry


def expire_waiting_list_offers(db: Session) -> int:
    """Expire stale waiting-list offers and cascade the freed copy to the next WAITING student."""
    now = utcnow()
    offered_entries = (
        db.query(WaitingListEntry)
        .options(
            joinedload(WaitingListEntry.student).joinedload(Student.user),
            joinedload(WaitingListEntry.book),
            joinedload(WaitingListEntry.offered_copy),
        )
        .filter(WaitingListEntry.status == WaitingListStatus.OFFERED)
        .all()
    )

    expired_count = 0
    for entry in offered_entries:
        exp = ensure_utc(entry.offer_expires_at)
        if exp and exp <= now:
            freed_copy = entry.offered_copy
            entry.status = WaitingListStatus.EXPIRED
            entry.offered_copy_id = None
            book_title = entry.book.title if entry.book else "Book"
            if entry.student:
                create_notification(
                    db,
                    user_id=entry.student.user_id,
                    title="Waiting-List Offer Expired",
                    message=(
                        f"Your reservation window for '{book_title}' has expired and the offer has moved to the next student in line."
                    ),
                    notification_type=NotificationType.WARNING,
                )
            log_audit(
                db,
                action="WAITLIST_OFFER_EXPIRED",
                entity_type="waiting_list_entry",
                entity_id=entry.id,
                details={"book_id": entry.book_id, "student_id": entry.student_id},
            )
            expired_count += 1
            db.flush()
            if freed_copy and freed_copy.status == CopyStatus.AVAILABLE:
                offer_copy_to_next_waitlisted(db, freed_copy)

    if expired_count:
        db.commit()
    return expired_count


def join_waiting_list(
    db: Session,
    *,
    student: Student,
    book_id: int,
    ip_address: Optional[str] = None,
) -> WaitingListEntry:
    expire_waiting_list_offers(db)

    book = db.query(Book).options(joinedload(Book.copies)).filter(Book.id == book_id).first()
    if not book:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Book not found.")

    # Check if there is an unreserved, un-offered AVAILABLE copy
    offered_copy_ids = {
        r[0]
        for r in db.query(WaitingListEntry.offered_copy_id)
        .filter(
            WaitingListEntry.book_id == book_id,
            WaitingListEntry.status == WaitingListStatus.OFFERED,
            WaitingListEntry.offered_copy_id.isnot(None),
        )
        .all()
    }
    truly_available = [
        c for c in book.copies if c.status == CopyStatus.AVAILABLE and c.id not in offered_copy_ids
    ]
    if truly_available:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Copies of this book are currently available. Please reserve an available copy directly.",
        )

    existing = (
        db.query(WaitingListEntry)
        .filter(
            WaitingListEntry.book_id == book_id,
            WaitingListEntry.student_id == student.id,
            WaitingListEntry.status.in_([WaitingListStatus.WAITING, WaitingListStatus.OFFERED]),
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You are already on the waiting list for this book.",
        )

    active_borrow = (
        db.query(BorrowRecord)
        .join(BookCopy, BorrowRecord.book_copy_id == BookCopy.id)
        .filter(
            BorrowRecord.student_id == student.id,
            BookCopy.book_id == book_id,
            BorrowRecord.status.in_([BorrowStatus.ISSUED, BorrowStatus.OVERDUE]),
        )
        .first()
    )
    if active_borrow:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You currently have a copy of this book borrowed.",
        )

    active_res = (
        db.query(Reservation)
        .join(BookCopy, Reservation.book_copy_id == BookCopy.id)
        .filter(
            Reservation.student_id == student.id,
            BookCopy.book_id == book_id,
            Reservation.status == ReservationStatus.ACTIVE,
        )
        .first()
    )
    if active_res:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You already have an active reservation for this book.",
        )

    entry = WaitingListEntry(
        book_id=book_id,
        student_id=student.id,
        status=WaitingListStatus.WAITING,
    )
    db.add(entry)
    db.flush()

    pos = _compute_queue_position(db, entry)
    create_notification(
        db,
        user_id=student.user_id,
        title="Joined Waiting List",
        message=f"You are #{pos} on the waiting list for '{book.title}'. We will notify you as soon as a copy becomes available.",
        notification_type=NotificationType.INFO,
    )
    log_audit(
        db,
        actor_user_id=student.user_id,
        action="WAITLIST_JOINED",
        entity_type="waiting_list_entry",
        entity_id=entry.id,
        details={"book_id": book_id, "position": pos},
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(entry)
    return entry


def cancel_waiting_list_entry(
    db: Session,
    *,
    entry_id: int,
    actor_user: User,
    student_only_id: Optional[int] = None,
    ip_address: Optional[str] = None,
) -> WaitingListEntry:
    expire_waiting_list_offers(db)

    query = (
        db.query(WaitingListEntry)
        .options(
            joinedload(WaitingListEntry.book),
            joinedload(WaitingListEntry.student).joinedload(Student.user),
            joinedload(WaitingListEntry.offered_copy),
        )
        .filter(WaitingListEntry.id == entry_id)
    )
    if student_only_id is not None:
        query = query.filter(WaitingListEntry.student_id == student_only_id)
    entry = query.first()
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Waiting-list entry not found.")

    if entry.status not in (WaitingListStatus.WAITING, WaitingListStatus.OFFERED):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot cancel entry with status {entry.status.value}.",
        )

    freed_copy = entry.offered_copy if entry.status == WaitingListStatus.OFFERED else None
    entry.status = WaitingListStatus.CANCELLED
    entry.offered_copy_id = None
    db.flush()

    if freed_copy and freed_copy.status == CopyStatus.AVAILABLE:
        offer_copy_to_next_waitlisted(db, freed_copy)

    log_audit(
        db,
        actor_user_id=actor_user.id,
        action="WAITLIST_CANCELLED",
        entity_type="waiting_list_entry",
        entity_id=entry.id,
        details={"book_id": entry.book_id, "student_id": entry.student_id},
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(entry)
    return entry


def _compute_queue_position(db: Session, entry: WaitingListEntry) -> Optional[int]:
    if entry.status == WaitingListStatus.OFFERED:
        return 1
    if entry.status != WaitingListStatus.WAITING:
        return None
    ahead = (
        db.query(WaitingListEntry)
        .filter(
            WaitingListEntry.book_id == entry.book_id,
            WaitingListEntry.status.in_([WaitingListStatus.OFFERED, WaitingListStatus.WAITING]),
            (
                (WaitingListEntry.created_at < entry.created_at)
                | (
                    (WaitingListEntry.created_at == entry.created_at)
                    & (WaitingListEntry.id < entry.id)
                )
            ),
        )
        .count()
    )
    return ahead + 1


def serialize_waitlist_entry(db: Session, entry: WaitingListEntry) -> dict:
    now = utcnow()
    exp = ensure_utc(entry.offer_expires_at)
    rem = max(0, int((exp - now).total_seconds())) if (exp and entry.status == WaitingListStatus.OFFERED) else 0
    return {
        "id": entry.id,
        "book_id": entry.book_id,
        "book_title": entry.book.title,
        "book_author": entry.book.author,
        "book_isbn": entry.book.isbn,
        "book_category": entry.book.category,
        "book_cover_url": entry.book.cover_url,
        "student_id": entry.student_id,
        "student_name": entry.student.user.full_name,
        "student_usn": entry.student.usn,
        "student_card_id": entry.student.digital_card_id,
        "status": entry.status,
        "queue_position": _compute_queue_position(db, entry),
        "offered_copy_id": entry.offered_copy_id,
        "offered_accession_number": entry.offered_copy.accession_number if entry.offered_copy else None,
        "offered_at": ensure_utc(entry.offered_at),
        "offer_expires_at": exp,
        "offer_remaining_seconds": rem,
        "created_at": ensure_utc(entry.created_at),
    }


# --- Book Renewal Workflow ---

def create_renewal_request(
    db: Session,
    *,
    student: Student,
    borrow_record_id: int,
    requested_days: Optional[int] = None,
    reason: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> RenewalRequest:
    borrow = (
        db.query(BorrowRecord)
        .options(joinedload(BorrowRecord.book_copy).joinedload(BookCopy.book))
        .filter(BorrowRecord.id == borrow_record_id, BorrowRecord.student_id == student.id)
        .first()
    )
    if not borrow:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Borrow record not found.")

    if borrow.status not in (BorrowStatus.ISSUED, BorrowStatus.OVERDUE):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only active borrowed books can be renewed (returned or purchased books cannot be renewed).",
        )

    max_renewals = get_int_setting(db, "max_renewals_per_borrow", 2)
    if (borrow.renewal_count or 0) >= max_renewals:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Maximum renewal limit ({max_renewals}) has already been reached for this borrowing record.",
        )

    existing_pending = (
        db.query(RenewalRequest)
        .filter(
            RenewalRequest.borrow_record_id == borrow.id,
            RenewalRequest.status == RenewalStatus.PENDING,
        )
        .first()
    )
    if existing_pending:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already have a pending renewal request for this book.",
        )

    # Respect waiting-list priority!
    book_id = borrow.book_copy.book_id
    waitlist_count = (
        db.query(WaitingListEntry)
        .filter(
            WaitingListEntry.book_id == book_id,
            WaitingListEntry.status.in_([WaitingListStatus.WAITING, WaitingListStatus.OFFERED]),
        )
        .count()
    )
    if waitlist_count > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Renewal is unavailable because another student is currently on the waiting list for this title.",
        )

    default_days = get_int_setting(db, "renewal_extension_days", 7)
    ext_days = requested_days or default_days

    req = RenewalRequest(
        borrow_record_id=borrow.id,
        student_id=student.id,
        requested_days=ext_days,
        reason=reason.strip() if reason else None,
        status=RenewalStatus.PENDING,
        previous_due_date=ensure_utc(borrow.due_date),
    )
    db.add(req)
    db.flush()

    title = borrow.book_copy.book.title
    acc = borrow.book_copy.accession_number
    create_notification(
        db,
        user_id=student.user_id,
        title="Renewal Request Submitted",
        message=f"Your {ext_days}-day renewal request for '{title}' (Copy #{acc}) has been sent to the librarian.",
        notification_type=NotificationType.INFO,
    )
    _notify_librarians(
        db,
        title="New Book Renewal Request",
        message=f"{student.user.full_name} ({student.usn}) requested a {ext_days}-day renewal for '{title}' (Copy #{acc}).",
        notification_type=NotificationType.INFO,
    )
    log_audit(
        db,
        actor_user_id=student.user_id,
        action="RENEWAL_REQUEST_CREATED",
        entity_type="renewal_request",
        entity_id=req.id,
        details={"borrow_record_id": borrow.id, "requested_days": ext_days},
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(req)
    return req


def review_renewal_request(
    db: Session,
    *,
    librarian_user: User,
    request_id: int,
    approve: bool,
    librarian_note: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> RenewalRequest:
    req = (
        db.query(RenewalRequest)
        .options(
            joinedload(RenewalRequest.student).joinedload(Student.user),
            joinedload(RenewalRequest.borrow_record)
            .joinedload(BorrowRecord.book_copy)
            .joinedload(BookCopy.book),
        )
        .filter(RenewalRequest.id == request_id)
        .first()
    )
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Renewal request not found.")
    if req.status != RenewalStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Renewal request already processed ({req.status.value}).",
        )

    now = utcnow()
    borrow = req.borrow_record
    title = borrow.book_copy.book.title
    acc = borrow.book_copy.accession_number

    if not approve:
        req.status = RenewalStatus.REJECTED
        req.reviewed_by_id = librarian_user.id
        req.reviewed_at = now
        req.librarian_note = librarian_note or "Renewal request declined by librarian."
        create_notification(
            db,
            user_id=req.student.user_id,
            title="Renewal Request Declined",
            message=f"Your renewal request for '{title}' (Copy #{acc}) was declined. Note: {req.librarian_note}",
            notification_type=NotificationType.WARNING,
        )
        log_audit(
            db,
            actor_user_id=librarian_user.id,
            action="RENEWAL_REQUEST_REJECTED",
            entity_type="renewal_request",
            entity_id=req.id,
            details={"note": req.librarian_note},
            ip_address=ip_address,
        )
        db.commit()
        db.refresh(req)
        return req

    if borrow.status not in (BorrowStatus.ISSUED, BorrowStatus.OVERDUE):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot approve renewal because the borrow record is already closed.",
        )

    max_renewals = get_int_setting(db, "max_renewals_per_borrow", 2)
    if (borrow.renewal_count or 0) >= max_renewals:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Maximum renewal limit ({max_renewals}) reached for this borrow.",
        )

    waitlist_count = (
        db.query(WaitingListEntry)
        .filter(
            WaitingListEntry.book_id == borrow.book_copy.book_id,
            WaitingListEntry.status.in_([WaitingListStatus.WAITING, WaitingListStatus.OFFERED]),
        )
        .count()
    )
    if waitlist_count > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot approve renewal while students are waiting on the waiting list for this book.",
        )

    base_due = ensure_utc(borrow.due_date)
    # If already overdue, extend from max(now, current due_date) so student gets full extension
    anchor = max(base_due, now) if base_due else now
    new_due = anchor + timedelta(days=req.requested_days)

    borrow.due_date = new_due
    borrow.renewal_count = (borrow.renewal_count or 0) + 1
    borrow.status = BorrowStatus.ISSUED
    borrow.reminder_3d_sent = False
    borrow.reminder_due_sent = False
    borrow.reminder_overdue_sent = False

    req.status = RenewalStatus.APPROVED
    req.new_due_date = new_due
    req.reviewed_by_id = librarian_user.id
    req.reviewed_at = now
    req.librarian_note = librarian_note or f"Extended by {req.requested_days} days."

    create_notification(
        db,
        user_id=req.student.user_id,
        title="Renewal Approved",
        message=(
            f"Your renewal for '{title}' (Copy #{acc}) has been approved! "
            f"New return deadline: {new_due.strftime('%Y-%m-%d')}."
        ),
        notification_type=NotificationType.SUCCESS,
    )
    log_audit(
        db,
        actor_user_id=librarian_user.id,
        action="RENEWAL_REQUEST_APPROVED",
        entity_type="renewal_request",
        entity_id=req.id,
        details={
            "borrow_record_id": borrow.id,
            "new_due_date": new_due.isoformat(),
            "renewal_count": borrow.renewal_count,
        },
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(req)
    return req


def serialize_renewal_request(req: RenewalRequest) -> dict:
    copy = req.borrow_record.book_copy
    book = copy.book
    return {
        "id": req.id,
        "borrow_record_id": req.borrow_record_id,
        "student_id": req.student_id,
        "student_name": req.student.user.full_name,
        "student_usn": req.student.usn,
        "student_card_id": req.student.digital_card_id,
        "book_id": book.id,
        "book_title": book.title,
        "book_author": book.author,
        "accession_number": copy.accession_number,
        "requested_days": req.requested_days,
        "reason": req.reason,
        "status": req.status,
        "previous_due_date": ensure_utc(req.previous_due_date),
        "new_due_date": ensure_utc(req.new_due_date),
        "reviewed_by_name": req.reviewed_by.full_name if req.reviewed_by else None,
        "reviewed_at": ensure_utc(req.reviewed_at),
        "librarian_note": req.librarian_note,
        "created_at": ensure_utc(req.created_at),
    }


# --- Book Suggestions ---

def create_book_suggestion(
    db: Session,
    *,
    student: Student,
    title: str,
    author: str,
    isbn: Optional[str],
    reason: str,
    ip_address: Optional[str] = None,
) -> BookSuggestion:
    suggestion = BookSuggestion(
        student_id=student.id,
        title=title.strip(),
        author=author.strip(),
        isbn=isbn.strip() if isbn and isbn.strip() else None,
        reason=reason.strip(),
        status=SuggestionStatus.PENDING,
    )
    db.add(suggestion)
    db.flush()

    _notify_librarians(
        db,
        title="New Book Suggestion",
        message=f"{student.user.full_name} ({student.usn}) suggested adding '{suggestion.title}' by {suggestion.author}.",
        notification_type=NotificationType.INFO,
    )
    log_audit(
        db,
        actor_user_id=student.user_id,
        action="BOOK_SUGGESTION_CREATED",
        entity_type="book_suggestion",
        entity_id=suggestion.id,
        details={"title": suggestion.title, "author": suggestion.author},
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(suggestion)
    return suggestion


def review_book_suggestion(
    db: Session,
    *,
    librarian_user: User,
    suggestion_id: int,
    new_status: SuggestionStatus,
    librarian_note: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> BookSuggestion:
    suggestion = (
        db.query(BookSuggestion)
        .options(joinedload(BookSuggestion.student).joinedload(Student.user))
        .filter(BookSuggestion.id == suggestion_id)
        .first()
    )
    if not suggestion:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Book suggestion not found.")

    suggestion.status = new_status
    suggestion.reviewed_by_id = librarian_user.id
    suggestion.reviewed_at = utcnow()
    suggestion.librarian_note = librarian_note.strip() if librarian_note and librarian_note.strip() else None

    label = new_status.value.replace("_", " ").title()
    ntype = NotificationType.SUCCESS if new_status in (SuggestionStatus.APPROVED, SuggestionStatus.ADDED_TO_INVENTORY) else NotificationType.INFO
    if new_status == SuggestionStatus.REJECTED:
        ntype = NotificationType.WARNING

    create_notification(
        db,
        user_id=suggestion.student.user_id,
        title="Book Suggestion Updated",
        message=(
            f"Your suggestion for '{suggestion.title}' is now {label}."
            + (f" Note: {suggestion.librarian_note}" if suggestion.librarian_note else "")
        ),
        notification_type=ntype,
    )
    log_audit(
        db,
        actor_user_id=librarian_user.id,
        action="BOOK_SUGGESTION_REVIEWED",
        entity_type="book_suggestion",
        entity_id=suggestion.id,
        details={"status": new_status.value, "note": suggestion.librarian_note},
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(suggestion)
    return suggestion


def serialize_suggestion(s: BookSuggestion) -> dict:
    return {
        "id": s.id,
        "student_id": s.student_id,
        "student_name": s.student.user.full_name,
        "student_usn": s.student.usn,
        "student_card_id": s.student.digital_card_id,
        "title": s.title,
        "author": s.author,
        "isbn": s.isbn,
        "reason": s.reason,
        "status": s.status,
        "reviewed_by_name": s.reviewed_by.full_name if s.reviewed_by else None,
        "reviewed_at": ensure_utc(s.reviewed_at),
        "librarian_note": s.librarian_note,
        "created_at": ensure_utc(s.created_at),
    }
