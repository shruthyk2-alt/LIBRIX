import re
from datetime import datetime
from decimal import Decimal
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.models import (
    BorrowStatus,
    CopyCondition,
    CopyStatus,
    NotificationType,
    PurchaseRequestStatus,
    RenewalStatus,
    ReservationStatus,
    SuggestionStatus,
    UserRole,
    WaitingListStatus,
)

ALLOWED_CONDITIONS = {c.value for c in CopyCondition}

STUDENT_ID_PATTERN = re.compile(r"^[A-Za-z0-9]{10}$")


# --- Auth & User Schemas ---

class StudentRegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    usn: str = Field(..., min_length=10, max_length=10, description="10-character alphanumeric Student ID")
    department: str = Field(..., min_length=2, max_length=120)
    semester: int = Field(..., ge=1, le=10)
    email: EmailStr
    phone: str = Field(..., min_length=7, max_length=30)
    password: str = Field(..., min_length=8, max_length=128)
    confirm_password: str = Field(..., min_length=8, max_length=128)

    @field_validator("usn")
    @classmethod
    def validate_student_id(cls, v: str) -> str:
        clean = v.strip().upper()
        if not STUDENT_ID_PATTERN.match(clean):
            raise ValueError("Student ID must be exactly 10 alphanumeric characters (e.g., 1KT25EC052).")
        return clean

    @field_validator("full_name", "department", "phone")
    @classmethod
    def strip_text(cls, v: str) -> str:
        return v.strip()

    @model_validator(mode="after")
    def passwords_match(self):
        if self.password != self.confirm_password:
            raise ValueError("Password and confirm password do not match.")
        return self


class LoginRequest(BaseModel):
    identifier: Optional[str] = Field(None, description="10-char Student ID, staff username, or email")
    email: Optional[str] = Field(None, description="Backward-compatible email/identifier field")
    password: str = Field(..., min_length=1)
    remember_me: bool = True

    @model_validator(mode="after")
    def ensure_identifier(self):
        ident = (self.identifier or self.email or "").strip()
        if not ident:
            raise ValueError("Please enter your Student ID or username.")
        self.identifier = ident
        return self


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=8, max_length=128)
    confirm_password: str = Field(..., min_length=8, max_length=128)

    @model_validator(mode="after")
    def check_match(self):
        if self.new_password != self.confirm_password:
            raise ValueError("New password and confirm password do not match.")
        return self


class StudentProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    usn: str
    department: str
    semester: int
    digital_card_id: str
    qr_verification_token: str
    created_at: datetime


class LibrarianProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    employee_id: str
    desk_section: str
    created_at: datetime


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    email: str
    role: UserRole
    full_name: str
    phone: Optional[str] = None
    is_active: bool
    created_at: datetime
    student_profile: Optional[StudentProfileOut] = None
    librarian_profile: Optional[LibrarianProfileOut] = None


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class AdminCreateStaffRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    username: Optional[str] = Field(None, min_length=3, max_length=64)
    email: EmailStr
    phone: Optional[str] = Field(None, max_length=30)
    password: str = Field(..., min_length=8, max_length=128)
    role: UserRole
    employee_id: Optional[str] = Field(None, max_length=64)
    desk_section: Optional[str] = Field("Main Circulation Desk", max_length=120)

    @field_validator("role")
    @classmethod
    def validate_staff_role(cls, v: UserRole) -> UserRole:
        if v not in (UserRole.LIBRARIAN, UserRole.ADMIN):
            raise ValueError("Only LIBRARIAN or ADMIN accounts can be created via this endpoint.")
        return v


class AdminUpdateUserRequest(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2, max_length=150)
    phone: Optional[str] = Field(None, max_length=30)
    role: Optional[UserRole] = None
    is_active: Optional[bool] = None
    desk_section: Optional[str] = Field(None, max_length=120)


# --- Book & Copy Schemas ---

