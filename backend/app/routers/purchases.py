from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.deps import get_client_ip, get_current_user, require_roles
from app.models import (
    BookCopy,
    PurchaseRequest,
    PurchaseRequestStatus,
    Sale,
    Student,
    User,
    UserRole,
)
from app.schemas import (
    PurchaseRequestCreate,
    PurchaseRequestOut,
    PurchaseRequestReview,
    SaleOut,
)
from app.services.library_service import (
    create_purchase_request,
    review_purchase_request,
    serialize_purchase_request,
    serialize_sale,
)

router = APIRouter(prefix="/api/purchases", tags=["Book Purchases & Sales"])


def _base_pr_query(db: Session):
    return db.query(PurchaseRequest).options(
        joinedload(PurchaseRequest.student).joinedload(Student.user),
        joinedload(PurchaseRequest.book_copy).joinedload(BookCopy.book),
        joinedload(PurchaseRequest.reviewed_by),
    )


@router.post("/request", response_model=PurchaseRequestOut, status_code=status.HTTP_201_CREATED)
def submit_purchase_request(
    payload: PurchaseRequestCreate,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
    db: Session = Depends(get_db),
):
    student = db.query(Student).filter(Student.user_id == current_user.id).first()
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student profile not found.")

    pr = create_purchase_request(
        db,
        student=student,
        borrow_record_id=payload.borrow_record_id,
        student_note=payload.student_note,
        ip_address=get_client_ip(request),
    )
    loaded = _base_pr_query(db).filter(PurchaseRequest.id == pr.id).first()
    return serialize_purchase_request(loaded)


@router.get("/my", response_model=List[PurchaseRequestOut])
def my_purchase_requests(
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
    db: Session = Depends(get_db),
):
    student = db.query(Student).filter(Student.user_id == current_user.id).first()
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student profile not found.")
    rows = _base_pr_query(db).filter(PurchaseRequest.student_id == student.id).order_by(PurchaseRequest.created_at.desc()).all()
    return [serialize_purchase_request(p) for p in rows]


@router.get("/requests", response_model=List[PurchaseRequestOut])
def list_purchase_requests(
    status_filter: Optional[PurchaseRequestStatus] = Query(None, alias="status"),
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    query = _base_pr_query(db)
    if status_filter:
        query = query.filter(PurchaseRequest.status == status_filter)
    rows = query.order_by(PurchaseRequest.created_at.desc()).all()
    return [serialize_purchase_request(p) for p in rows]


@router.post("/requests/{request_id}/review", response_model=PurchaseRequestOut)
def process_purchase_request(
    request_id: int,
    payload: PurchaseRequestReview,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    pr = review_purchase_request(
        db,
        librarian_user=current_user,
        request_id=request_id,
        approve=payload.approve,
        payment_reference=payload.payment_reference,
        librarian_note=payload.librarian_note,
        ip_address=get_client_ip(request),
    )
    loaded = _base_pr_query(db).filter(PurchaseRequest.id == pr.id).first()
    return serialize_purchase_request(loaded)


@router.get("/sales", response_model=List[SaleOut])
def list_sales(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Sale).options(
        joinedload(Sale.student).joinedload(Student.user),
        joinedload(Sale.book_copy).joinedload(BookCopy.book),
        joinedload(Sale.processed_by),
    )
    if current_user.role == UserRole.STUDENT:
        st = db.query(Student).filter(Student.user_id == current_user.id).first()
        if not st:
            return []
        query = query.filter(Sale.student_id == st.id)
    rows = query.order_by(Sale.sold_at.desc()).all()
    return [serialize_sale(s) for s in rows]
