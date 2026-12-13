from typing import List, Optional

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.deps import get_client_ip, get_current_student, require_roles
from app.models import BookCopy, BorrowRecord, RenewalRequest, RenewalStatus, Student, User, UserRole
from app.schemas import RenewalRequestCreate, RenewalRequestOut, RenewalRequestReview
from app.services.extended_service import (
    create_renewal_request,
    review_renewal_request,
    serialize_renewal_request,
)

router = APIRouter(prefix="/api/renewals", tags=["Book Renewals"])


def _renewal_query(db: Session):
    return db.query(RenewalRequest).options(
        joinedload(RenewalRequest.student).joinedload(Student.user),
        joinedload(RenewalRequest.borrow_record)
        .joinedload(BorrowRecord.book_copy)
        .joinedload(BookCopy.book),
        joinedload(RenewalRequest.reviewed_by),
    )


@router.get("/my", response_model=List[RenewalRequestOut])
def my_renewals(
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    rows = (
        _renewal_query(db)
        .filter(RenewalRequest.student_id == student.id)
        .order_by(RenewalRequest.created_at.desc())
        .all()
    )
    return [serialize_renewal_request(r) for r in rows]


@router.get("", response_model=List[RenewalRequestOut])
def list_renewals(
    status_filter: Optional[RenewalStatus] = Query(None, alias="status"),
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    query = _renewal_query(db)
    if status_filter:
        query = query.filter(RenewalRequest.status == status_filter)
    rows = query.order_by(RenewalRequest.created_at.desc()).all()
    return [serialize_renewal_request(r) for r in rows]


@router.post("", response_model=RenewalRequestOut, status_code=status.HTTP_201_CREATED)
def submit_renewal_request(
    payload: RenewalRequestCreate,
    request: Request,
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    req = create_renewal_request(
        db,
        student=student,
        borrow_record_id=payload.borrow_record_id,
        requested_days=payload.requested_days,
        reason=payload.reason,
        ip_address=get_client_ip(request),
    )
    loaded = _renewal_query(db).filter(RenewalRequest.id == req.id).first()
    return serialize_renewal_request(loaded)


@router.post("/{request_id}/review", response_model=RenewalRequestOut)
def process_renewal_review(
    request_id: int,
    payload: RenewalRequestReview,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    req = review_renewal_request(
        db,
        librarian_user=current_user,
        request_id=request_id,
        approve=payload.approve,
        librarian_note=payload.librarian_note,
        ip_address=get_client_ip(request),
    )
    loaded = _renewal_query(db).filter(RenewalRequest.id == req.id).first()
    return serialize_renewal_request(loaded)
