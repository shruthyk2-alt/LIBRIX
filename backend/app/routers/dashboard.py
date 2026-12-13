from collections import defaultdict
from datetime import timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.deps import require_roles
from app.models import (
    Book,
    BookCopy,
    BookSuggestion,
    BorrowRecord,
    BorrowStatus,
    CopyStatus,
    PurchaseRequest,
    PurchaseRequestStatus,
    RenewalRequest,
    RenewalStatus,
    Reservation,
    ReservationStatus,
    Sale,
    Student,
    SuggestionStatus,
    User,
    UserRole,
    WaitingListEntry,
    WaitingListStatus,
    ensure_utc,
    utcnow,
)
from app.services.extended_service import (
    expire_waiting_list_offers,
    serialize_renewal_request,
    serialize_suggestion,
    serialize_waitlist_entry,
)
from app.services.library_service import (
    process_overdue_and_reminders,
    release_expired_reservations,
    serialize_borrow_record,
    serialize_purchase_request,
    serialize_reservation,
)

router = APIRouter(prefix="/api/dashboard", tags=["Dashboards & Analytics"])


def _build_analytics_charts(db: Session) -> dict:
    available_copies = db.query(func.count(BookCopy.id)).filter(BookCopy.status == CopyStatus.AVAILABLE).scalar() or 0
    issued_copies = db.query(func.count(BookCopy.id)).filter(BookCopy.status == CopyStatus.ISSUED).scalar() or 0
    reserved_copies = db.query(func.count(BookCopy.id)).filter(BookCopy.status == CopyStatus.RESERVED).scalar() or 0
    sold_copies = db.query(func.count(BookCopy.id)).filter(BookCopy.status == CopyStatus.SOLD).scalar() or 0
    maintenance_copies = db.query(func.count(BookCopy.id)).filter(BookCopy.status == CopyStatus.MAINTENANCE).scalar() or 0

    now = utcnow()
    month_keys = []
    y, m = now.year, now.month
    for _ in range(6):
        month_keys.append(f"{y:04d}-{m:02d}")
        m -= 1
        if m == 0:
            m = 12
            y -= 1
    month_keys.reverse()
    month_names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

    # 1. Monthly Borrowing Activity
    borrows_by_month = defaultdict(lambda: {"borrows": 0, "returns": 0})
    for b in db.query(BorrowRecord).all():
        issued_key = ensure_utc(b.issued_at).strftime("%Y-%m")
        if issued_key in month_keys:
            borrows_by_month[issued_key]["borrows"] += 1
        if b.returned_at and b.status == BorrowStatus.RETURNED:
            ret_key = ensure_utc(b.returned_at).strftime("%Y-%m")
            if ret_key in month_keys:
                borrows_by_month[ret_key]["returns"] += 1

    monthly_trends = [
        {
            "month": f"{month_names[int(mk.split('-')[1]) - 1]} {mk.split('-')[0][2:]}",
            "borrows": borrows_by_month[mk]["borrows"],
            "returns": borrows_by_month[mk]["returns"],
        }
        for mk in month_keys
    ]

    # 2. Most Borrowed Books
    borrow_counts = (
        db.query(Book.id, Book.title, func.count(BorrowRecord.id).label("cnt"))
        .join(BookCopy, Book.id == BookCopy.book_id)
        .join(BorrowRecord, BookCopy.id == BorrowRecord.book_copy_id)
        .group_by(Book.id, Book.title)
        .order_by(func.count(BorrowRecord.id).desc())
        .limit(6)
        .all()
    )
    popular_books = [
        {
            "title": row.title[:26] + ("…" if len(row.title) > 26 else ""),
            "full_title": row.title,
            "borrows": row.cnt,
        }
        for row in borrow_counts
    ]

    # 3. Popular Categories
    cat_rows = (
        db.query(
            Book.category,
            func.count(func.distinct(Book.id)).label("titles"),
            func.count(BookCopy.id).label("copies"),
        )
        .outerjoin(BookCopy, Book.id == BookCopy.book_id)
        .group_by(Book.category)
        .order_by(func.count(BookCopy.id).desc())
        .all()
    )
    category_distribution = [
        {"category": r.category, "titles": r.titles, "copies": r.copies} for r in cat_rows
    ]

    # 4. Inventory Distribution
    inventory_status = [
        {"status": "Available", "count": available_copies},
        {"status": "Issued", "count": issued_copies},
        {"status": "Reserved", "count": reserved_copies},
        {"status": "Sold", "count": sold_copies},
        {"status": "Maintenance", "count": maintenance_copies},
    ]

    # 5. Reservation Statistics
    res_status_rows = (
        db.query(Reservation.status, func.count(Reservation.id))
        .group_by(Reservation.status)
        .all()
    )
    res_map = {s.value: c for s, c in res_status_rows}
    reservation_statistics = [
        {"status": "Active", "count": res_map.get("ACTIVE", 0)},
        {"status": "Fulfilled", "count": res_map.get("FULFILLED", 0)},
        {"status": "Expired", "count": res_map.get("EXPIRED", 0)},
        {"status": "Cancelled", "count": res_map.get("CANCELLED", 0)},
    ]

    # 6. Monthly Sales & Purchase Statistics
    sales_rows = db.query(Sale).all()
    total_sales_revenue = float(sum((Decimal(s.sale_price) for s in sales_rows), Decimal("0.00")))
    pr_status_counts = (
        db.query(PurchaseRequest.status, func.count(PurchaseRequest.id))
        .group_by(PurchaseRequest.status)
        .all()
    )
    pr_map = {s.value: c for s, c in pr_status_counts}
    sales_by_month = defaultdict(lambda: {"count": 0, "revenue": 0.0})
    for s in sales_rows:
        sk = ensure_utc(s.sold_at).strftime("%Y-%m")
        if sk in month_keys:
            sales_by_month[sk]["count"] += 1
            sales_by_month[sk]["revenue"] += float(s.sale_price)

    purchase_statistics = {
        "pending_requests": pr_map.get("PENDING", 0),
        "approved_sales": pr_map.get("APPROVED", 0),
        "rejected_requests": pr_map.get("REJECTED", 0),
        "total_revenue": round(total_sales_revenue, 2),
        "monthly_sales": [
            {
                "month": f"{month_names[int(mk.split('-')[1]) - 1]} {mk.split('-')[0][2:]}",
                "sales": sales_by_month[mk]["count"],
                "revenue": round(sales_by_month[mk]["revenue"], 2),
            }
            for mk in month_keys
        ],
    }

    # 7. Most Requested Books (Reservations + Waiting List demand)
    req_scores: dict[int, dict] = {}
    for b_id, b_title, cnt in (
        db.query(Book.id, Book.title, func.count(Reservation.id))
        .join(BookCopy, Book.id == BookCopy.book_id)
        .join(Reservation, BookCopy.id == Reservation.book_copy_id)
        .group_by(Book.id, Book.title)
        .all()
    ):
        req_scores[b_id] = {"title": b_title[:26] + ("…" if len(b_title) > 26 else ""), "full_title": b_title, "requests": cnt}
    for b_id, b_title, cnt in (
        db.query(Book.id, Book.title, func.count(WaitingListEntry.id))
        .join(WaitingListEntry, Book.id == WaitingListEntry.book_id)
        .group_by(Book.id, Book.title)
        .all()
    ):
        if b_id in req_scores:
            req_scores[b_id]["requests"] += cnt
        else:
            req_scores[b_id] = {"title": b_title[:26] + ("…" if len(b_title) > 26 else ""), "full_title": b_title, "requests": cnt}
    most_requested_books = sorted(req_scores.values(), key=lambda x: -x["requests"])[:6]

    return {
        "monthly_borrowing_trends": monthly_trends,
        "popular_books": popular_books,
        "most_requested_books": most_requested_books,
        "category_distribution": category_distribution,
        "inventory_status": inventory_status,
        "reservation_statistics": reservation_statistics,
        "purchase_statistics": purchase_statistics,
    }