class BookCopyBase(BaseModel):
    accession_number: str = Field(..., min_length=2, max_length=64)
    shelf_location: Optional[str] = Field(None, max_length=160)
    building: str = Field("Main Library", min_length=1, max_length=80)
    floor: str = Field("1", min_length=1, max_length=20)
    block: str = Field("A", min_length=1, max_length=20)
    rack: str = Field("01", min_length=1, max_length=20)
    shelf: str = Field("01", min_length=1, max_length=20)
    condition: str = Field("GOOD", min_length=1, max_length=60)
    eligible_for_sale: bool = False
    sale_price: Optional[Decimal] = Field(None, ge=0)

    @field_validator("accession_number")
    @classmethod
    def clean_accession(cls, v: str) -> str:
        return v.strip().lstrip("#").upper()

    @field_validator("condition")
    @classmethod
    def normalize_condition(cls, v: str) -> str:
        clean = v.strip().upper().replace(" ", "_")
        if clean not in ALLOWED_CONDITIONS:
            raise ValueError(f"Condition must be one of: {', '.join(sorted(ALLOWED_CONDITIONS))}.")
        return clean


class BookCopyCreate(BookCopyBase):
    book_id: int
    status: CopyStatus = CopyStatus.AVAILABLE

    @field_validator("status")
    @classmethod
    def validate_initial_status(cls, v: CopyStatus) -> CopyStatus:
        if v not in (CopyStatus.AVAILABLE, CopyStatus.MAINTENANCE):
            raise ValueError("New physical copies can only start as AVAILABLE or MAINTENANCE.")
        return v


class BookCopyUpdate(BaseModel):
    shelf_location: Optional[str] = Field(None, min_length=1, max_length=160)
    building: Optional[str] = Field(None, min_length=1, max_length=80)
    floor: Optional[str] = Field(None, min_length=1, max_length=20)
    block: Optional[str] = Field(None, min_length=1, max_length=20)
    rack: Optional[str] = Field(None, min_length=1, max_length=20)
    shelf: Optional[str] = Field(None, min_length=1, max_length=20)
    condition: Optional[str] = Field(None, min_length=1, max_length=60)
    condition_notes: Optional[str] = Field(None, max_length=500)
    status: Optional[CopyStatus] = None
    eligible_for_sale: Optional[bool] = None
    sale_price: Optional[Decimal] = Field(None, ge=0)

    @field_validator("condition")
    @classmethod
    def normalize_condition_opt(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        clean = v.strip().upper().replace(" ", "_")
        if clean not in ALLOWED_CONDITIONS:
            raise ValueError(f"Condition must be one of: {', '.join(sorted(ALLOWED_CONDITIONS))}.")
        return clean


class BookCopyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    book_id: int
    accession_number: str
    status: CopyStatus
    shelf_location: str
    building: str = "Main Library"
    floor: str = "1"
    block: str = "A"
    rack: str = "01"
    shelf: str = "01"
    condition: str
    eligible_for_sale: bool
    sale_price: Optional[Decimal] = None
    created_at: datetime


class BookCopyWithBookOut(BookCopyOut):
    book_title: str
    book_author: str
    book_isbn: str
    book_category: str


class BookCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    author: str = Field(..., min_length=1, max_length=200)
    isbn: str = Field(..., min_length=5, max_length=40)
    publisher: str = Field(..., min_length=1, max_length=180)
    edition: str = Field("1st Edition", min_length=1, max_length=60)
    category: str = Field(..., min_length=1, max_length=100)
    cover_url: Optional[str] = Field(None, max_length=500)
    description: Optional[str] = None
    eligible_for_sale: bool = False
    sale_price: Optional[Decimal] = Field(None, ge=0)

    @field_validator("isbn")
    @classmethod
    def clean_isbn(cls, v: str) -> str:
        return v.strip()


class BookUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=255)
    author: Optional[str] = Field(None, min_length=1, max_length=200)
    isbn: Optional[str] = Field(None, min_length=5, max_length=40)
    publisher: Optional[str] = Field(None, min_length=1, max_length=180)
    edition: Optional[str] = Field(None, min_length=1, max_length=60)
    category: Optional[str] = Field(None, min_length=1, max_length=100)
    cover_url: Optional[str] = Field(None, max_length=500)
    description: Optional[str] = None
    eligible_for_sale: Optional[bool] = None
    sale_price: Optional[Decimal] = Field(None, ge=0)


