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
    assert "most_requested_books" in lib_reports.json()["charts"]


def test_11_smart_waiting_list_fifo_offer_cascade_and_claim(seeded_client):
    client, SessionLocal = seeded_client
    st1_tok = login_as(client, "1KT25EC052").json()["access_token"]  # Aarav
    st2_tok = login_as(client, "1KT25CS041").json()["access_token"]  # Ananya (holds Clean Architecture #20901)
    st3_tok = login_as(client, "1KT25ME018").json()["access_token"]  # Rahul (already #1 on Clean Architecture waitlist)
    lib_tok = login_as(client, "librarian").json()["access_token"]

    # Locate Clean Architecture (0 available copies, Rahul is #1)
    books = client.get("/api/books?q=Clean Architecture").json()
    assert len(books) >= 1
    ca_book = books[0]
    assert ca_book["available_copies"] == 0
    assert ca_book["waiting_list_count"] == 1

    # Duplicate waitlist entry by Rahul blocked
    assert client.post("/api/waitlist", json={"book_id": ca_book["id"]}, headers=auth_header(st3_tok)).status_code == 409

    # Aarav joins waitlist -> position #2
    r_join = client.post("/api/waitlist", json={"book_id": ca_book["id"]}, headers=auth_header(st1_tok))
    assert r_join.status_code == 201, r_join.text
    aarav_entry = r_join.json()
    assert aarav_entry["queue_position"] == 2
    assert aarav_entry["status"] == "WAITING"

    # Ananya cannot renew Clean Architecture because students are waiting on waitlist!
    ananya_borrows = client.get("/api/borrows/my", headers=auth_header(st2_tok)).json()
    ca_borrow = next(b for b in ananya_borrows if b["book_id"] == ca_book["id"])
    r_block_renew = client.post(
        "/api/renewals",
        json={"borrow_record_id": ca_borrow["id"], "requested_days": 7},
        headers=auth_header(st2_tok),
    )
    assert r_block_renew.status_code == 409

    # Librarian processes return of Clean Architecture -> automatically offers copy #20901 to Rahul (#1)
    r_ret = client.post(
        f"/api/borrows/{ca_borrow['id']}/return",
        json={"condition": "GOOD", "condition_notes": "Returned clean"},
        headers=auth_header(lib_tok),
    )
    assert r_ret.status_code == 200

    rahul_wl = client.get("/api/waitlist/my", headers=auth_header(st3_tok)).json()
    rahul_offer = next(e for e in rahul_wl if e["book_id"] == ca_book["id"])
    assert rahul_offer["status"] == "OFFERED"
    assert rahul_offer["offered_accession_number"] == "20901"

    # Anti-sniping: Aarav cannot directly reserve copy #20901 while offered to Rahul
    copy_id = rahul_offer["offered_copy_id"]
    assert client.post(
        "/api/reservations", json={"book_copy_id": copy_id}, headers=auth_header(st1_tok)
    ).status_code == 409

    # Expire Rahul's offer -> automatically cascades to Aarav (#2)!
    from app.models import WaitingListEntry
    from app.services.extended_service import expire_waiting_list_offers

    db = SessionLocal()
    wl_row = db.query(WaitingListEntry).filter(WaitingListEntry.id == rahul_offer["id"]).first()
    wl_row.offer_expires_at = utcnow() - timedelta(minutes=5)
    db.commit()
    assert expire_waiting_list_offers(db) == 1
    db.close()

    # Aarav now has OFFERED status and claims it as a 24-hour reservation!
    aarav_wl = client.get("/api/waitlist/my", headers=auth_header(st1_tok)).json()
    aarav_offer = next(e for e in aarav_wl if e["id"] == aarav_entry["id"])
    assert aarav_offer["status"] == "OFFERED"

    claim = client.post(f"/api/waitlist/{aarav_entry['id']}/claim", headers=auth_header(st1_tok))
    assert claim.status_code == 201, claim.text
    assert claim.json()["accession_number"] == "20901"
    assert claim.json()["status"] == "ACTIVE"


def test_12_shelf_locator_condition_history_renewals_and_suggestions(seeded_client):
    client, _ = seeded_client
    st1_tok = login_as(client, "1KT25EC052").json()["access_token"]
    lib_tok = login_as(client, "librarian").json()["access_token"]

    # 1. Shelf Locator & Condition History
    copies = client.get("/api/copies?q=10285", headers=auth_header(lib_tok)).json()
    assert len(copies) == 1
    c_id = copies[0]["id"]
    upd = client.put(
        f"/api/copies/{c_id}",
        json={
            "building": "Main Library",
            "floor": "2",
            "block": "A",
            "rack": "04",
            "shelf": "03",
            "condition": "MINOR_DAMAGE",
            "condition_notes": "Corner crease noted on cover",
        },
        headers=auth_header(lib_tok),
    )
    assert upd.status_code == 200, upd.text
    u_data = upd.json()
    assert u_data["floor"] == "2" and u_data["rack"] == "04" and u_data["shelf"] == "03"
    assert "Rack 04" in u_data["shelf_location"]
    assert u_data["condition"] == "MINOR_DAMAGE"

    hist = client.get(f"/api/copies/{c_id}/condition-history", headers=auth_header(lib_tok))
    assert hist.status_code == 200
    assert any(h["new_condition"] == "MINOR_DAMAGE" for h in hist.json())

    # Setting condition to MAINTENANCE locks available copy from reservation
    maint = client.put(
        f"/api/copies/{c_id}",
        json={"condition": "MAINTENANCE", "condition_notes": "Binding glue repair"},
        headers=auth_header(lib_tok),
    )
    assert maint.status_code == 200
    assert maint.json()["status"] == "MAINTENANCE"
    assert client.post("/api/reservations", json={"book_copy_id": c_id}, headers=auth_header(st1_tok)).status_code == 409

    # 2. Book Renewal Approval (seeded pending renewal request for Aarav)
    pending_rr = client.get("/api/renewals?status=PENDING", headers=auth_header(lib_tok)).json()
    assert len(pending_rr) >= 1
    rr_id = pending_rr[0]["id"]
    prev_due = pending_rr[0]["previous_due_date"]

    appr = client.post(
        f"/api/renewals/{rr_id}/review",
        json={"approve": True, "librarian_note": "Approved for seminar prep"},
        headers=auth_header(lib_tok),
    )
    assert appr.status_code == 200, appr.text
    assert appr.json()["status"] == "APPROVED"
    assert appr.json()["new_due_date"] > prev_due

    # 3. Book Suggestions Workflow
    sug = client.post(
        "/api/suggestions",
        json={
            "title": "Deep Learning with Python",
            "author": "François Chollet",
            "isbn": "978-1617296864",
            "reason": "Recommended for elective machine learning project.",
        },
        headers=auth_header(st1_tok),
    )
    assert sug.status_code == 201, sug.text
    sug_id = sug.json()["id"]

    rev = client.post(
        f"/api/suggestions/{sug_id}/review",
        json={"status": "ADDED_TO_INVENTORY", "librarian_note": "2 copies catalogued in CS Wing."},
        headers=auth_header(lib_tok),
    )
    assert rev.status_code == 200
    assert rev.json()["status"] == "ADDED_TO_INVENTORY"

    my_sugs = client.get("/api/suggestions/my", headers=auth_header(st1_tok)).json()
    assert any(s["id"] == sug_id and s["status"] == "ADDED_TO_INVENTORY" for s in my_sugs)
