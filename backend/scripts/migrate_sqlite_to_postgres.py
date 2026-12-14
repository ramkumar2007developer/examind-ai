"""
Safe, idempotent migration script to copy existing records from SQLite (examindai.db)
into PostgreSQL while preserving exact IDs, timestamps, JSON fields, and relationships.
"""
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

# Ensure backend/ is on sys.path when executed directly
BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import settings  # noqa: E402
from app.db.database import get_database_url  # noqa: E402
from app.db.models import DocumentRecord, TestRecord  # noqa: E402


def _parse_dt(value: str | None) -> datetime | None:
    if not value:
        return None
    dt = datetime.fromisoformat(value)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def migrate() -> None:
    sqlite_path = BACKEND_DIR / "examindai.db"
    if not sqlite_path.exists():
        raise FileNotFoundError(f"SQLite source database not found at {sqlite_path}")

    if not settings.DATABASE_URL:
        raise RuntimeError(
            "DATABASE_URL is empty. Set DATABASE_URL=postgresql://postgres:<password>@localhost:5432/examindai in .env"
        )

    pg_url = get_database_url()
    if pg_url.startswith("sqlite"):
        raise RuntimeError("Target DATABASE_URL must point to PostgreSQL, not SQLite.")

    pg_engine = create_engine(pg_url, pool_pre_ping=True)

    sqlite_conn = sqlite3.connect(sqlite_path)
    sqlite_conn.row_factory = sqlite3.Row

    try:
        doc_rows = sqlite_conn.execute("SELECT * FROM documents").fetchall()
        test_rows = sqlite_conn.execute("SELECT * FROM mcq_tests").fetchall()
    finally:
        sqlite_conn.close()

    with Session(pg_engine) as session:
        docs_inserted = 0
        for row in doc_rows:
            if session.get(DocumentRecord, row["document_id"]) is None:
                session.add(
                    DocumentRecord(
                        document_id=row["document_id"],
                        filename=row["filename"],
                        page_count=row["page_count"],
                        char_count=row["char_count"],
                        full_text=row["full_text"],
                        text_preview=row["text_preview"],
                        topics_json=row["topics_json"],
                        chunk_count=row["chunk_count"],
                        created_at=_parse_dt(row["created_at"]) or datetime.now(timezone.utc),
                    )
                )
                docs_inserted += 1

        session.flush()

        tests_inserted = 0
        for row in test_rows:
            if session.get(TestRecord, row["test_id"]) is None:
                session.add(
                    TestRecord(
                        test_id=row["test_id"],
                        document_id=row["document_id"],
                        topic=row["topic"],
                        difficulty=row["difficulty"],
                        questions_json=row["questions_json"],
                        score=row["score"],
                        total=row["total"],
                        percentage=row["percentage"],
                        submitted_at=_parse_dt(row["submitted_at"]),
                        created_at=_parse_dt(row["created_at"]) or datetime.now(timezone.utc),
                    )
                )
                tests_inserted += 1

        session.commit()

        pg_doc_count = session.execute(text("SELECT COUNT(*) FROM documents")).scalar_one()
        pg_test_count = session.execute(text("SELECT COUNT(*) FROM mcq_tests")).scalar_one()

    print(
        f"SQLite source: {len(doc_rows)} documents, {len(test_rows)} tests.\n"
        f"Inserted into PostgreSQL: {docs_inserted} documents, {tests_inserted} tests.\n"
        f"PostgreSQL totals: {pg_doc_count} documents, {pg_test_count} tests."
    )


if __name__ == "__main__":
    migrate()
