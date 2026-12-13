import enum
from datetime import datetime, timezone
from decimal import Decimal
from typing import Optional

from sqlalchemy import (
    Boolean,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    """Return timezone-aware UTC datetime."""
    return datetime.now(timezone.utc)


def ensure_utc(dt: Optional[datetime]) -> Optional[datetime]:
    """Ensure a datetime retrieved from SQLite/Postgres is timezone-aware UTC."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


class UserRole(str, enum.Enum):
    STUDENT = "STUDENT"
    LIBRARIAN = "LIBRARIAN"
    ADMIN = "ADMIN"


class CopyStatus(str, enum.Enum):
    AVAILABLE = "AVAILABLE"
    RESERVED = "RESERVED"
    ISSUED = "ISSUED"
    SOLD = "SOLD"
    MAINTENANCE = "MAINTENANCE"


class ReservationStatus(str, enum.Enum):
    ACTIVE = "ACTIVE"
    FULFILLED = "FULFILLED"
    EXPIRED = "EXPIRED"
    CANCELLED = "CANCELLED"


class BorrowStatus(str, enum.Enum):
    ISSUED = "ISSUED"
    RETURNED = "RETURNED"
    OVERDUE = "OVERDUE"
    PURCHASED = "PURCHASED"


class PurchaseRequestStatus(str, enum.Enum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    CANCELLED = "CANCELLED"


class CopyCondition(str, enum.Enum):
    GOOD = "GOOD"
    MINOR_DAMAGE = "MINOR_DAMAGE"
    DAMAGED = "DAMAGED"
    MAINTENANCE = "MAINTENANCE"


class WaitingListStatus(str, enum.Enum):
    WAITING = "WAITING"
    OFFERED = "OFFERED"
    FULFILLED = "FULFILLED"
    EXPIRED = "EXPIRED"
    CANCELLED = "CANCELLED"


class RenewalStatus(str, enum.Enum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    CANCELLED = "CANCELLED"


class SuggestionStatus(str, enum.Enum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    ADDED_TO_INVENTORY = "ADDED_TO_INVENTORY"


class NotificationType(str, enum.Enum):
    INFO = "INFO"
    SUCCESS = "SUCCESS"
    REMINDER = "REMINDER"
    WARNING = "WARNING"
    OVERDUE = "OVERDUE"


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    username: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[UserRole] = mapped_column(Enum(UserRole), nullable=False, index=True)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    phone: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    student_profile: Mapped[Optional["Student"]] = relationship(
        "Student", back_populates="user", uselist=False, cascade="all, delete-orphan"
    )
    librarian_profile: Mapped[Optional["Librarian"]] = relationship(
        "Librarian", back_populates="user", uselist=False, cascade="all, delete-orphan"
    )
    notifications: Mapped[list["Notification"]] = relationship(
        "Notification", back_populates="user", cascade="all, delete-orphan"
    )


class Student(Base):
    __tablename__ = "students"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    usn: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    department: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    semester: Mapped[int] = mapped_column(Integer, nullable=False)
    digital_card_id: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    qr_verification_token: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    user: Mapped["User"] = relationship("User", back_populates="student_profile")
    reservations: Mapped[list["Reservation"]] = relationship("Reservation", back_populates="student")
    borrow_records: Mapped[list["BorrowRecord"]] = relationship("BorrowRecord", back_populates="student")
    purchase_requests: Mapped[list["PurchaseRequest"]] = relationship(
        "PurchaseRequest", back_populates="student"
    )
    sales: Mapped[list["Sale"]] = relationship("Sale", back_populates="student")
    waiting_list_entries: Mapped[list["WaitingListEntry"]] = relationship(
        "WaitingListEntry", back_populates="student", cascade="all, delete-orphan"
    )
    renewal_requests: Mapped[list["RenewalRequest"]] = relationship(
        "RenewalRequest", back_populates="student", cascade="all, delete-orphan"
    )
    book_suggestions: Mapped[list["BookSuggestion"]] = relationship(
        "BookSuggestion", back_populates="student", cascade="all, delete-orphan"
    )


class Librarian(Base):
    __tablename__ = "librarians"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    employee_id: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    desk_section: Mapped[str] = mapped_column(String(120), default="Main Circulation Desk", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    user: Mapped["User"] = relationship("User", back_populates="librarian_profile")


class Book(Base):
    __tablename__ = "books"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    author: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    isbn: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    publisher: Mapped[str] = mapped_column(String(180), nullable=False)
    edition: Mapped[str] = mapped_column(String(60), default="1st Edition", nullable=False)
    category: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    cover_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    eligible_for_sale: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    sale_price: Mapped[Optional[Decimal]] = mapped_column(Numeric(10, 2), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    copies: Mapped[list["BookCopy"]] = relationship(
        "BookCopy", back_populates="book", cascade="all, delete-orphan"
    )
    waiting_list_entries: Mapped[list["WaitingListEntry"]] = relationship(
        "WaitingListEntry", back_populates="book", cascade="all, delete-orphan"
    )


class BookCopy(Base):
    __tablename__ = "book_copies"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    book_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("books.id", ondelete="CASCADE"), nullable=False, index=True
    )
    accession_number: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    status: Mapped[CopyStatus] = mapped_column(
        Enum(CopyStatus), default=CopyStatus.AVAILABLE, nullable=False, index=True
    )
    shelf_location: Mapped[str] = mapped_column(String(160), default="Main Library · Floor 1 · Block A · Rack 01 · Shelf 01", nullable=False)
    building: Mapped[str] = mapped_column(String(80), default="Main Library", nullable=False)
    floor: Mapped[str] = mapped_column(String(20), default="1", nullable=False)
    block: Mapped[str] = mapped_column(String(20), default="A", nullable=False)
    rack: Mapped[str] = mapped_column(String(20), default="01", nullable=False)
    shelf: Mapped[str] = mapped_column(String(20), default="01", nullable=False)
    condition: Mapped[str] = mapped_column(String(60), default="GOOD", nullable=False)
    eligible_for_sale: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    sale_price: Mapped[Optional[Decimal]] = mapped_column(Numeric(10, 2), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    book: Mapped["Book"] = relationship("Book", back_populates="copies")
    reservations: Mapped[list["Reservation"]] = relationship("Reservation", back_populates="book_copy")
    borrow_records: Mapped[list["BorrowRecord"]] = relationship("BorrowRecord", back_populates="book_copy")
    purchase_requests: Mapped[list["PurchaseRequest"]] = relationship(
        "PurchaseRequest", back_populates="book_copy"
    )
    sales: Mapped[list["Sale"]] = relationship("Sale", back_populates="book_copy")
    condition_history: Mapped[list["ConditionHistory"]] = relationship(
        "ConditionHistory", back_populates="book_copy", cascade="all, delete-orphan"
    )


class Reservation(Base):
    __tablename__ = "reservations"
    __table_args__ = (
        Index("ix_reservations_status_expires", "status", "expires_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    reservation_code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    student_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True
    )
    book_copy_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("book_copies.id", ondelete="CASCADE"), nullable=False, index=True
    )
    status: Mapped[ReservationStatus] = mapped_column(
        Enum(ReservationStatus), default=ReservationStatus.ACTIVE, nullable=False, index=True
    )
    reserved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    collected_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    expiring_soon_notified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    student: Mapped["Student"] = relationship("Student", back_populates="reservations")
    book_copy: Mapped["BookCopy"] = relationship("BookCopy", back_populates="reservations")
    borrow_record: Mapped[Optional["BorrowRecord"]] = relationship(
        "BorrowRecord", back_populates="reservation", uselist=False
    )


class BorrowRecord(Base):
    __tablename__ = "borrow_records"
    __table_args__ = (
        Index("ix_borrow_records_status_due", "status", "due_date"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    student_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True
    )
    book_copy_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("book_copies.id", ondelete="CASCADE"), nullable=False, index=True
    )
    reservation_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("reservations.id", ondelete="SET NULL"), nullable=True
    )
    issued_by_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    returned_by_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    issued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    due_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    returned_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[BorrowStatus] = mapped_column(
        Enum(BorrowStatus), default=BorrowStatus.ISSUED, nullable=False, index=True
    )
    renewal_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    reminder_3d_sent: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    reminder_due_sent: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    reminder_overdue_sent: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    student: Mapped["Student"] = relationship("Student", back_populates="borrow_records")
    book_copy: Mapped["BookCopy"] = relationship("BookCopy", back_populates="borrow_records")
    reservation: Mapped[Optional["Reservation"]] = relationship(
        "Reservation", back_populates="borrow_record"
    )
    issued_by: Mapped["User"] = relationship("User", foreign_keys=[issued_by_id])
    returned_by: Mapped[Optional["User"]] = relationship("User", foreign_keys=[returned_by_id])
    purchase_requests: Mapped[list["PurchaseRequest"]] = relationship(
        "PurchaseRequest", back_populates="borrow_record"
    )
    renewal_requests: Mapped[list["RenewalRequest"]] = relationship(
        "RenewalRequest", back_populates="borrow_record", cascade="all, delete-orphan"
    )


class PurchaseRequest(Base):
    __tablename__ = "purchase_requests"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    borrow_record_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("borrow_records.id", ondelete="CASCADE"), nullable=False, index=True
    )
    student_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True
    )
    book_copy_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("book_copies.id", ondelete="CASCADE"), nullable=False, index=True
    )
    status: Mapped[PurchaseRequestStatus] = mapped_column(
        Enum(PurchaseRequestStatus), default=PurchaseRequestStatus.PENDING, nullable=False, index=True
    )
    requested_price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    student_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    reviewed_by_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    librarian_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    borrow_record: Mapped["BorrowRecord"] = relationship(
        "BorrowRecord", back_populates="purchase_requests"
    )
    student: Mapped["Student"] = relationship("Student", back_populates="purchase_requests")
    book_copy: Mapped["BookCopy"] = relationship("BookCopy", back_populates="purchase_requests")
    reviewed_by: Mapped[Optional["User"]] = relationship("User", foreign_keys=[reviewed_by_id])
    sale: Mapped[Optional["Sale"]] = relationship("Sale", back_populates="purchase_request", uselist=False)


class Sale(Base):
    __tablename__ = "sales"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    purchase_request_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("purchase_requests.id", ondelete="RESTRICT"), unique=True, nullable=False
    )
    student_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True
    )
    book_copy_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("book_copies.id", ondelete="RESTRICT"), unique=True, nullable=False
    )
    processed_by_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    sale_price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    payment_reference: Mapped[str] = mapped_column(String(120), nullable=False)
    sold_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    purchase_request: Mapped["PurchaseRequest"] = relationship("PurchaseRequest", back_populates="sale")
    student: Mapped["Student"] = relationship("Student", back_populates="sales")
    book_copy: Mapped["BookCopy"] = relationship("BookCopy", back_populates="sales")
    processed_by: Mapped["User"] = relationship("User", foreign_keys=[processed_by_id])


class Notification(Base):
    __tablename__ = "notifications"
    __table_args__ = (
        Index("ix_notifications_user_read", "user_id", "is_read"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    type: Mapped[NotificationType] = mapped_column(
        Enum(NotificationType), default=NotificationType.INFO, nullable=False
    )
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    user: Mapped["User"] = relationship("User", back_populates="notifications")


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    actor_user_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    action: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    entity_type: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    entity_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    details: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    ip_address: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    actor: Mapped[Optional["User"]] = relationship("User", foreign_keys=[actor_user_id])


class SystemSetting(Base):
    __tablename__ = "system_settings"

    key: Mapped[str] = mapped_column(String(100), primary_key=True)
    value: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )


class WaitingListEntry(Base):
    __tablename__ = "waiting_list_entries"
    __table_args__ = (
        Index("ix_waitlist_book_status_created", "book_id", "status", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    book_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("books.id", ondelete="CASCADE"), nullable=False, index=True
    )
    student_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True
    )
    status: Mapped[WaitingListStatus] = mapped_column(
        Enum(WaitingListStatus), default=WaitingListStatus.WAITING, nullable=False, index=True
    )
    offered_copy_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("book_copies.id", ondelete="SET NULL"), nullable=True, index=True
    )
    offered_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    offer_expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    book: Mapped["Book"] = relationship("Book", back_populates="waiting_list_entries")
    student: Mapped["Student"] = relationship("Student", back_populates="waiting_list_entries")
    offered_copy: Mapped[Optional["BookCopy"]] = relationship("BookCopy")


class RenewalRequest(Base):
    __tablename__ = "renewal_requests"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    borrow_record_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("borrow_records.id", ondelete="CASCADE"), nullable=False, index=True
    )
    student_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True
    )
    requested_days: Mapped[int] = mapped_column(Integer, default=7, nullable=False)
    reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    status: Mapped[RenewalStatus] = mapped_column(
        Enum(RenewalStatus), default=RenewalStatus.PENDING, nullable=False, index=True
    )
    previous_due_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    new_due_date: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    reviewed_by_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    librarian_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    borrow_record: Mapped["BorrowRecord"] = relationship("BorrowRecord", back_populates="renewal_requests")
    student: Mapped["Student"] = relationship("Student", back_populates="renewal_requests")
    reviewed_by: Mapped[Optional["User"]] = relationship("User", foreign_keys=[reviewed_by_id])


class BookSuggestion(Base):
    __tablename__ = "book_suggestions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    student_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    author: Mapped[str] = mapped_column(String(200), nullable=False)
    isbn: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[SuggestionStatus] = mapped_column(
        Enum(SuggestionStatus), default=SuggestionStatus.PENDING, nullable=False, index=True
    )
    reviewed_by_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    librarian_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    student: Mapped["Student"] = relationship("Student", back_populates="book_suggestions")
    reviewed_by: Mapped[Optional["User"]] = relationship("User", foreign_keys=[reviewed_by_id])


class ConditionHistory(Base):
    __tablename__ = "condition_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    book_copy_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("book_copies.id", ondelete="CASCADE"), nullable=False, index=True
    )
    previous_condition: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)
    new_condition: Mapped[str] = mapped_column(String(60), nullable=False)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    recorded_by_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    book_copy: Mapped["BookCopy"] = relationship("BookCopy", back_populates="condition_history")
    recorded_by: Mapped[Optional["User"]] = relationship("User", foreign_keys=[recorded_by_id])