class BookOut(BaseModel):
    id: int
    title: str
    author: str
    isbn: str
    publisher: str
    edition: str
    category: str
    cover_url: Optional[str] = None
    description: Optional[str] = None
    eligible_for_sale: bool
    sale_price: Optional[Decimal] = None
    total_copies: int
    available_copies: int
    reserved_copies: int
    issued_copies: int
    sold_copies: int
    maintenance_copies: int = 0
    waiting_list_count: int = 0
    copies: List[BookCopyOut] = []
    created_at: datetime


# --- Reservation Schemas ---

class ReservationCreate(BaseModel):
    book_copy_id: int


class ReservationOut(BaseModel):
    id: int
    reservation_code: str
    student_id: int
    student_name: str
    student_usn: str
    student_card_id: str
    book_copy_id: int
    accession_number: str
    book_id: int
    book_title: str
    book_author: str
    book_isbn: str
    book_cover_url: Optional[str] = None
    shelf_location: str
    status: ReservationStatus
    reserved_at: datetime
    expires_at: datetime
    collected_at: Optional[datetime] = None
    remaining_seconds: int


# --- Borrowing & Returns Schemas ---

class DirectIssueRequest(BaseModel):
    student_id: int
    book_copy_id: int


class ConfirmPickupRequest(BaseModel):
    reservation_id: int
    accession_number: Optional[str] = None


class BorrowRecordOut(BaseModel):
    id: int
    student_id: int
    student_name: str
    student_usn: str
    student_card_id: str
    book_copy_id: int
    accession_number: str
    book_id: int
    book_title: str
    book_author: str
    book_isbn: str
    book_cover_url: Optional[str] = None
    eligible_for_sale: bool
    sale_price: Optional[Decimal] = None
    reservation_id: Optional[int] = None
    issued_by_name: str
    returned_by_name: Optional[str] = None
    issued_at: datetime
    due_date: datetime
    returned_at: Optional[datetime] = None
    status: BorrowStatus
    display_status: str
    remaining_seconds: int
    remaining_days: int
    is_overdue: bool
    is_due_soon: bool = False
    has_pending_purchase_request: bool = False
    purchase_request_status: Optional[PurchaseRequestStatus] = None
    renewal_count: int = 0
    has_pending_renewal_request: bool = False
    renewal_request_status: Optional[RenewalStatus] = None


