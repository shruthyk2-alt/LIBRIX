"""Idempotent demo database initializer and seed script for LIBRIX."""

from datetime import timedelta
from decimal import Decimal

from app.database import Base, SessionLocal, engine
from app.models import (
    Book,
    BookCopy,
    BookSuggestion,
    BorrowRecord,
    BorrowStatus,
    ConditionHistory,
    CopyStatus,
    Librarian,
    NotificationType,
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
    utcnow,
)
from app.security import hash_password
from app.services.audit import create_notification, log_audit
from app.services.settings_service import ensure_default_settings


def seed_database() -> None:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        ensure_default_settings(db)

        if db.query(User).count() > 0:
            seed_extended_demo_data(db)
            return

        now = utcnow()
        demo_pw_hash = hash_password("Librix@123")

        # 1. Exact Required Demo Accounts
        admin_user = User(
            username="admin",
            email="admin@librix.edu",
            password_hash=demo_pw_hash,
            role=UserRole.ADMIN,
            full_name="Demo Administrator",
            phone="+91 98450 11001",
            is_active=True,
        )
        librarian_user = User(
            username="librarian",
            email="librarian@librix.edu",
            password_hash=demo_pw_hash,
            role=UserRole.LIBRARIAN,
            full_name="Demo Librarian",
            phone="+91 98450 11002",
            is_active=True,
        )
        st1_user = User(
            username="1KT25EC052",
            email="aarav.sharma@librix.edu",
            password_hash=demo_pw_hash,
            role=UserRole.STUDENT,
            full_name="Aarav Sharma",
            phone="+91 98450 22001",
            is_active=True,
        )
        st2_user = User(
            username="1KT25CS041",
            email="ananya.rao@librix.edu",
            password_hash=demo_pw_hash,
            role=UserRole.STUDENT,
            full_name="Ananya Rao",
            phone="+91 98450 22002",
            is_active=True,
        )
        st3_user = User(
            username="1KT25ME018",
            email="rahul.verma@librix.edu",
            password_hash=demo_pw_hash,
            role=UserRole.STUDENT,
            full_name="Rahul Verma",
            phone="+91 98450 22003",
            is_active=True,
        )

        db.add_all([admin_user, librarian_user, st1_user, st2_user, st3_user])
        db.flush()

        db.add(
            Librarian(
                user_id=librarian_user.id,
                employee_id="LIB-STAFF-001",
                desk_section="Central Circulation Desk",
            )
        )

        st1 = Student(
            user_id=st1_user.id,
            usn="1KT25EC052",
            department="Electronics and Communication Engineering",
            semester=3,
            digital_card_id="LIB-2025-0001",
            qr_verification_token="LIBRIX-VRF-A1B2C3D4E5F60001",
        )
        st2 = Student(
            user_id=st2_user.id,
            usn="1KT25CS041",
            department="Computer Science",
            semester=3,
            digital_card_id="LIB-2025-0002",
            qr_verification_token="LIBRIX-VRF-A1B2C3D4E5F60002",
        )
        st3 = Student(
            user_id=st3_user.id,
            usn="1KT25ME018",
            department="Mechanical Engineering",
            semester=3,
            digital_card_id="LIB-2025-0003",
            qr_verification_token="LIBRIX-VRF-A1B2C3D4E5F60003",
        )
        db.add_all([st1, st2, st3])
        db.flush()

        # 2. 22 Realistic Sample Books across all 9 required categories
        books_catalog = [
            {
                "title": "Harry Potter and the Philosopher's Stone",
                "author": "J.K. Rowling",
                "isbn": "978-0747532699",
                "publisher": "Bloomsbury Publishing",
                "edition": "25th Anniversary Edition",
                "category": "Fiction",
                "cover_url": "https://images.unsplash.com/photo-1544947950-fa07a98d237f?auto=format&fit=crop&w=400&q=80",
                "description": "Beloved classic fiction following young wizard Harry Potter's first year at Hogwarts.",
                "eligible_for_sale": True,
                "sale_price": Decimal("450.00"),
                "copies": [
                    ("10285", CopyStatus.AVAILABLE, "Fiction Wing F-01", "Excellent", True, Decimal("450.00")),
                    ("10286", CopyStatus.ISSUED, "Fiction Wing F-01", "Good", True, Decimal("450.00")),
                    ("10287", CopyStatus.RESERVED, "Fiction Wing F-01", "Good", True, Decimal("450.00")),
                ],
            },
            {
                "title": "Python Programming: An Introduction to Computer Science",
                "author": "John Zelle",
                "isbn": "978-1590282755",
                "publisher": "Franklin, Beedle & Associates",
                "edition": "4th Edition",
                "category": "Programming",
                "cover_url": "https://images.unsplash.com/photo-1515879218367-8466d910aaa4?auto=format&fit=crop&w=400&q=80",
                "description": "Hands-on introduction to Python fundamentals, problem solving, object design, and algorithms.",
                "eligible_for_sale": True,
                "sale_price": Decimal("620.00"),
                "copies": [
                    ("10542", CopyStatus.ISSUED, "Programming Stack P-01", "Excellent", True, Decimal("620.00")),
                    ("10543", CopyStatus.AVAILABLE, "Programming Stack P-01", "New", True, Decimal("620.00")),
                    ("10544", CopyStatus.MAINTENANCE, "Bindery Desk", "Under Repair", False, None),
                ],
            },
            {
                "title": "Clean Code: A Handbook of Agile Software Craftsmanship",
                "author": "Robert C. Martin",
                "isbn": "978-0132350884",
                "publisher": "Prentice Hall",
                "edition": "1st Edition",
                "category": "Programming",
                "cover_url": "https://images.unsplash.com/photo-1512820790803-83ca734da794?auto=format&fit=crop&w=400&q=80",
                "description": "Essential best practices for writing readable, maintainable, and testable production code.",
                "eligible_for_sale": True,
                "sale_price": Decimal("680.00"),
                "copies": [
                    ("10601", CopyStatus.AVAILABLE, "Programming Stack P-02", "Excellent", True, Decimal("680.00")),
                    ("10602", CopyStatus.AVAILABLE, "Programming Stack P-02", "Good", True, Decimal("680.00")),
                ],
            },
            {
                "title": "The Pragmatic Programmer",
                "author": "David Thomas, Andrew Hunt",
                "isbn": "978-0135957059",
                "publisher": "Addison-Wesley",
                "edition": "20th Anniversary Edition",
                "category": "Programming",
                "cover_url": "https://images.unsplash.com/photo-1517694712202-14dd9538aa97?auto=format&fit=crop&w=400&q=80",
                "description": "Timeless advice on modern software craftsmanship, architecture, automation, and debugging.",
                "eligible_for_sale": True,
                "sale_price": Decimal("740.00"),
                "copies": [
                    ("10611", CopyStatus.AVAILABLE, "Programming Stack P-03", "New", True, Decimal("740.00")),
                    ("10612", CopyStatus.AVAILABLE, "Programming Stack P-03", "Good", True, Decimal("740.00")),
                ],
            },
            {
                "title": "Introduction to Algorithms (CLRS)",
                "author": "Thomas H. Cormen, Charles E. Leiserson",
                "isbn": "978-0262046305",
                "publisher": "MIT Press",
                "edition": "4th Edition",
                "category": "Computer Science",
                "cover_url": "https://images.unsplash.com/photo-1532012197267-da84d127e765?auto=format&fit=crop&w=400&q=80",
                "description": "Comprehensive textbook covering data structures, graph algorithms, dynamic programming, and NP-completeness.",
                "eligible_for_sale": True,
                "sale_price": Decimal("1150.00"),
                "copies": [
                    ("20101", CopyStatus.AVAILABLE, "CS Wing A-01", "New", True, Decimal("1150.00")),
                    ("20102", CopyStatus.AVAILABLE, "CS Wing A-01", "Good", True, Decimal("1150.00")),
                    ("20103", CopyStatus.ISSUED, "CS Wing A-01", "Good", True, Decimal("1150.00")),
                    ("20104", CopyStatus.SOLD, "CS Wing A-01", "New", True, Decimal("1150.00")),
                ],
            },
            {
                "title": "Designing Data-Intensive Applications",
                "author": "Martin Kleppmann",
                "isbn": "978-1449373320",
                "publisher": "O'Reilly Media",
                "edition": "1st Edition",
                "category": "Computer Science",
                "cover_url": "https://images.unsplash.com/photo-1589998059171-988d887df646?auto=format&fit=crop&w=400&q=80",
                "description": "Core principles behind reliable, scalable, and maintainable distributed data systems.",
                "eligible_for_sale": True,
                "sale_price": Decimal("920.00"),
                "copies": [
                    ("20201", CopyStatus.AVAILABLE, "CS Wing A-04", "Excellent", True, Decimal("920.00")),
                    ("20202", CopyStatus.ISSUED, "CS Wing A-04", "Good", True, Decimal("920.00")),
                ],
            },
            {
                "title": "Operating System Concepts",
                "author": "Abraham Silberschatz, Peter B. Galvin",
                "isbn": "978-1119800361",
                "publisher": "Wiley",
                "edition": "10th Edition",
                "category": "Computer Science",
                "cover_url": "https://images.unsplash.com/photo-1495446815901-a7297e633e8d?auto=format&fit=crop&w=400&q=80",
                "description": "Foundational textbook on process scheduling, synchronization, virtual memory, and storage systems.",
                "eligible_for_sale": False,
                "sale_price": None,
                "copies": [
                    ("20301", CopyStatus.AVAILABLE, "CS Wing A-06", "Good", False, None),
                    ("20302", CopyStatus.AVAILABLE, "CS Wing A-06", "Good", False, None),
                ],
            },
            {
                "title": "Database System Concepts",
                "author": "Abraham Silberschatz, Henry F. Korth",
                "isbn": "978-0078022159",
                "publisher": "McGraw-Hill Education",
                "edition": "7th Edition",
                "category": "Computer Science",
                "cover_url": "https://images.unsplash.com/photo-1519682337058-a94d519337bc?auto=format&fit=crop&w=400&q=80",
                "description": "Relational modeling, SQL query optimization, transactions, concurrency control, and indexing.",
                "eligible_for_sale": True,
                "sale_price": Decimal("890.00"),
                "copies": [
                    ("20401", CopyStatus.AVAILABLE, "CS Wing A-03", "Good", True, Decimal("890.00")),
                    ("20402", CopyStatus.AVAILABLE, "CS Wing A-03", "Excellent", True, Decimal("890.00")),
                ],
            },
            {
                "title": "Microelectronic Circuits",
                "author": "Adel S. Sedra, Kenneth C. Smith",
                "isbn": "978-0190853464",
                "publisher": "Oxford University Press",
                "edition": "8th Edition",
                "category": "Electronics",
                "cover_url": "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=400&q=80",
                "description": "Standard undergraduate reference for analog and digital microelectronic circuit analysis.",
                "eligible_for_sale": True,
                "sale_price": Decimal("980.00"),
                "copies": [
                    ("30101", CopyStatus.AVAILABLE, "ECE Wing C-01", "Excellent", True, Decimal("980.00")),
                    ("30102", CopyStatus.ISSUED, "ECE Wing C-01", "Good", True, Decimal("980.00")),
                    ("30103", CopyStatus.AVAILABLE, "ECE Wing C-01", "Good", True, Decimal("980.00")),
                ],
            },
            {
                "title": "Digital Design: With an Introduction to Verilog HDL",
                "author": "M. Morris Mano, Michael D. Ciletti",
                "isbn": "978-0134549897",
                "publisher": "Pearson",
                "edition": "6th Edition",
                "category": "Electronics",
                "cover_url": "https://images.unsplash.com/photo-1555664424-778a1e5e1b48?auto=format&fit=crop&w=400&q=80",
                "description": "Boolean algebra, combinational and sequential logic design, registers, and HDL modeling.",
                "eligible_for_sale": True,
                "sale_price": Decimal("720.00"),
                "copies": [
                    ("30201", CopyStatus.AVAILABLE, "ECE Wing C-02", "New", True, Decimal("720.00")),
                    ("30202", CopyStatus.AVAILABLE, "ECE Wing C-02", "Good", True, Decimal("720.00")),
                ],
            },
            {
                "title": "Signals and Systems",
                "author": "Alan V. Oppenheim, Alan S. Willsky",
                "isbn": "978-0138147570",
                "publisher": "Pearson",
                "edition": "2nd Edition",
                "category": "Electronics",
                "cover_url": "https://images.unsplash.com/photo-1507842217343-583bb7270b66?auto=format&fit=crop&w=400&q=80",
                "description": "Continuous and discrete-time LTI systems, Fourier transforms, Laplace, and Z-transform analysis.",
                "eligible_for_sale": False,
                "sale_price": None,
                "copies": [
                    ("30301", CopyStatus.AVAILABLE, "ECE Wing C-04", "Good", False, None),
                    ("30302", CopyStatus.AVAILABLE, "ECE Wing C-04", "Good", False, None),
                ],
            },
            {
                "title": "Linear Algebra Done Right",
                "author": "Sheldon Axler",
                "isbn": "978-3031410253",
                "publisher": "Springer",
                "edition": "4th Edition",
                "category": "Mathematics",
                "cover_url": "https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?auto=format&fit=crop&w=400&q=80",
                "description": "Conceptual development of vector spaces, linear maps, eigenvalues, and inner product spaces.",
                "eligible_for_sale": True,
                "sale_price": Decimal("540.00"),
                "copies": [
                    ("40101", CopyStatus.AVAILABLE, "Math Stack D-01", "New", True, Decimal("540.00")),
                    ("40102", CopyStatus.AVAILABLE, "Math Stack D-01", "Good", True, Decimal("540.00")),
                ],
            },
            {
                "title": "Higher Engineering Mathematics",
                "author": "B.S. Grewal",
                "isbn": "978-8193328491",
                "publisher": "Khanna Publishers",
                "edition": "44th Edition",
                "category": "Mathematics",
                "cover_url": "https://images.unsplash.com/photo-1509228468518-180dd4864904?auto=format&fit=crop&w=400&q=80",
                "description": "Complete engineering mathematics reference covering calculus, differential equations, and transforms.",
                "eligible_for_sale": True,
                "sale_price": Decimal("650.00"),
                "copies": [
                    ("40201", CopyStatus.AVAILABLE, "Math Stack D-02", "Excellent", True, Decimal("650.00")),
                    ("40202", CopyStatus.AVAILABLE, "Math Stack D-02", "Good", True, Decimal("650.00")),
                ],
            },
            {
                "title": "Engineering Mechanics: Dynamics",
                "author": "J.L. Meriam, L.G. Kraige",
                "isbn": "978-1119390985",
                "publisher": "Wiley",
                "edition": "9th Edition",
                "category": "Engineering",
                "cover_url": "https://images.unsplash.com/photo-1481627834876-b7833e8f5570?auto=format&fit=crop&w=400&q=80",
                "description": "Kinematics and kinetics of particles and rigid bodies for mechanical and civil engineering.",
                "eligible_for_sale": False,
                "sale_price": None,
                "copies": [
                    ("50101", CopyStatus.AVAILABLE, "Engg Stack E-02", "Good", False, None),
                    ("50102", CopyStatus.AVAILABLE, "Engg Stack E-02", "Good", False, None),
                ],
            },
            {
                "title": "Fundamentals of Thermodynamics",
                "author": "Claus Borgnakke, Richard E. Sonntag",
                "isbn": "978-1119494966",
                "publisher": "Wiley",
                "edition": "10th Edition",
                "category": "Engineering",
                "cover_url": "https://images.unsplash.com/photo-1532094349884-543bc11b234d?auto=format&fit=crop&w=400&q=80",
                "description": "First and second laws of thermodynamics, entropy, vapor power cycles, and heat transfer.",
                "eligible_for_sale": True,
                "sale_price": Decimal("820.00"),
                "copies": [
                    ("50201", CopyStatus.AVAILABLE, "Engg Stack E-05", "Good", True, Decimal("820.00")),
                    ("50202", CopyStatus.AVAILABLE, "Engg Stack E-05", "Excellent", True, Decimal("820.00")),
                ],
            },
            {
                "title": "Concepts of Physics (Vol. 1)",
                "author": "H.C. Verma",
                "isbn": "978-8177091878",
                "publisher": "Bharati Bhawan",
                "edition": "2024 Edition",
                "category": "Physics",
                "cover_url": "https://images.unsplash.com/photo-1635070041078-e363dbe005cb?auto=format&fit=crop&w=400&q=80",
                "description": "Rigorous conceptual foundation in mechanics, waves, optics, and experimental physics.",
                "eligible_for_sale": True,
                "sale_price": Decimal("480.00"),
                "copies": [
                    ("60101", CopyStatus.AVAILABLE, "Physics Stack PH-01", "New", True, Decimal("480.00")),
                    ("60102", CopyStatus.AVAILABLE, "Physics Stack PH-01", "Good", True, Decimal("480.00")),
                ],
            },
            {
                "title": "Introduction to Electrodynamics",
                "author": "David J. Griffiths",
                "isbn": "978-1108420419",
                "publisher": "Cambridge University Press",
                "edition": "4th Edition",
                "category": "Physics",
                "cover_url": "https://images.unsplash.com/photo-1507413245164-6160d8298b31?auto=format&fit=crop&w=400&q=80",
                "description": "Clear and engaging presentation of electrostatics, magnetostatics, Maxwell's equations, and radiation.",
                "eligible_for_sale": False,
                "sale_price": None,
                "copies": [
                    ("60201", CopyStatus.AVAILABLE, "Physics Stack PH-03", "Good", False, None),
                    ("60202", CopyStatus.AVAILABLE, "Physics Stack PH-03", "Excellent", False, None),
                ],
            },
            {
                "title": "A Brief History of Time",
                "author": "Stephen Hawking",
                "isbn": "978-0553380163",
                "publisher": "Bantam Books",
                "edition": "Updated Edition",
                "category": "Science",
                "cover_url": "https://images.unsplash.com/photo-1462331940025-496dfbfc7564?auto=format&fit=crop&w=400&q=80",
                "description": "Landmark exploration of cosmology, black holes, spacetime, and the origins of the universe.",
                "eligible_for_sale": True,
                "sale_price": Decimal("390.00"),
                "copies": [
                    ("70101", CopyStatus.AVAILABLE, "Science Stack S-01", "Excellent", True, Decimal("390.00")),
                    ("70102", CopyStatus.AVAILABLE, "Science Stack S-01", "Good", True, Decimal("390.00")),
                ],
            },
            {
                "title": "Cosmos",
                "author": "Carl Sagan",
                "isbn": "978-0345539434",
                "publisher": "Ballantine Books",
                "edition": "Reprint Edition",
                "category": "Science",
                "cover_url": "https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=400&q=80",
                "description": "A sweeping journey through science, astronomy, and humanity's place in the universe.",
                "eligible_for_sale": True,
                "sale_price": Decimal("420.00"),
                "copies": [
                    ("70201", CopyStatus.AVAILABLE, "Science Stack S-02", "Good", True, Decimal("420.00")),
                    ("70202", CopyStatus.AVAILABLE, "Science Stack S-02", "New", True, Decimal("420.00")),
                ],
            },
            {
                "title": "To Kill a Mockingbird",
                "author": "Harper Lee",
                "isbn": "978-0060935467",
                "publisher": "Harper Perennial",
                "edition": "Modern Classics",
                "category": "Fiction",
                "cover_url": "https://images.unsplash.com/photo-1524995997946-a1c2e315a42f?auto=format&fit=crop&w=400&q=80",
                "description": "Pulitzer Prize-winning classic examining empathy, justice, and moral courage.",
                "eligible_for_sale": True,
                "sale_price": Decimal("360.00"),
                "copies": [
                    ("80101", CopyStatus.AVAILABLE, "Fiction Wing F-04", "Good", True, Decimal("360.00")),
                    ("80102", CopyStatus.AVAILABLE, "Fiction Wing F-04", "Excellent", True, Decimal("360.00")),
                ],
            },
            {
                "title": "Sapiens: A Brief History of Humankind",
                "author": "Yuval Noah Harari",
                "isbn": "978-0062316110",
                "publisher": "Harper",
                "edition": "1st Edition",
                "category": "General Knowledge",
                "cover_url": "https://images.unsplash.com/photo-1476275466078-4007374efbbe?auto=format&fit=crop&w=400&q=80",
                "description": "Multidisciplinary narrative tracing human history from the Cognitive Revolution to the 21st century.",
                "eligible_for_sale": True,
                "sale_price": Decimal("520.00"),
                "copies": [
                    ("90101", CopyStatus.AVAILABLE, "General Stack G-01", "New", True, Decimal("520.00")),
                    ("90102", CopyStatus.AVAILABLE, "General Stack G-01", "Good", True, Decimal("520.00")),
                ],
            },
            {
                "title": "Atomic Habits",
                "author": "James Clear",
                "isbn": "978-0735211292",
                "publisher": "Avery",
                "edition": "1st Edition",
                "category": "General Knowledge",
                "cover_url": "https://images.unsplash.com/photo-1516979187457-637abb4f9353?auto=format&fit=crop&w=400&q=80",
                "description": "Practical, evidence-based framework for building effective study habits and personal productivity.",
                "eligible_for_sale": True,
                "sale_price": Decimal("440.00"),
                "copies": [
                    ("90201", CopyStatus.AVAILABLE, "General Stack G-02", "Excellent", True, Decimal("440.00")),
                    ("90202", CopyStatus.AVAILABLE, "General Stack G-02", "Good", True, Decimal("440.00")),
                ],
            },
        ]

        copies_by_acc = {}
        for item in books_catalog:
            copy_specs = item.pop("copies")
            book = Book(**item)
            db.add(book)
            db.flush()
            for acc, st_val, shelf, cond, elig, price in copy_specs:
                copy = BookCopy(
                    book_id=book.id,
                    accession_number=acc,
                    status=st_val,
                    shelf_location=shelf,
                    condition=cond,
                    eligible_for_sale=elig,
                    sale_price=price,
                )
                db.add(copy)
                db.flush()
                copies_by_acc[acc] = copy

        # 3. Internally consistent sample reservations & borrows
        # - Aarav (1KT25EC052) has ACTIVE reservation for Harry Potter #10287 (19h remaining)
        res_active = Reservation(
            reservation_code="RES-2026-1001",
            student_id=st1.id,
            book_copy_id=copies_by_acc["10287"].id,
            status=ReservationStatus.ACTIVE,
            reserved_at=now - timedelta(hours=5),
            expires_at=now + timedelta(hours=19),
        )
        # - Historical fulfilled reservation
        res_fulfilled = Reservation(
            reservation_code="RES-2026-0992",
            student_id=st1.id,
            book_copy_id=copies_by_acc["10542"].id,
            status=ReservationStatus.FULFILLED,
            reserved_at=now - timedelta(days=2),
            expires_at=now - timedelta(days=1),
            collected_at=now - timedelta(days=1),
        )
        # - Historical expired reservation
        res_expired = Reservation(
            reservation_code="RES-2026-0980",
            student_id=st3.id,
            book_copy_id=copies_by_acc["50101"].id,
            status=ReservationStatus.EXPIRED,
            reserved_at=now - timedelta(days=9),
            expires_at=now - timedelta(days=8),
        )
        db.add_all([res_active, res_fulfilled, res_expired])
        db.flush()

        # Active borrows:
        # 1. Aarav borrowed Python Programming #10542 (13 days remaining -> ACTIVE, eligible for purchase)
        borrow_1 = BorrowRecord(
            student_id=st1.id,
            book_copy_id=copies_by_acc["10542"].id,
            reservation_id=res_fulfilled.id,
            issued_by_id=librarian_user.id,
            issued_at=now - timedelta(days=1),
            due_date=now + timedelta(days=13),
            status=BorrowStatus.ISSUED,
        )
        # 2. Aarav borrowed Designing Data-Intensive Applications #20202 (2 days remaining -> DUE SOON)
        borrow_2 = BorrowRecord(
            student_id=st1.id,
            book_copy_id=copies_by_acc["20202"].id,
            issued_by_id=librarian_user.id,
            issued_at=now - timedelta(days=12),
            due_date=now + timedelta(days=2),
            status=BorrowStatus.ISSUED,
            reminder_3d_sent=True,
        )
        # 3. Ananya (1KT25CS041) borrowed Harry Potter #10286 (pending purchase request!)
        borrow_3 = BorrowRecord(
            student_id=st2.id,
            book_copy_id=copies_by_acc["10286"].id,
            issued_by_id=librarian_user.id,
            issued_at=now - timedelta(days=6),
            due_date=now + timedelta(days=8),
            status=BorrowStatus.ISSUED,
        )
        # 4. Ananya borrowed CLRS #20103 (ACTIVE, 10 days left)
        borrow_4 = BorrowRecord(
            student_id=st2.id,
            book_copy_id=copies_by_acc["20103"].id,
            issued_by_id=librarian_user.id,
            issued_at=now - timedelta(days=4),
            due_date=now + timedelta(days=10),
            status=BorrowStatus.ISSUED,
        )
        # 5. Rahul (1KT25ME018) borrowed Microelectronic Circuits #30102 (OVERDUE by 3 days)
        borrow_5 = BorrowRecord(
            student_id=st3.id,
            book_copy_id=copies_by_acc["30102"].id,
            issued_by_id=librarian_user.id,
            issued_at=now - timedelta(days=17),
            due_date=now - timedelta(days=3),
            status=BorrowStatus.OVERDUE,
            reminder_3d_sent=True,
            reminder_due_sent=True,
            reminder_overdue_sent=True,
        )
        # Historical returned borrows for realistic analytics
        borrow_hist_1 = BorrowRecord(
            student_id=st1.id,
            book_copy_id=copies_by_acc["30201"].id,
            issued_by_id=librarian_user.id,
            returned_by_id=librarian_user.id,
            issued_at=now - timedelta(days=42),
            due_date=now - timedelta(days=28),
            returned_at=now - timedelta(days=31),
            status=BorrowStatus.RETURNED,
        )
        borrow_hist_2 = BorrowRecord(
            student_id=st2.id,
            book_copy_id=copies_by_acc["10601"].id,
            issued_by_id=librarian_user.id,
            returned_by_id=librarian_user.id,
            issued_at=now - timedelta(days=70),
            due_date=now - timedelta(days=56),
            returned_at=now - timedelta(days=58),
            status=BorrowStatus.RETURNED,
        )
        borrow_hist_3 = BorrowRecord(
            student_id=st3.id,
            book_copy_id=copies_by_acc["50101"].id,
            issued_by_id=librarian_user.id,
            returned_by_id=librarian_user.id,
            issued_at=now - timedelta(days=25),
            due_date=now - timedelta(days=11),
            returned_at=now - timedelta(days=14),
            status=BorrowStatus.RETURNED,
        )
        # Purchased copy: CLRS #20104 sold to Ananya
        borrow_sold = BorrowRecord(
            student_id=st2.id,
            book_copy_id=copies_by_acc["20104"].id,
            issued_by_id=librarian_user.id,
            returned_by_id=librarian_user.id,
            issued_at=now - timedelta(days=35),
            due_date=now - timedelta(days=21),
            returned_at=now - timedelta(days=28),
            status=BorrowStatus.PURCHASED,
        )
        db.add_all(
            [
                borrow_1,
                borrow_2,
                borrow_3,
                borrow_4,
                borrow_5,
                borrow_hist_1,
                borrow_hist_2,
                borrow_hist_3,
                borrow_sold,
            ]
        )
        db.flush()

        # 4. Purchase Requests & Completed Sale
        pr_pending = PurchaseRequest(
            borrow_record_id=borrow_3.id,
            student_id=st2.id,
            book_copy_id=copies_by_acc["10286"].id,
            status=PurchaseRequestStatus.PENDING,
            requested_price=Decimal("450.00"),
            student_note="Requesting to purchase this edition for my literature reading club.",
        )
        pr_approved = PurchaseRequest(
            borrow_record_id=borrow_sold.id,
            student_id=st2.id,
            book_copy_id=copies_by_acc["20104"].id,
            status=PurchaseRequestStatus.APPROVED,
            requested_price=Decimal("1150.00"),
            student_note="Essential algorithms reference for semester coursework.",
            reviewed_by_id=librarian_user.id,
            reviewed_at=now - timedelta(days=28),
            librarian_note="Manual cash/UPI receipt verified at central desk.",
        )
        db.add_all([pr_pending, pr_approved])
        db.flush()

        sale_1 = Sale(
            purchase_request_id=pr_approved.id,
            student_id=st2.id,
            book_copy_id=copies_by_acc["20104"].id,
            processed_by_id=librarian_user.id,
            sale_price=Decimal("1150.00"),
            payment_reference="DEMO-PAY-2026-0041",
            sold_at=now - timedelta(days=28),
        )
        db.add(sale_1)

        # 5. Notifications
        create_notification(
            db,
            user_id=st1_user.id,
            title="Reservation Confirmed",
            message="Reservation RES-2026-1001 for 'Harry Potter and the Philosopher's Stone' (Copy #10287) is active for 24 hours.",
            notification_type=NotificationType.SUCCESS,
        )
        create_notification(
            db,
            user_id=st1_user.id,
            title="Three-Day Return Reminder",
            message="'Designing Data-Intensive Applications' (Copy #20202) is due within 2 days.",
            notification_type=NotificationType.REMINDER,
        )
        create_notification(
            db,
            user_id=st3_user.id,
            title="Book Overdue",
            message="'Microelectronic Circuits' (Copy #30102) is overdue by 3 days. Please return it promptly.",
            notification_type=NotificationType.OVERDUE,
        )
        create_notification(
            db,
            user_id=librarian_user.id,
            title="New Reservation — Pickup Pending",
            message="Aarav Sharma (1KT25EC052) reserved 'Harry Potter and the Philosopher's Stone' (Copy #10287, RES-2026-1001).",
            notification_type=NotificationType.INFO,
        )
        create_notification(
            db,
            user_id=librarian_user.id,
            title="New Purchase Request",
            message="Ananya Rao (1KT25CS041) requested to purchase 'Harry Potter and the Philosopher's Stone' (Copy #10286).",
            notification_type=NotificationType.INFO,
        )
        create_notification(
            db,
            user_id=librarian_user.id,
            title="Book Overdue",
            message="Rahul Verma (1KT25ME018) has an overdue copy: 'Microelectronic Circuits' (Copy #30102).",
            notification_type=NotificationType.OVERDUE,
        )

        log_audit(
            db,
            actor_user_id=admin_user.id,
            action="DEMO_DATABASE_SEEDED",
            entity_type="system",
            entity_id="seed",
            details={"books": len(books_catalog), "copies": len(copies_by_acc), "demo_users": 5},
        )
        db.commit()
        seed_extended_demo_data(db)
    finally:
        db.close()


