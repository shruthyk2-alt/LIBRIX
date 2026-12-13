from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent
DEFAULT_SQLITE_URL = f"sqlite:///{(BACKEND_DIR / 'librix.db').as_posix()}"


class Settings(BaseSettings):
    APP_NAME: str = "LIBRIX"
    ENVIRONMENT: str = "development"
    DATABASE_URL: str = DEFAULT_SQLITE_URL

    JWT_SECRET_KEY: str = "librix-dev-secret-change-me-in-production"
    JWT_ALGORITHM: str = "HS256"
    JWT_ACCESS_TOKEN_EXPIRE_MINUTES: int = 720

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    DEFAULT_RESERVATION_HOURS: int = 24
    DEFAULT_BORROW_DAYS: int = 14
    DEFAULT_MAX_ACTIVE_RESERVATIONS: int = 3
    DEFAULT_MAX_ACTIVE_BORROWS: int = 5

    SCHEDULER_ENABLED: bool = True
    SCHEDULER_INTERVAL_SECONDS: int = 60

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def normalized_database_url(self) -> str:
        url = self.DATABASE_URL
        # Render / Heroku sometimes provide postgres:// instead of postgresql+psycopg2://
        if url.startswith("postgres://"):
            return url.replace("postgres://", "postgresql+psycopg2://", 1)
        return url


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