@router.get("/public-stats")
def public_library_stats(db: Session = Depends(get_db)):
    release_expired_reservations(db)
    total_titles = db.query(func.count(Book.id)).scalar() or 0
    total_copies = db.query(func.count(BookCopy.id)).scalar() or 0
    available_copies = (
        db.query(func.count(BookCopy.id)).filter(BookCopy.status == CopyStatus.AVAILABLE).scalar() or 0
    )
    total_students = db.query(func.count(Student.id)).scalar() or 0
    categories_count = db.query(func.count(func.distinct(Book.category))).scalar() or 0
    return {
        "total_titles": total_titles,
        "total_copies": total_copies,
        "available_copies": available_copies,
        "total_students": total_students,
        "categories_count": categories_count,
    }


@router.get("/librarian")
def librarian_dashboard(
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    release_expired_reservations(db)
    expire_waiting_list_offers(db)
    process_overdue_and_reminders(db)

    now = utcnow()
    total_titles = db.query(func.count(Book.id)).scalar() or 0
    total_copies = db.query(func.count(BookCopy.id)).scalar() or 0
    available_copies = db.query(func.count(BookCopy.id)).filter(BookCopy.status == CopyStatus.AVAILABLE).scalar() or 0
    issued_copies = db.query(func.count(BookCopy.id)).filter(BookCopy.status == CopyStatus.ISSUED).scalar() or 0
    reserved_copies = db.query(func.count(BookCopy.id)).filter(BookCopy.status == CopyStatus.RESERVED).scalar() or 0
    sold_copies = db.query(func.count(BookCopy.id)).filter(BookCopy.status == CopyStatus.SOLD).scalar() or 0
    maintenance_copies = db.query(func.count(BookCopy.id)).filter(BookCopy.status == CopyStatus.MAINTENANCE).scalar() or 0
    overdue_books = db.query(func.count(BorrowRecord.id)).filter(BorrowRecord.status == BorrowStatus.OVERDUE).scalar() or 0
    pending_purchases = (
        db.query(func.count(PurchaseRequest.id))
        .filter(PurchaseRequest.status == PurchaseRequestStatus.PENDING)
        .scalar()
        or 0
    )
    pending_renewals_count = (
        db.query(func.count(RenewalRequest.id))
        .filter(RenewalRequest.status == RenewalStatus.PENDING)
        .scalar()
        or 0
    )
    active_waitlist_count = (
        db.query(func.count(WaitingListEntry.id))
        .filter(WaitingListEntry.status.in_([WaitingListStatus.WAITING, WaitingListStatus.OFFERED]))
        .scalar()
        or 0
    )
    pending_suggestions_count = (
        db.query(func.count(BookSuggestion.id))
        .filter(BookSuggestion.status == SuggestionStatus.PENDING)
        .scalar()
        or 0
    )

    res_opts = [
        joinedload(Reservation.student).joinedload(Student.user),
        joinedload(Reservation.book_copy).joinedload(BookCopy.book),
    ]
    borrow_opts = [
        joinedload(BorrowRecord.student).joinedload(Student.user),
        joinedload(BorrowRecord.book_copy).joinedload(BookCopy.book),
        joinedload(BorrowRecord.issued_by),
        joinedload(BorrowRecord.returned_by),
        joinedload(BorrowRecord.purchase_requests),
        joinedload(BorrowRecord.renewal_requests),
    ]

    pending_pickups = (
        db.query(Reservation)
        .options(*res_opts)
        .filter(Reservation.status == ReservationStatus.ACTIVE)
        .order_by(Reservation.expires_at.asc())
        .limit(8)
        .all()
    )
    recent_reservations = (
        db.query(Reservation)
        .options(*res_opts)
        .order_by(Reservation.created_at.desc())
        .limit(8)
        .all()
    )
    recent_issues = (
        db.query(BorrowRecord)
        .options(*borrow_opts)
        .order_by(BorrowRecord.issued_at.desc())
        .limit(8)
        .all()
    )
    upcoming_due = (
        db.query(BorrowRecord)
        .options(*borrow_opts)
        .filter(
            BorrowRecord.status == BorrowStatus.ISSUED,
            BorrowRecord.due_date >= now,
            BorrowRecord.due_date <= now + timedelta(days=5),
        )
        .order_by(BorrowRecord.due_date.asc())
        .limit(8)
        .all()
    )
    overdue_records = (
        db.query(BorrowRecord)
        .options(*borrow_opts)
        .filter(BorrowRecord.status == BorrowStatus.OVERDUE)
        .order_by(BorrowRecord.due_date.asc())
        .limit(8)
        .all()
    )
    pending_pr_rows = (
        db.query(PurchaseRequest)
        .options(
            joinedload(PurchaseRequest.student).joinedload(Student.user),
            joinedload(PurchaseRequest.book_copy).joinedload(BookCopy.book),
            joinedload(PurchaseRequest.reviewed_by),
        )
        .filter(PurchaseRequest.status == PurchaseRequestStatus.PENDING)
        .order_by(PurchaseRequest.created_at.asc())
        .limit(8)
        .all()
    )
    recent_returns = (
        db.query(BorrowRecord)
        .options(*borrow_opts)
        .filter(BorrowRecord.status == BorrowStatus.RETURNED)
        .order_by(BorrowRecord.returned_at.desc())
        .limit(8)
        .all()
    )

    pending_renewals_rows = (
        db.query(RenewalRequest)
        .options(
            joinedload(RenewalRequest.student).joinedload(Student.user),
            joinedload(RenewalRequest.borrow_record)
            .joinedload(BorrowRecord.book_copy)
            .joinedload(BookCopy.book),
            joinedload(RenewalRequest.reviewed_by),
        )
        .filter(RenewalRequest.status == RenewalStatus.PENDING)
        .order_by(RenewalRequest.created_at.asc())
        .limit(8)
        .all()
    )
    active_waitlist_rows = (
        db.query(WaitingListEntry)
        .options(
            joinedload(WaitingListEntry.book),
            joinedload(WaitingListEntry.student).joinedload(Student.user),
            joinedload(WaitingListEntry.offered_copy),
        )
        .filter(WaitingListEntry.status.in_([WaitingListStatus.WAITING, WaitingListStatus.OFFERED]))
        .order_by(WaitingListEntry.created_at.asc())
        .limit(8)
        .all()
    )
    pending_suggestions_rows = (
        db.query(BookSuggestion)
        .options(
            joinedload(BookSuggestion.student).joinedload(Student.user),
            joinedload(BookSuggestion.reviewed_by),
        )
        .filter(BookSuggestion.status == SuggestionStatus.PENDING)
        .order_by(BookSuggestion.created_at.asc())
        .limit(8)
        .all()
    )

    return {
        "stats": {
            "total_book_titles": total_titles,
            "total_physical_copies": total_copies,
            "available_copies": available_copies,
            "issued_copies": issued_copies,
            "reserved_copies": reserved_copies,
            "overdue_books": overdue_books,
            "sold_copies": sold_copies,
            "maintenance_copies": maintenance_copies,
            "pending_purchase_requests": pending_purchases,
            "pending_renewal_requests": pending_renewals_count,
            "active_waitlist": active_waitlist_count,
            "pending_suggestions": pending_suggestions_count,
        },
        "active_reservations": [serialize_reservation(r) for r in pending_pickups],
        "recent_reservations": [serialize_reservation(r) for r in recent_reservations],
        "recent_issues": [serialize_borrow_record(b) for b in recent_issues],
        "upcoming_due_dates": [serialize_borrow_record(b) for b in upcoming_due],
        "overdue_records": [serialize_borrow_record(b) for b in overdue_records],
        "pending_purchase_requests": [serialize_purchase_request(p) for p in pending_pr_rows],
        "pending_renewal_requests": [serialize_renewal_request(r) for r in pending_renewals_rows],
        "active_waitlist_entries": [serialize_waitlist_entry(db, w) for w in active_waitlist_rows],
        "pending_suggestions": [serialize_suggestion(s) for s in pending_suggestions_rows],
        "recent_returns": [serialize_borrow_record(b) for b in recent_returns],
    }


@router.get("/librarian/reports")
def librarian_reports(
    current_user: User = Depends(require_roles(UserRole.LIBRARIAN, UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    release_expired_reservations(db)
    expire_waiting_list_offers(db)
    process_overdue_and_reminders(db)
    charts = _build_analytics_charts(db)
    sales_count = db.query(func.count(Sale.id)).scalar() or 0
    return {
        "charts": charts,
        "summary": {
            "total_students": db.query(func.count(Student.id)).scalar() or 0,
            "total_books": db.query(func.count(Book.id)).scalar() or 0,
            "total_copies": db.query(func.count(BookCopy.id)).scalar() or 0,
            "total_borrows_all_time": db.query(func.count(BorrowRecord.id)).scalar() or 0,
            "total_reservations_all_time": db.query(func.count(Reservation.id)).scalar() or 0,
            "total_sales": sales_count,
            "total_sales_revenue": charts["purchase_statistics"]["total_revenue"],
        },
    }


@router.get("/admin")
def admin_dashboard(
    current_user: User = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
):
    release_expired_reservations(db)
    expire_waiting_list_offers(db)
    process_overdue_and_reminders(db)

    total_students = db.query(func.count(Student.id)).scalar() or 0
    total_librarians = db.query(func.count(User.id)).filter(User.role == UserRole.LIBRARIAN).scalar() or 0
    total_books = db.query(func.count(Book.id)).scalar() or 0
    total_copies = db.query(func.count(BookCopy.id)).scalar() or 0
    available_copies = db.query(func.count(BookCopy.id)).filter(BookCopy.status == CopyStatus.AVAILABLE).scalar() or 0
    active_borrows = (
        db.query(func.count(BorrowRecord.id))
        .filter(BorrowRecord.status.in_([BorrowStatus.ISSUED, BorrowStatus.OVERDUE]))
        .scalar()
        or 0
    )
    active_reservations = (
        db.query(func.count(Reservation.id))
        .filter(Reservation.status == ReservationStatus.ACTIVE)
        .scalar()
        or 0
    )
    overdue_records = (
        db.query(func.count(BorrowRecord.id))
        .filter(BorrowRecord.status == BorrowStatus.OVERDUE)
        .scalar()
        or 0
    )
    total_sales_count = db.query(func.count(Sale.id)).scalar() or 0

    charts = _build_analytics_charts(db)
    total_sales_revenue = charts["purchase_statistics"]["total_revenue"]

    return {
        "stats": {
            "total_students": total_students,
            "total_librarians": total_librarians,
            "total_books": total_books,
            "total_physical_copies": total_copies,
            "available_inventory": available_copies,
            "active_borrowing_records": active_borrows,
            "active_reservations": active_reservations,
            "overdue_records": overdue_records,
            "total_sales": total_sales_count,
            "total_sales_revenue": total_sales_revenue,
        },
        "charts": charts,
    }