CATEGORY_LOCATION_MAP = {
    "Programming": ("Main Library", "2", "A", "01"),
    "Computer Science": ("Main Library", "2", "A", "04"),
    "Electronics": ("Main Library", "2", "B", "02"),
    "Mathematics": ("Main Library", "1", "C", "01"),
    "Engineering": ("Engineering Annex", "1", "B", "05"),
    "Physics": ("Science Block", "1", "D", "02"),
    "Science": ("Science Block", "1", "D", "04"),
    "Fiction": ("Main Library", "G", "F", "01"),
    "General Knowledge": ("Main Library", "G", "G", "02"),
}

CONDITION_NORMALIZE = {
    "good": "GOOD",
    "excellent": "GOOD",
    "new": "GOOD",
    "fair": "MINOR_DAMAGE",
    "minor_damage": "MINOR_DAMAGE",
    "damaged": "DAMAGED",
    "maintenance": "MAINTENANCE",
    "under repair": "MAINTENANCE",
}


def format_shelf_location(building: str, floor: str, block: str, rack: str, shelf: str) -> str:
    return f"{building} · Floor {floor} · Block {block} · Rack {rack} · Shelf {shelf}"


def seed_extended_demo_data(db) -> None:
    """Idempotently backfill structured shelf locations, standardized conditions,
    waiting-list demo book, renewal request, suggestions, and condition history."""
    now = utcnow()
    librarian_user = db.query(User).filter(User.role == UserRole.LIBRARIAN).first()
    st1 = db.query(Student).filter(Student.usn == "1KT25EC052").first()
    st2 = db.query(Student).filter(Student.usn == "1KT25CS041").first()
    st3 = db.query(Student).filter(Student.usn == "1KT25ME018").first()

    # 1. Standardize copy conditions & structured shelf locator fields
    all_copies = db.query(BookCopy).all()
    for idx, copy in enumerate(all_copies):
        changed = False
        norm_cond = CONDITION_NORMALIZE.get((copy.condition or "GOOD").strip().lower(), "GOOD")
        if copy.status == CopyStatus.MAINTENANCE:
            norm_cond = "MAINTENANCE"
        if copy.condition != norm_cond:
            copy.condition = norm_cond
            changed = True

        cat = copy.book.category if copy.book else "Programming"
        bldg, flr, blk, base_rack = CATEGORY_LOCATION_MAP.get(cat, ("Main Library", "1", "A", "01"))
        shelf_num = f"{(idx % 5) + 1:02d}"
        if "·" not in (copy.shelf_location or ""):
            copy.building = bldg
            copy.floor = flr
            copy.block = blk
            copy.rack = base_rack
            copy.shelf = shelf_num
            copy.shelf_location = format_shelf_location(bldg, flr, blk, base_rack, shelf_num)
            changed = True
        if changed:
            db.add(copy)
    db.flush()

    # 2. Seed a high-demand unavailable book for immediate Waiting List demo
    wl_book = db.query(Book).filter(Book.isbn == "978-0134494166").first()
    if not wl_book and st2 and st3 and librarian_user:
        wl_book = Book(
            title="Clean Architecture: A Craftsman's Guide to Software Structure",
            author="Robert C. Martin",
            isbn="978-0134494166",
            publisher="Prentice Hall",
            edition="1st Edition",
            category="Programming",
            cover_url="https://images.unsplash.com/photo-1515879218367-8466d910aaa4?auto=format&fit=crop&w=400&q=80",
            description="Universal rules of software architecture, SOLID boundaries, and maintainable system design.",
            eligible_for_sale=True,
            sale_price=Decimal("780.00"),
        )
        db.add(wl_book)
        db.flush()

        wl_copy = BookCopy(
            book_id=wl_book.id,
            accession_number="20901",
            status=CopyStatus.ISSUED,
            building="Main Library",
            floor="2",
            block="A",
            rack="04",
            shelf="03",
            shelf_location=format_shelf_location("Main Library", "2", "A", "04", "03"),
            condition="GOOD",
            eligible_for_sale=True,
            sale_price=Decimal("780.00"),
        )
        db.add(wl_copy)
        db.flush()

        db.add(
            BorrowRecord(
                student_id=st2.id,
                book_copy_id=wl_copy.id,
                issued_by_id=librarian_user.id,
                issued_at=now - timedelta(days=5),
                due_date=now + timedelta(days=9),
                status=BorrowStatus.ISSUED,
            )
        )
        db.add(
            WaitingListEntry(
                book_id=wl_book.id,
                student_id=st3.id,
                status=WaitingListStatus.WAITING,
                created_at=now - timedelta(hours=6),
            )
        )
        db.flush()

    # 3. Seed sample Condition History entries
    if db.query(ConditionHistory).count() == 0 and librarian_user:
        maint_copy = db.query(BookCopy).filter(BookCopy.accession_number == "10544").first()
        hp_copy = db.query(BookCopy).filter(BookCopy.accession_number == "10285").first()
        if maint_copy:
            db.add(
                ConditionHistory(
                    book_copy_id=maint_copy.id,
                    previous_condition="MINOR_DAMAGE",
                    new_condition="MAINTENANCE",
                    notes="Spine rebinding scheduled with library preservation desk.",
                    recorded_by_id=librarian_user.id,
                    created_at=now - timedelta(days=4),
                )
            )
        if hp_copy:
            db.add(
                ConditionHistory(
                    book_copy_id=hp_copy.id,
                    previous_condition=None,
                    new_condition="GOOD",
                    notes="Initial intake inspection passed.",
                    recorded_by_id=librarian_user.id,
                    created_at=now - timedelta(days=30),
                )
            )

    # 4. Seed sample Renewal Request
    if db.query(RenewalRequest).count() == 0 and st1:
        ddia_copy = db.query(BookCopy).filter(BookCopy.accession_number == "20202").first()
        if ddia_copy:
            ddia_borrow = (
                db.query(BorrowRecord)
                .filter(
                    BorrowRecord.student_id == st1.id,
                    BorrowRecord.book_copy_id == ddia_copy.id,
                    BorrowRecord.status.in_([BorrowStatus.ISSUED, BorrowStatus.OVERDUE]),
                )
                .first()
            )
            if ddia_borrow:
                db.add(
                    RenewalRequest(
                        borrow_record_id=ddia_borrow.id,
                        student_id=st1.id,
                        requested_days=7,
                        reason="Need one more week to finish distributed systems seminar notes.",
                        status=RenewalStatus.PENDING,
                        previous_due_date=ddia_borrow.due_date,
                    )
                )

    # 5. Seed sample Book Suggestions
    if db.query(BookSuggestion).count() == 0 and st1 and st2 and librarian_user:
        db.add_all(
            [
                BookSuggestion(
                    student_id=st1.id,
                    title="Making Embedded Systems: Design Patterns for Great Software",
                    author="Elecia White",
                    isbn="978-1098151546",
                    reason="Essential practical handbook for our 3rd semester ECE microcontroller lab.",
                    status=SuggestionStatus.PENDING,
                    created_at=now - timedelta(days=2),
                ),
                BookSuggestion(
                    student_id=st2.id,
                    title="System Design Interview – An Insider's Guide (Vol. 2)",
                    author="Alex Xu, Sahn Lam",
                    isbn="978-1736049112",
                    reason="High demand among CS students preparing for technical internships.",
                    status=SuggestionStatus.APPROVED,
                    reviewed_by_id=librarian_user.id,
                    reviewed_at=now - timedelta(days=1),
                    librarian_note="Approved for Q1 procurement batch (3 copies ordered).",
                    created_at=now - timedelta(days=5),
                ),
            ]
        )

    db.commit()


if __name__ == "__main__":
    seed_database()
    print("LIBRIX demo database ready.")
