from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.deps import get_client_ip, require_roles
from app.models import Book, BookCopy, Reservation, ReservationStatus, Student, User, UserRole
from app.schemas import ReservationCreate, ReservationOut
from app.services.library_service import (
    cancel_student_reservation,
    create_reservation_for_student,
    release_expired_reservations,
    serialize_reservation,
)

router = APIRouter(prefix="/api/reservations", tags=["Reservations"])


def _base_reservation_query(db: Session):
    return db.query(Reservation).options(
        joinedload(Reservation.student).joinedload(Student.user),
        joinedload(Reservation.book_copy).joinedload(BookCopy.book),
    )


@router.post("", response_model=ReservationOut, status_code=status.HTTP_201_CREATED)
def create_reservation(
    payload: ReservationCreate,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
    db: Session = Depends(get_db),
):
    student = db.query(Student).filter(Student.user_id == current_user.id).first()
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student profile not found.")

    res = create_reservation_for_student(
        db,
        student=student,
        book_copy_id=payload.book_copy_id,
        ip_address=get_client_ip(request),
    )
    loaded = _base_reservation_query(db).filter(Reservation.id == res.id).first()
    return serialize_reservation(loaded)


@router.get("/my", response_model=List[ReservationOut])
def my_reservations(
    status_filter: Optional[ReservationStatus] = Query(None, alias="status"),
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
    db: Session = Depends(get_db),
):
    release_expired_reservations(db)
    student = db.query(Student).filter(Student.user_id == current_user.id).first()
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student profile not found.")

    query = _base_reservation_query(db).filter(Reservation.student_id == student.id)
    if status_filter:
        query = query.filter(Reservation.status == status_filter)
    rows = query.order_by(Reservation.created_at.desc()).all()
    return [serialize_reservation(r) for r in rows]


@router.post("/{reservation_id}/cancel", response_model=ReservationOut)
def cancel_reservation(
    reservation_id: int,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
    db: Session = Depends(get_db),
):
    student = db.query(Student).filter(Student.user_id == current_user.id).first()
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student profile not found.")

    res = cancel_student_reservation(
        db,
        student=student,
        reservation_id=reservation_id,
        ip_address=get_client_ip(request),
    )
    loaded = _base_reservation_query(db).filter(Reservation.id == res.id).first()
    return serialize_reservation(loaded)


@router.get("", response_model=List[ReservationOut])
def list_all_reservations(
    status_filter: Optional[ReservationStatus] = Query(None, alias="status"),
    q: Optional[str] = None,
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    release_expired_reservations(db)
    query = _base_reservation_query(db)
    if status_filter:
        query = query.filter(Reservation.status == status_filter)
    if q and q.strip():
        term = f"%{q.strip().lstrip('#')}%"
        query = (
            query.join(Student, Reservation.student_id == Student.id)
            .join(User, Student.user_id == User.id)
            .join(BookCopy, Reservation.book_copy_id == BookCopy.id)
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
    rows = query.order_by(Reservation.created_at.desc()).all()
    return [serialize_reservation(r) for r in rows]


@router.post("/expire-sweep")
def trigger_expiry_sweep(
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    released = release_expired_reservations(db)
    return {"released_count": released}
