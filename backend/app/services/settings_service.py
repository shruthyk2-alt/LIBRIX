from typing import Dict

from sqlalchemy.orm import Session

from app.config import settings
from app.models import SystemSetting

DEFAULT_SETTINGS: Dict[str, tuple[str, str]] = {
    "library_name": ("LIBRIX Central College Library", "Official library name displayed across the platform"),
    "reservation_hours": (str(settings.DEFAULT_RESERVATION_HOURS), "Duration in hours before an uncollected reservation expires"),
    "borrow_days": (str(settings.DEFAULT_BORROW_DAYS), "Standard loan period in days for issued books"),
    "max_active_reservations": (str(settings.DEFAULT_MAX_ACTIVE_RESERVATIONS), "Maximum simultaneous active reservations per student"),
    "max_active_borrows": (str(settings.DEFAULT_MAX_ACTIVE_BORROWS), "Maximum simultaneous borrowed books per student"),
    "max_renewals_per_borrow": ("2", "Maximum approved renewals allowed per borrowing record"),
    "renewal_extension_days": ("7", "Default number of days added when a book renewal is approved"),
    "waitlist_offer_hours": ("12", "Hours a waiting-list student has to claim an offered copy"),
    "contact_email": ("library@librix.edu", "Support email address shown to students"),
}


def ensure_default_settings(db: Session) -> None:
    existing = {s.key for s in db.query(SystemSetting).all()}
    added = False
    for key, (val, desc) in DEFAULT_SETTINGS.items():
        if key not in existing:
            db.add(SystemSetting(key=key, value=val, description=desc))
            added = True
    if added:
        db.commit()


def get_int_setting(db: Session, key: str, fallback: int) -> int:
    row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
    if not row:
        return fallback
    try:
        return int(row.value)
    except ValueError:
        return fallback
