from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.deps import get_client_ip, get_current_student, require_roles
from app.models import Student, User, UserRole, WaitingListEntry, WaitingListStatus
from app.schemas import ReservationOut, WaitingListCreate, WaitingListOut
from app.services.extended_service import (
    cancel_waiting_list_entry,
    expire_waiting_list_offers,
    join_waiting_list,
    serialize_waitlist_entry,
)
from app.services.library_service import (
    create_reservation_for_student,
    release_expired_reservations,
    serialize_reservation,
)

router = APIRouter(prefix="/api/waitlist", tags=["Smart Waiting List"])


@router.get("/my", response_model=List[WaitingListOut])
def my_waiting_list(
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    release_expired_reservations(db)
    expire_waiting_list_offers(db)

    entries = (
        db.query(WaitingListEntry)
        .options(
            joinedload(WaitingListEntry.book),
            joinedload(WaitingListEntry.student).joinedload(Student.user),
            joinedload(WaitingListEntry.offered_copy),
        )
        .filter(WaitingListEntry.student_id == student.id)
        .order_by(WaitingListEntry.created_at.desc())
        .all()
    )
    return [serialize_waitlist_entry(db, e) for e in entries]


@router.get("", response_model=List[WaitingListOut])
def list_all_waiting_list(
    status_filter: Optional[WaitingListStatus] = Query(None, alias="status"),
    book_id: Optional[int] = None,
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    release_expired_reservations(db)
    expire_waiting_list_offers(db)

    query = db.query(WaitingListEntry).options(
        joinedload(WaitingListEntry.book),
        joinedload(WaitingListEntry.student).joinedload(Student.user),
        joinedload(WaitingListEntry.offered_copy),
    )
    if status_filter:
        query = query.filter(WaitingListEntry.status == status_filter)
    if book_id:
        query = query.filter(WaitingListEntry.book_id == book_id)

    entries = query.order_by(WaitingListEntry.created_at.asc()).all()
    return [serialize_waitlist_entry(db, e) for e in entries]


@router.post("", response_model=WaitingListOut, status_code=status.HTTP_201_CREATED)
def create_waiting_list_entry(
    payload: WaitingListCreate,
    request: Request,
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    entry = join_waiting_list(
        db,
        student=student,
        book_id=payload.book_id,
        ip_address=get_client_ip(request),
    )
    loaded = (
        db.query(WaitingListEntry)
        .options(
            joinedload(WaitingListEntry.book),
            joinedload(WaitingListEntry.student).joinedload(Student.user),
            joinedload(WaitingListEntry.offered_copy),
        )
        .filter(WaitingListEntry.id == entry.id)
        .first()
    )
    return serialize_waitlist_entry(db, loaded)


@router.post("/{entry_id}/claim", response_model=ReservationOut, status_code=status.HTTP_201_CREATED)
def claim_waitlist_offer(
    entry_id: int,
    request: Request,
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    release_expired_reservations(db)
    expire_waiting_list_offers(db)

    entry = (
        db.query(WaitingListEntry)
        .filter(WaitingListEntry.id == entry_id, WaitingListEntry.student_id == student.id)
        .first()
    )
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Waiting-list entry not found.")
    if entry.status != WaitingListStatus.OFFERED or not entry.offered_copy_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No active copy offer is currently assigned to this waiting-list entry.",
        )

    res = create_reservation_for_student(
        db,
        student=student,
        book_copy_id=entry.offered_copy_id,
        ip_address=get_client_ip(request),
    )
    from app.models import BookCopy, Reservation

    loaded_res = (
        db.query(Reservation)
        .options(
            joinedload(Reservation.student).joinedload(Student.user),
            joinedload(Reservation.book_copy).joinedload(BookCopy.book),
        )
        .filter(Reservation.id == res.id)
        .first()
    )
    return serialize_reservation(loaded_res)


@router.post("/{entry_id}/cancel", response_model=WaitingListOut)
def cancel_waitlist(
    entry_id: int,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.STUDENT, UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    student_only_id = None
    if current_user.role == UserRole.STUDENT:
        st = db.query(Student).filter(Student.user_id == current_user.id).first()
        if not st:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student profile not found.")
        student_only_id = st.id

    entry = cancel_waiting_list_entry(
        db,
        entry_id=entry_id,
        actor_user=current_user,
        student_only_id=student_only_id,
        ip_address=get_client_ip(request),
    )
    loaded = (
        db.query(WaitingListEntry)
        .options(
            joinedload(WaitingListEntry.book),
            joinedload(WaitingListEntry.student).joinedload(Student.user),
            joinedload(WaitingListEntry.offered_copy),
        )
        .filter(WaitingListEntry.id == entry.id)
        .first()
    )
    return serialize_waitlist_entry(db, loaded)


@router.post("/expire-sweep")
def trigger_waitlist_expiry_sweep(
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    count = expire_waiting_list_offers(db)
    return {"expired_offers": count}