class ReturnBookRequest(BaseModel):
    condition: Optional[str] = Field(None, max_length=60)
    condition_notes: Optional[str] = Field(None, max_length=500)

    @field_validator("condition")
    @classmethod
    def normalize_return_cond(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        clean = v.strip().upper().replace(" ", "_")
        if clean not in ALLOWED_CONDITIONS:
            raise ValueError(f"Condition must be one of: {', '.join(sorted(ALLOWED_CONDITIONS))}.")
        return clean


# --- Purchase Requests & Sales Schemas ---

class PurchaseRequestCreate(BaseModel):
    borrow_record_id: int
    student_note: Optional[str] = Field(None, max_length=500)


class PurchaseRequestReview(BaseModel):
    approve: bool
    payment_reference: Optional[str] = Field(None, max_length=120)
    librarian_note: Optional[str] = Field(None, max_length=500)


class PurchaseRequestOut(BaseModel):
    id: int
    borrow_record_id: int
    student_id: int
    student_name: str
    student_usn: str
    student_card_id: str
    book_copy_id: int
    accession_number: str
    book_title: str
    book_author: str
    status: PurchaseRequestStatus
    requested_price: Decimal
    student_note: Optional[str] = None
    reviewed_by_name: Optional[str] = None
    reviewed_at: Optional[datetime] = None
    librarian_note: Optional[str] = None
    created_at: datetime


class SaleOut(BaseModel):
    id: int
    purchase_request_id: int
    student_id: int
    student_name: str
    student_card_id: str
    book_copy_id: int
    accession_number: str
    book_title: str
    processed_by_name: str
    sale_price: Decimal
    payment_reference: str
    sold_at: datetime


# --- Notifications, Audit, Settings ---

class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    title: str
    message: str
    type: NotificationType
    is_read: bool
    created_at: datetime


class AuditLogOut(BaseModel):
    id: int
    actor_user_id: Optional[int] = None
    actor_name: Optional[str] = None
    actor_role: Optional[str] = None
    action: str
    entity_type: str
    entity_id: Optional[str] = None
    details: Optional[str] = None
    ip_address: Optional[str] = None
    created_at: datetime


class SystemSettingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    key: str
    value: str
    description: Optional[str] = None
    updated_at: datetime


class SystemSettingUpdate(BaseModel):
    value: str = Field(..., min_length=1, max_length=255)


# --- Waiting List Schemas ---

class WaitingListCreate(BaseModel):
    book_id: int


class WaitingListOut(BaseModel):
    id: int
    book_id: int
    book_title: str
    book_author: str
    book_isbn: str
    book_category: str
    book_cover_url: Optional[str] = None
    student_id: int
    student_name: str
    student_usn: str
    student_card_id: str
    status: WaitingListStatus
    queue_position: Optional[int] = None
    offered_copy_id: Optional[int] = None
    offered_accession_number: Optional[str] = None
    offered_at: Optional[datetime] = None
    offer_expires_at: Optional[datetime] = None
    offer_remaining_seconds: int = 0
    created_at: datetime


# --- Renewal Request Schemas ---

class RenewalRequestCreate(BaseModel):
    borrow_record_id: int
    requested_days: Optional[int] = Field(None, ge=1, le=30)
    reason: Optional[str] = Field(None, max_length=500)


class RenewalRequestReview(BaseModel):
    approve: bool
    librarian_note: Optional[str] = Field(None, max_length=500)


class RenewalRequestOut(BaseModel):
    id: int
    borrow_record_id: int
    student_id: int
    student_name: str
    student_usn: str
    student_card_id: str
    book_id: int
    book_title: str
    book_author: str
    accession_number: str
    requested_days: int
    reason: Optional[str] = None
    status: RenewalStatus
    previous_due_date: datetime
    new_due_date: Optional[datetime] = None
    reviewed_by_name: Optional[str] = None
    reviewed_at: Optional[datetime] = None
    librarian_note: Optional[str] = None
    created_at: datetime


# --- Book Suggestion Schemas ---

class BookSuggestionCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=255)
    author: str = Field(..., min_length=2, max_length=200)
    isbn: Optional[str] = Field(None, max_length=40)
    reason: str = Field(..., min_length=5, max_length=1000)

    @field_validator("title", "author", "reason")
    @classmethod
    def strip_required(cls, v: str) -> str:
        return v.strip()


class BookSuggestionReview(BaseModel):
    status: SuggestionStatus
    librarian_note: Optional[str] = Field(None, max_length=500)


class BookSuggestionOut(BaseModel):
    id: int
    student_id: int
    student_name: str
    student_usn: str
    student_card_id: str
    title: str
    author: str
    isbn: Optional[str] = None
    reason: str
    status: SuggestionStatus
    reviewed_by_name: Optional[str] = None
    reviewed_at: Optional[datetime] = None
    librarian_note: Optional[str] = None
    created_at: datetime


# --- Condition History Schemas ---

class ConditionHistoryOut(BaseModel):
    id: int
    book_copy_id: int
    accession_number: str
    previous_condition: Optional[str] = None
    new_condition: str
    notes: Optional[str] = None
    recorded_by_name: Optional[str] = None
    created_at: datetime
