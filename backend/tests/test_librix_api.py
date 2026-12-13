from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.database as app_db
import seed as seed_mod
from app.database import Base, get_db
from app.main import app
from app.models import (
    BookCopy,
    BorrowRecord,
    CopyStatus,
    Notification,
    Reservation,
    ReservationStatus,
    User,
    utcnow,
)
from app.routers.auth import reset_rate_limiter
from app.services.library_service import process_overdue_and_reminders, release_expired_reservations


@pytest.fixture()
def seeded_client(monkeypatch):
    reset_rate_limiter()
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    monkeypatch.setattr(seed_mod, "engine", engine)
    monkeypatch.setattr(seed_mod, "SessionLocal", TestingSessionLocal)
    monkeypatch.setattr(app_db, "engine", engine)
    monkeypatch.setattr(app_db, "SessionLocal", TestingSessionLocal)

    seed_mod.seed_database()
    # Verify running seed twice is idempotent
    seed_mod.seed_database()

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as client:
        yield client, TestingSessionLocal

    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)
    reset_rate_limiter()


def auth_header(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def login_as(client: TestClient, identifier: str, password: str = "Librix@123"):
    return client.post("/api/auth/login", json={"identifier": identifier, "password": password})


def test_1_login_student_id_validation_and_demo_accounts(seeded_client):
    client, SessionLocal = seeded_client

    # Login with 10-char alphanumeric Student ID
    r_st = login_as(client, "1KT25EC052", "Librix@123")
    assert r_st.status_code == 200, r_st.text
    st_data = r_st.json()
    assert st_data["user"]["full_name"] == "Aarav Sharma"
    assert st_data["user"]["student_profile"]["usn"] == "1KT25EC052"
    assert st_data["user"]["student_profile"]["digital_card_id"] == "LIB-2025-0001"
    assert "password_hash" not in st_data["user"]

    # Login as librarian and admin by username
    r_lib = login_as(client, "librarian", "Librix@123")
    assert r_lib.status_code == 200
    assert r_lib.json()["user"]["role"] == "LIBRARIAN"

    r_adm = login_as(client, "admin", "Librix@123")
    assert r_adm.status_code == 200
    assert r_adm.json()["user"]["role"] == "ADMIN"

    # Invalid Student ID format rejected with clear message
    r_bad_fmt = login_as(client, "12345", "Librix@123")
    assert r_bad_fmt.status_code == 401
    assert "10 alphanumeric" in r_bad_fmt.json()["detail"]

    # Incorrect password rejected
    r_bad_pw = login_as(client, "1KT25EC052", "WrongPass99")
    assert r_bad_pw.status_code == 401
    assert "Incorrect password" in r_bad_pw.json()["detail"]

    # Inactive account rejected
    db = SessionLocal()
    u = db.query(User).filter(User.username == "1KT25ME018").first()
    u.is_active = False
    db.commit()
    db.close()

    r_inactive = login_as(client, "1KT25ME018", "Librix@123")
    assert r_inactive.status_code == 403
    assert "inactive" in r_inactive.json()["detail"].lower()

    # Role isolation enforced
    st_tok = st_data["access_token"]
    assert client.get("/api/dashboard/librarian", headers=auth_header(st_tok)).status_code == 403
    assert client.get("/api/dashboard/admin", headers=auth_header(st_tok)).status_code == 403


def test_2_digital_card_qr_and_student_dashboard(seeded_client):
    client, _ = seeded_client
    st_tok = login_as(client, "1KT25EC052").json()["access_token"]
    lib_tok = login_as(client, "librarian").json()["access_token"]

    card = client.get("/api/students/me/qr", headers=auth_header(st_tok)).json()
    assert card["student_name"] == "Aarav Sharma"
    assert card["student_id"] == "1KT25EC052"
    assert card["digital_card_id"] == "LIB-2025-0001"
    assert card["status"] == "ACTIVE"
    assert card["qr_data_url"].startswith("data:image/png;base64,")
    # Sensitive data must NEVER appear in QR payload
    assert "Librix@123" not in card["qr_payload"]
    assert "aarav.sharma@librix.edu" not in card["qr_payload"]

    # Librarian lookup by QR payload works
    lookup = client.get(
        "/api/students/lookup",
        params={"query": card["qr_payload"]},
        headers=auth_header(lib_tok),
    )
    assert lookup.status_code == 200
    assert lookup.json()["student"]["usn"] == "1KT25EC052"

    # Personalized dashboard returns all 8 sections
    dash = client.get("/api/students/me/dashboard", headers=auth_header(st_tok)).json()
    assert dash["digital_card"]["digital_card_id"] == "LIB-2025-0001"
    assert len(dash["recently_added_books"]) > 0
    assert len(dash["recommended_books"]) > 0
    assert len(dash["active_borrows"]) >= 2
    assert len(dash["active_reservations"]) >= 1
    assert len(dash["notifications"]) > 0
    assert len(dash["recent_activity"]) > 0


def test_3_catalogue_20_plus_books_search_sort_and_copies(seeded_client):
    client, _ = seeded_client

    all_books = client.get("/api/books").json()
    assert len(all_books) >= 20

    categories = set(client.get("/api/books/categories").json())
    expected_cats = {
        "Programming",
        "Computer Science",
        "Electronics",
        "Mathematics",
        "Engineering",
        "Physics",
        "Science",
        "Fiction",
        "General Knowledge",
    }
    assert expected_cats.issubset(categories)

    # Search by accession number #10285 -> Harry Potter with 3 distinct copy states
    hp = client.get("/api/books", params={"accession_number": "10285"}).json()
    assert len(hp) == 1
    statuses = {c["accession_number"]: c["status"] for c in hp[0]["copies"]}
    assert statuses == {"10285": "AVAILABLE", "10286": "ISSUED", "10287": "RESERVED"}

    # Sorting works
    sorted_books = client.get("/api/books", params={"sort": "title_asc"}).json()
    titles = [b["title"] for b in sorted_books]
    assert titles == sorted(titles)


def test_4_to_8_reservation_pickup_countdown_return_and_purchase(seeded_client):
    client, _ = seeded_client
    st1_tok = login_as(client, "1KT25EC052").json()["access_token"]
    st2_tok = login_as(client, "1KT25CS041").json()["access_token"]
    lib_tok = login_as(client, "librarian").json()["access_token"]

    # Find Python Programming copies (#10543 AVAILABLE, #10544 MAINTENANCE)
    py_book = client.get("/api/books", params={"accession_number": "10543"}).json()[0]
    copy_avail = next(c for c in py_book["copies"] if c["accession_number"] == "10543")
    copy_maint = next(c for c in py_book["copies"] if c["accession_number"] == "10544")

    # Cannot reserve a MAINTENANCE copy
    r_maint = client.post(
        "/api/reservations",
        json={"book_copy_id": copy_maint["id"]},
        headers=auth_header(st1_tok),
    )
    assert r_maint.status_code == 409

    # TEST 4: Student 1 reserves AVAILABLE copy #10543
    r_res = client.post(
        "/api/reservations",
        json={"book_copy_id": copy_avail["id"]},
        headers=auth_header(st1_tok),
    )
    assert r_res.status_code == 201, r_res.text
    res_data = r_res.json()
    assert res_data["status"] == "ACTIVE"
    assert res_data["reservation_code"].startswith("RES-")
    assert 86000 <= res_data["remaining_seconds"] <= 86400

    # Student 2 CANNOT double-reserve copy #10543
    r_dup = client.post(
        "/api/reservations",
        json={"book_copy_id": copy_avail["id"]},
        headers=auth_header(st2_tok),
    )
    assert r_dup.status_code == 409

    # TEST 5: Librarian confirms pickup -> FULFILLED + ISSUED + 14-day due date
    r_pick = client.post(
        "/api/borrows/confirm-pickup",
        json={"reservation_id": res_data["id"], "accession_number": "10543"},
        headers=auth_header(lib_tok),
    )
    assert r_pick.status_code == 201, r_pick.text
    borrow = r_pick.json()
    assert borrow["status"] == "ISSUED"
    assert borrow["display_status"] == "ACTIVE"
    assert borrow["remaining_days"] == 14

    # Verify reservation status changed to FULFILLED
    all_res = client.get("/api/reservations", headers=auth_header(lib_tok)).json()
    matched_res = next(r for r in all_res if r["id"] == res_data["id"])
    assert matched_res["status"] == "FULFILLED"

    # TEST 6: Student checks My Borrowed Books countdown
    my_borrows = client.get("/api/borrows/my", headers=auth_header(st1_tok)).json()
    found_b = next(b for b in my_borrows if b["id"] == borrow["id"])
    assert found_b["remaining_days"] == 14
    assert found_b["display_status"] == "ACTIVE"

    # Student cannot mark their own book returned
    assert client.post(f"/api/borrows/{borrow['id']}/return", headers=auth_header(st1_tok)).status_code == 403

    # TEST 7: Librarian confirms return -> AVAILABLE
    r_ret = client.post(f"/api/borrows/{borrow['id']}/return", headers=auth_header(lib_tok))
    assert r_ret.status_code == 200
    assert r_ret.json()["display_status"] == "RETURNED"
    py_after = client.get(f"/api/books/{py_book['id']}").json()
    assert next(c for c in py_after["copies"] if c["accession_number"] == "10543")["status"] == "AVAILABLE"

    # TEST 8: Purchase workflow on Aarav's existing borrowed copy #10542 (Python Programming, eligible_for_sale=True)
    borrow_10542 = next(b for b in my_borrows if b["accession_number"] == "10542")
    pr_resp = client.post(
        "/api/purchases/request",
        json={"borrow_record_id": borrow_10542["id"], "student_note": "Keeping textbook permanently"},
        headers=auth_header(st1_tok),
    )
    assert pr_resp.status_code == 201, pr_resp.text
    pr_id = pr_resp.json()["id"]

    # Librarian approves with manual payment reference
    appr = client.post(
        f"/api/purchases/requests/{pr_id}/review",
        json={"approve": True, "payment_reference": "DEMO-CASH-7712", "librarian_note": "Verified at desk"},
        headers=auth_header(lib_tok),
    )
    assert appr.status_code == 200
    assert appr.json()["status"] == "APPROVED"

    # Copy #10542 is SOLD and permanently removed from circulating stock
    py_sold = client.get(f"/api/books/{py_book['id']}").json()
    copy_10542 = next(c for c in py_sold["copies"] if c["accession_number"] == "10542")
    assert copy_10542["status"] == "SOLD"

    assert client.post(
        "/api/reservations",
        json={"book_copy_id": copy_10542["id"]},
        headers=auth_header(st2_tok),
    ).status_code == 409


def test_9_and_10_background_automation_and_analytics_charts(seeded_client):
    client, SessionLocal = seeded_client
    lib_tok = login_as(client, "librarian").json()["access_token"]
    adm_tok = login_as(client, "admin").json()["access_token"]

    # TEST 9: Background job expires reservations & sends expiring-soon + overdue alerts independently of browser
    db = SessionLocal()
    active_res = db.query(Reservation).filter(Reservation.status == ReservationStatus.ACTIVE).first()
    res_copy_id = active_res.book_copy_id

    # First set to 2 hours left -> triggers expiring_soon_notified
    active_res.expires_at = utcnow() + timedelta(hours=2)
    db.commit()
    assert release_expired_reservations(db) == 0
    db.refresh(active_res)
    assert active_res.expiring_soon_notified is True

    # Now set past expiry -> auto-releases copy to AVAILABLE
    active_res.expires_at = utcnow() - timedelta(minutes=10)
    db.commit()
    assert release_expired_reservations(db) == 1
    db.refresh(active_res)
    assert active_res.status == ReservationStatus.EXPIRED
    copy_obj = db.query(BookCopy).filter(BookCopy.id == res_copy_id).first()
    assert copy_obj.status == CopyStatus.AVAILABLE

    # Simulate another borrow becoming overdue -> process_overdue_and_reminders catches it
    issued_b = db.query(BorrowRecord).filter(BorrowRecord.status == "ISSUED").first()
    issued_b.due_date = utcnow() - timedelta(hours=5)
    db.commit()
    stats = process_overdue_and_reminders(db)
    assert stats["marked_overdue"] >= 1
    assert stats["reminders_sent"] >= 1
    db.close()

    # TEST 10: Admin dashboard returns all 6 real database-driven charts + Librarian reports endpoint works
    adm_dash = client.get("/api/dashboard/admin", headers=auth_header(adm_tok)).json()
    charts = adm_dash["charts"]
    for key in [
        "monthly_borrowing_trends",
        "popular_books",
        "category_distribution",
        "inventory_status",
        "reservation_statistics",
        "purchase_statistics",
    ]:
        assert key in charts

    lib_reports = client.get("/api/dashboard/librarian/reports", headers=auth_header(lib_tok))
    assert lib_reports.status_code == 200
    assert lib_reports.json()["summary"]["total_books"] >= 20
