from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.deps import get_client_ip, require_roles
from app.models import Book, BookCopy, CopyStatus, User, UserRole
from app.schemas import (
    BookCopyCreate,
    BookCopyOut,
    BookCopyUpdate,
    BookCopyWithBookOut,
    BookCreate,
    BookOut,
    BookUpdate,
)
from app.services.audit import log_audit
from app.services.library_service import release_expired_reservations, serialize_book

router = APIRouter(prefix="/api", tags=["Books & Inventory"])


@router.get("/books", response_model=List[BookOut])
def list_books(
    q: Optional[str] = Query(None, description="Search title, author, ISBN, category, or accession number"),
    title: Optional[str] = None,
    author: Optional[str] = None,
    isbn: Optional[str] = None,
    category: Optional[str] = None,
    accession_number: Optional[str] = None,
    available_only: bool = False,
    sort: str = Query("recent", description="recent | title_asc | title_desc | author_asc | available_desc"),
    limit: int = Query(100, ge=1, le=200),
    db: Session = Depends(get_db),
):
    release_expired_reservations(db)

    query = db.query(Book).options(joinedload(Book.copies))

    if q and q.strip():
        clean = q.strip().lstrip("#")
        term = f"%{clean}%"
        query = (
            query.outerjoin(BookCopy)
            .filter(
                or_(
                    Book.title.ilike(term),
                    Book.author.ilike(term),
                    Book.isbn.ilike(term),
                    Book.category.ilike(term),
                    Book.publisher.ilike(term),
                    BookCopy.accession_number.ilike(term),
                )
            )
            .distinct()
        )

    if title and title.strip():
        query = query.filter(Book.title.ilike(f"%{title.strip()}%"))
    if author and author.strip():
        query = query.filter(Book.author.ilike(f"%{author.strip()}%"))
    if isbn and isbn.strip():
        query = query.filter(Book.isbn.ilike(f"%{isbn.strip()}%"))
    if category and category.strip() and category.strip().lower() != "all":
        query = query.filter(func.lower(Book.category) == category.strip().lower())
    if accession_number and accession_number.strip():
        acc_clean = accession_number.strip().lstrip("#")
        query = (
            query.join(BookCopy, Book.id == BookCopy.book_id)
            .filter(BookCopy.accession_number.ilike(f"%{acc_clean}%"))
            .distinct()
        )

    if sort == "title_asc":
        query = query.order_by(Book.title.asc())
    elif sort == "title_desc":
        query = query.order_by(Book.title.desc())
    elif sort == "author_asc":
        query = query.order_by(Book.author.asc())
    else:
        query = query.order_by(Book.created_at.desc(), Book.id.desc())

    books = query.limit(limit).all()
    serialized = [serialize_book(b) for b in books]
    if available_only:
        serialized = [b for b in serialized if b["available_copies"] > 0]
    if sort == "available_desc":
        serialized.sort(key=lambda b: (-b["available_copies"], b["title"]))
    return serialized


@router.get("/books/categories", response_model=List[str])
def list_categories(db: Session = Depends(get_db)):
    rows = db.query(Book.category).distinct().order_by(Book.category.asc()).all()
    return [r[0] for r in rows]


@router.get("/books/{book_id}", response_model=BookOut)
def get_book(book_id: int, db: Session = Depends(get_db)):
    release_expired_reservations(db)
    book = db.query(Book).options(joinedload(Book.copies)).filter(Book.id == book_id).first()
    if not book:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Book not found.")
    return serialize_book(book)


