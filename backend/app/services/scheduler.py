import logging

from apscheduler.schedulers.background import BackgroundScheduler

from app.config import settings
from app.database import SessionLocal
from app.services.extended_service import expire_waiting_list_offers
from app.services.library_service import process_overdue_and_reminders, release_expired_reservations

logger = logging.getLogger("librix.scheduler")
scheduler = BackgroundScheduler(timezone="UTC")


def run_periodic_maintenance() -> None:
    db = SessionLocal()
    try:
        expired = release_expired_reservations(db)
        expired_wl = expire_waiting_list_offers(db)
        overdue_stats = process_overdue_and_reminders(db)
        if expired or expired_wl or overdue_stats["marked_overdue"] or overdue_stats["reminders_sent"]:
            logger.info(
                "Maintenance tick: expired_reservations=%s expired_waitlist_offers=%s marked_overdue=%s reminders_sent=%s",
                expired,
                expired_wl,
                overdue_stats["marked_overdue"],
                overdue_stats["reminders_sent"],
            )
    except Exception:
        logger.exception("Error during scheduled library maintenance")
        db.rollback()
    finally:
        db.close()


def start_scheduler() -> None:
    if not settings.SCHEDULER_ENABLED:
        return
    if not scheduler.running:
        scheduler.add_job(
            run_periodic_maintenance,
            "interval",
            seconds=settings.SCHEDULER_INTERVAL_SECONDS,
            id="librix_maintenance",
            replace_existing=True,
        )
        scheduler.start()
        logger.info("LIBRIX background scheduler started (interval=%ss)", settings.SCHEDULER_INTERVAL_SECONDS)


def stop_scheduler() -> None:
    if scheduler.running:
        scheduler.shutdown(wait=False)
        logger.info("LIBRIX background scheduler stopped")
