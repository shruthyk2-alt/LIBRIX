from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import settings
from app.database import Base, SessionLocal, engine
from app.routers import (
    admin,
    auth,
    books,
    borrows,
    dashboard,
    notifications,
    purchases,
    renewals,
    reservations,
    students,
    suggestions,
    waitlist,
)
from app.services.scheduler import start_scheduler, stop_scheduler
from app.services.settings_service import ensure_default_settings
from seed import seed_database


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Ensure schema, settings, and idempotent demo data exist on first startup
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        ensure_default_settings(db)
    finally:
        db.close()

    if settings.ENVIRONMENT != "test":
        seed_database()

    start_scheduler()
    try:
        yield
    finally:
        stop_scheduler()


app = FastAPI(
    title="LIBRIX API",
    description="LIBRIX — Smart Digital Library Management System API",
    version="1.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected internal error occurred. Please try again."},
    )


app.include_router(auth.router)
app.include_router(books.router)
app.include_router(reservations.router)
app.include_router(borrows.router)
app.include_router(purchases.router)
app.include_router(students.router)
app.include_router(notifications.router)
app.include_router(dashboard.router)
app.include_router(admin.router)
app.include_router(waitlist.router)
app.include_router(renewals.router)
app.include_router(suggestions.router)


@app.get("/api/health", tags=["Health"])
def health_check():
    return {
        "status": "ok",
        "service": "LIBRIX API",
        "environment": settings.ENVIRONMENT,
    }
