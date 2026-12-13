from typing import List, Optional

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.deps import get_client_ip, get_current_student, require_roles
from app.models import BookSuggestion, Student, SuggestionStatus, User, UserRole
from app.schemas import BookSuggestionCreate, BookSuggestionOut, BookSuggestionReview
from app.services.extended_service import (
    create_book_suggestion,
    review_book_suggestion,
    serialize_suggestion,
)

router = APIRouter(prefix="/api/suggestions", tags=["Book Suggestions"])


def _suggestion_query(db: Session):
    return db.query(BookSuggestion).options(
        joinedload(BookSuggestion.student).joinedload(Student.user),
        joinedload(BookSuggestion.reviewed_by),
    )


@router.get("/my", response_model=List[BookSuggestionOut])
def my_suggestions(
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    rows = (
        _suggestion_query(db)
        .filter(BookSuggestion.student_id == student.id)
        .order_by(BookSuggestion.created_at.desc())
        .all()
    )
    return [serialize_suggestion(s) for s in rows]


@router.get("", response_model=List[BookSuggestionOut])
def list_suggestions(
    status_filter: Optional[SuggestionStatus] = Query(None, alias="status"),
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    query = _suggestion_query(db)
    if status_filter:
        query = query.filter(BookSuggestion.status == status_filter)
    rows = query.order_by(BookSuggestion.created_at.desc()).all()
    return [serialize_suggestion(s) for s in rows]


@router.post("", response_model=BookSuggestionOut, status_code=status.HTTP_201_CREATED)
def submit_suggestion(
    payload: BookSuggestionCreate,
    request: Request,
    student: Student = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    s = create_book_suggestion(
        db,
        student=student,
        title=payload.title,
        author=payload.author,
        isbn=payload.isbn,
        reason=payload.reason,
        ip_address=get_client_ip(request),
    )
    loaded = _suggestion_query(db).filter(BookSuggestion.id == s.id).first()
    return serialize_suggestion(loaded)


@router.post("/{suggestion_id}/review", response_model=BookSuggestionOut)
def review_suggestion(
    suggestion_id: int,
    payload: BookSuggestionReview,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    s = review_book_suggestion(
        db,
        librarian_user=current_user,
        suggestion_id=suggestion_id,
        new_status=payload.status,
        librarian_note=payload.librarian_note,
        ip_address=get_client_ip(request),
    )
    loaded = _suggestion_query(db).filter(BookSuggestion.id == s.id).first()
    return serialize_suggestion(loaded)