@router.post("/books", response_model=BookOut, status_code=status.HTTP_201_CREATED)
def create_book(
    payload: BookCreate,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    if db.query(Book.id).filter(Book.isbn == payload.isbn).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A book with ISBN '{payload.isbn}' already exists.",
        )

    book = Book(**payload.model_dump())
    db.add(book)
    db.flush()

    log_audit(
        db,
        actor_user_id=current_user.id,
        action="BOOK_CREATED",
        entity_type="book",
        entity_id=book.id,
        details={"title": book.title, "isbn": book.isbn},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(book)
    return serialize_book(book)


@router.put("/books/{book_id}", response_model=BookOut)
def update_book(
    book_id: int,
    payload: BookUpdate,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    book = db.query(Book).options(joinedload(Book.copies)).filter(Book.id == book_id).first()
    if not book:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Book not found.")

    update_data = payload.model_dump(exclude_unset=True)
    if "isbn" in update_data and update_data["isbn"] != book.isbn:
        exists = db.query(Book.id).filter(Book.isbn == update_data["isbn"], Book.id != book_id).first()
        if exists:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Another book already uses this ISBN.",
            )

    for key, val in update_data.items():
        setattr(book, key, val)

    log_audit(
        db,
        actor_user_id=current_user.id,
        action="BOOK_UPDATED",
        entity_type="book",
        entity_id=book.id,
        details=update_data,
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(book)
    return serialize_book(book)


@router.delete("/books/{book_id}")
def delete_book(
    book_id: int,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    book = db.query(Book).options(joinedload(Book.copies)).filter(Book.id == book_id).first()
    if not book:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Book not found.")

    active_locked = [
        c for c in book.copies if c.status in (CopyStatus.RESERVED, CopyStatus.ISSUED, CopyStatus.SOLD)
    ]
    if active_locked:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete book with reserved, issued, or sold physical copies.",
        )

    title = book.title
    db.delete(book)
    log_audit(
        db,
        actor_user_id=current_user.id,
        action="BOOK_DELETED",
        entity_type="book",
        entity_id=book_id,
        details={"title": title},
        ip_address=get_client_ip(request),
    )
    db.commit()
    return {"message": f"Book '{title}' deleted successfully."}


# --- Physical Copies ---

@router.get("/copies", response_model=List[BookCopyWithBookOut])
def list_copies(
    q: Optional[str] = None,
    status_filter: Optional[CopyStatus] = Query(None, alias="status"),
    book_id: Optional[int] = None,
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    release_expired_reservations(db)
    query = db.query(BookCopy).options(joinedload(BookCopy.book)).join(Book)
    if book_id:
        query = query.filter(BookCopy.book_id == book_id)
    if status_filter:
        query = query.filter(BookCopy.status == status_filter)
    if q and q.strip():
        clean = q.strip().lstrip("#")
        term = f"%{clean}%"
        query = query.filter(
            or_(
                BookCopy.accession_number.ilike(term),
                Book.title.ilike(term),
                Book.author.ilike(term),
                Book.isbn.ilike(term),
                BookCopy.shelf_location.ilike(term),
            )
        )

    copies = query.order_by(BookCopy.created_at.desc()).all()
    return [
        BookCopyWithBookOut(
            id=c.id,
            book_id=c.book_id,
            accession_number=c.accession_number,
            status=c.status,
            shelf_location=c.shelf_location,
            condition=c.condition,
            eligible_for_sale=c.eligible_for_sale,
            sale_price=c.sale_price,
            created_at=c.created_at,
            book_title=c.book.title,
            book_author=c.book.author,
            book_isbn=c.book.isbn,
            book_category=c.book.category,
        )
        for c in copies
    ]


@router.post("/copies", response_model=BookCopyOut, status_code=status.HTTP_201_CREATED)
def create_book_copy(
    payload: BookCopyCreate,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    book = db.query(Book).filter(Book.id == payload.book_id).first()
    if not book:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Parent book title not found.")

    acc = payload.accession_number.lstrip("#").strip().upper()
    if db.query(BookCopy.id).filter(BookCopy.accession_number == acc).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Accession number '#{acc}' already exists. Every physical copy must have a unique accession number.",
        )

    eligible = payload.eligible_for_sale or book.eligible_for_sale
    price = payload.sale_price if payload.sale_price is not None else book.sale_price

    copy = BookCopy(
        book_id=payload.book_id,
        accession_number=acc,
        status=payload.status,
        shelf_location=payload.shelf_location,
        condition=payload.condition,
        eligible_for_sale=eligible,
        sale_price=price,
    )
    db.add(copy)
    db.flush()

    log_audit(
        db,
        actor_user_id=current_user.id,
        action="BOOK_COPY_CREATED",
        entity_type="book_copy",
        entity_id=copy.id,
        details={"book_id": book.id, "accession_number": acc, "status": copy.status.value},
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(copy)
    return copy


@router.put("/copies/{copy_id}", response_model=BookCopyOut)
def update_book_copy(
    copy_id: int,
    payload: BookCopyUpdate,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    copy = db.query(BookCopy).filter(BookCopy.id == copy_id).first()
    if not copy:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Physical copy not found.")
    if copy.status == CopyStatus.SOLD:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Sold physical copies cannot be modified.",
        )

    update_data = payload.model_dump(exclude_unset=True)
    if "status" in update_data and update_data["status"] is not None:
        new_status = update_data["status"]
        if copy.status in (CopyStatus.RESERVED, CopyStatus.ISSUED):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot manually change status of a RESERVED or ISSUED copy.",
            )
        if new_status not in (CopyStatus.AVAILABLE, CopyStatus.MAINTENANCE):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Manual copy status changes are restricted to AVAILABLE and MAINTENANCE.",
            )

    for k, v in update_data.items():
        setattr(copy, k, v)

    log_audit(
        db,
        actor_user_id=current_user.id,
        action="BOOK_COPY_UPDATED",
        entity_type="book_copy",
        entity_id=copy.id,
        details=update_data,
        ip_address=get_client_ip(request),
    )
    db.commit()
    db.refresh(copy)
    return copy


@router.delete("/copies/{copy_id}")
def delete_book_copy(
    copy_id: int,
    request: Request,
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    copy = db.query(BookCopy).filter(BookCopy.id == copy_id).first()
    if not copy:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Physical copy not found.")
    if copy.status not in (CopyStatus.AVAILABLE, CopyStatus.MAINTENANCE):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot delete a physical copy with status {copy.status.value}.",
        )

    acc = copy.accession_number
    db.delete(copy)
    log_audit(
        db,
        actor_user_id=current_user.id,
        action="BOOK_COPY_DELETED",
        entity_type="book_copy",
        entity_id=copy_id,
        details={"accession_number": acc},
        ip_address=get_client_ip(request),
    )
    db.commit()
    return {"message": f"Physical copy #{acc} removed."}
