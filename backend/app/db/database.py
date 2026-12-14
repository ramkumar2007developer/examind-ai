from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from app.core.config import BASE_DIR, settings


def get_database_url() -> str:
    """Return configured PostgreSQL URL (normalized for psycopg3) or local SQLite fallback."""
    url = settings.DATABASE_URL
    if not url:
        sqlite_path = (BASE_DIR / "examindai.db").resolve()
        return f"sqlite:///{sqlite_path}"
    if url.startswith("postgresql://"):
        return url.replace("postgresql://", "postgresql+psycopg://", 1)
    if url.startswith("postgres://"):
        return url.replace("postgres://", "postgresql+psycopg://", 1)
    return url


DATABASE_URL = get_database_url()
is_sqlite = DATABASE_URL.startswith("sqlite")

engine_kwargs = (
    {"connect_args": {"check_same_thread": False}}
    if is_sqlite
    else {"pool_pre_ping": True}
)

engine = create_engine(DATABASE_URL, **engine_kwargs)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db_backend_name() -> str:
    """Return active database backend type ('sqlite' or 'postgresql')."""
    return "sqlite" if is_sqlite else "postgresql"


def check_db_connection() -> bool:
    """Run a lightweight SELECT 1 check against the configured database."""
    with engine.connect() as conn:
        conn.execute(text("SELECT 1"))
    return True


def init_db() -> None:
    """Create database tables if they do not exist."""
    from app.db import models  # noqa: F401
    Base.metadata.create_all(bind=engine)
