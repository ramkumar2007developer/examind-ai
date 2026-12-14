import json
import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from sqlalchemy import desc, func
from sqlalchemy.exc import SQLAlchemyError
from app.db.database import SessionLocal
from app.db.models import (
    ChatMessageRecord,
    ChatSessionRecord,
    DocumentRecord,
    TestRecord,
)
from app.models.schemas import TopicItem
from app.services.text_cleaner import sanitize_extracted_text

logger = logging.getLogger(__name__)


def _serialize_topics(topics: List[Any]) -> str:
    serialized = []
    for item in topics:
        if isinstance(item, TopicItem):
            serialized.append(item.model_dump())
        elif isinstance(item, dict):
            serialized.append(item)
    return sanitize_extracted_text(
        json.dumps(serialized, ensure_ascii=False),
        stage="db_topics_json",
        normalize=False,
    )


def _deserialize_topics(topics_json: str) -> List[TopicItem]:
    try:
        items = json.loads(topics_json or "[]")
        return [TopicItem(**item) for item in items if isinstance(item, dict)]
    except Exception:
        return []


def _doc_to_dict(row: DocumentRecord) -> Dict[str, Any]:
    return {
        "document_id": row.document_id,
        "filename": row.filename,
        "file_type": row.file_type,
        "page_count": row.page_count,
        "char_count": row.char_count,
        "full_text": row.full_text,
        "text_preview": row.text_preview,
        "topics": _deserialize_topics(row.topics_json),
        "chunk_count": row.chunk_count,
    }


def _test_to_dict(row: TestRecord) -> Dict[str, Any]:
    return {
        "test_id": row.test_id,
        "document_id": row.document_id,
        "topic": row.topic,
        "difficulty": row.difficulty,
        "questions": json.loads(row.questions_json or "[]"),
        "score": row.score,
        "total": row.total,
        "percentage": row.percentage,
        "submitted_at": row.submitted_at.isoformat() if row.submitted_at else None,
    }


class DatabaseStore:
    """Persistent store backed by SQLAlchemy (PostgreSQL or SQLite fallback)."""

    def save_document(self, doc_id: str, data: Dict[str, Any]) -> None:
        clean_filename = sanitize_extracted_text(data["filename"], stage="db_filename")
        clean_full_text = sanitize_extracted_text(data["full_text"], stage="db_full_text")
        clean_preview = sanitize_extracted_text(
            data.get("text_preview", ""), stage="db_text_preview"
        )
        topics_json = _serialize_topics(data.get("topics", []))
        clean_char_count = len(clean_full_text)

        with SessionLocal() as db:
            try:
                existing = db.get(DocumentRecord, doc_id)
                if existing:
                    existing.filename = clean_filename
                    existing.file_type = data.get("file_type", "pdf")
                    existing.page_count = data["page_count"]
                    existing.char_count = clean_char_count
                    existing.full_text = clean_full_text
                    existing.text_preview = clean_preview
                    existing.topics_json = topics_json
                    existing.chunk_count = data.get("chunk_count", 0)
                else:
                    db.add(
                        DocumentRecord(
                            document_id=doc_id,
                            filename=clean_filename,
                            file_type=data.get("file_type", "pdf"),
                            page_count=data["page_count"],
                            char_count=clean_char_count,
                            full_text=clean_full_text,
                            text_preview=clean_preview,
                            topics_json=topics_json,
                            chunk_count=data.get("chunk_count", 0),
                        )
                    )
                db.commit()
            except SQLAlchemyError:
                db.rollback()
                logger.exception("Database error saving document '%s'.", doc_id)
                raise

    def get_document(self, doc_id: str) -> Optional[Dict[str, Any]]:
        with SessionLocal() as db:
            row = db.get(DocumentRecord, doc_id)
            return _doc_to_dict(row) if row else None

    def list_documents(self) -> List[Dict[str, Any]]:
        with SessionLocal() as db:
            rows = db.query(DocumentRecord).order_by(desc(DocumentRecord.created_at)).all()
            return [_doc_to_dict(row) for row in rows]

    def delete_document(self, doc_id: str) -> bool:
        with SessionLocal() as db:
            try:
                row = db.get(DocumentRecord, doc_id)
                if not row:
                    return False
                db.delete(row)
                db.commit()
                return True
            except SQLAlchemyError:
                db.rollback()
                logger.exception("Database error deleting document '%s'.", doc_id)
                raise

    def save_test(self, test_id: str, data: Dict[str, Any]) -> None:
        clean_topic = sanitize_extracted_text(data["topic"], stage="db_test_topic")
        questions_json = sanitize_extracted_text(
            json.dumps(data["questions"], ensure_ascii=False),
            stage="db_questions_json",
            normalize=False,
        )
        with SessionLocal() as db:
            try:
                db.add(
                    TestRecord(
                        test_id=test_id,
                        document_id=data["document_id"],
                        topic=clean_topic,
                        difficulty=data["difficulty"],
                        questions_json=questions_json,
                    )
                )
                db.commit()
            except SQLAlchemyError:
                db.rollback()
                logger.exception("Database error saving test '%s'.", test_id)
                raise

    def get_test(self, test_id: str) -> Optional[Dict[str, Any]]:
        with SessionLocal() as db:
            row = db.get(TestRecord, test_id)
            return _test_to_dict(row) if row else None

    def update_test_result(
        self,
        test_id: str,
        score: int,
        total: int,
        percentage: float,
        answers: Optional[Dict[str, int]] = None,
    ) -> None:
        with SessionLocal() as db:
            try:
                row = db.get(TestRecord, test_id)
                if row:
                    row.score = score
                    row.total = total
                    row.percentage = percentage
                    if answers is not None:
                        row.selected_answers_json = json.dumps(answers)
                    row.submitted_at = datetime.now(timezone.utc)
                    db.commit()
            except SQLAlchemyError:
                db.rollback()
                logger.exception("Database error updating test result '%s'.", test_id)
                raise

    def list_test_history(self, limit: Optional[int] = 50) -> List[Dict[str, Any]]:
        with SessionLocal() as db:
            query = (
                db.query(TestRecord, DocumentRecord.filename)
                .outerjoin(
                    DocumentRecord,
                    TestRecord.document_id == DocumentRecord.document_id,
                )
                .filter(TestRecord.score.isnot(None))
                .order_by(desc(TestRecord.submitted_at))
            )
            if limit is not None:
                query = query.limit(limit)
            rows = query.all()
            results = []
            for test_row, doc_filename in rows:
                item = _test_to_dict(test_row)
                item["document_filename"] = doc_filename or ""
                results.append(item)
            return results

    def create_chat_session(self, session_id: str, title: str = "New Study Chat") -> Dict[str, Any]:
        clean_title = sanitize_extracted_text(title.strip() or "New Study Chat", stage="db_chat_title")[:255]
        now = datetime.now(timezone.utc)
        with SessionLocal() as db:
            try:
                rec = ChatSessionRecord(
                    session_id=session_id,
                    title=clean_title,
                    created_at=now,
                    updated_at=now,
                )
                db.add(rec)
                db.commit()
                db.refresh(rec)
                return {
                    "session_id": rec.session_id,
                    "title": rec.title,
                    "message_count": 0,
                    "created_at": rec.created_at.isoformat() if rec.created_at else None,
                    "updated_at": rec.updated_at.isoformat() if rec.updated_at else None,
                }
            except SQLAlchemyError:
                db.rollback()
                logger.exception("Database error creating chat session '%s'.", session_id)
                raise

    def list_chat_sessions(self) -> List[Dict[str, Any]]:
        with SessionLocal() as db:
            counts_subq = (
                db.query(
                    ChatMessageRecord.session_id,
                    func.count(ChatMessageRecord.message_id).label("msg_count"),
                )
                .group_by(ChatMessageRecord.session_id)
                .subquery()
            )
            rows = (
                db.query(ChatSessionRecord, func.coalesce(counts_subq.c.msg_count, 0))
                .outerjoin(
                    counts_subq,
                    ChatSessionRecord.session_id == counts_subq.c.session_id,
                )
                .order_by(desc(ChatSessionRecord.updated_at))
                .all()
            )
            return [
                {
                    "session_id": s.session_id,
                    "title": s.title,
                    "message_count": int(cnt or 0),
                    "created_at": s.created_at.isoformat() if s.created_at else None,
                    "updated_at": s.updated_at.isoformat() if s.updated_at else None,
                }
                for s, cnt in rows
            ]

    def get_chat_session(self, session_id: str) -> Optional[Dict[str, Any]]:
        with SessionLocal() as db:
            rec = db.get(ChatSessionRecord, session_id)
            if not rec:
                return None
            msgs = (
                db.query(ChatMessageRecord)
                .filter(ChatMessageRecord.session_id == session_id)
                .order_by(ChatMessageRecord.created_at.asc())
                .all()
            )
            return {
                "session": {
                    "session_id": rec.session_id,
                    "title": rec.title,
                    "message_count": len(msgs),
                    "created_at": rec.created_at.isoformat() if rec.created_at else None,
                    "updated_at": rec.updated_at.isoformat() if rec.updated_at else None,
                },
                "messages": [
                    {
                        "message_id": m.message_id,
                        "session_id": m.session_id,
                        "role": m.role,
                        "content": m.content,
                        "sources": json.loads(m.sources_json or "[]"),
                        "created_at": m.created_at.isoformat() if m.created_at else None,
                    }
                    for m in msgs
                ],
            }

    def rename_chat_session(self, session_id: str, title: str) -> Optional[Dict[str, Any]]:
        clean_title = sanitize_extracted_text(title.strip(), stage="db_chat_title")[:255]
        if not clean_title:
            return None
        with SessionLocal() as db:
            try:
                rec = db.get(ChatSessionRecord, session_id)
                if not rec:
                    return None
                rec.title = clean_title
                rec.updated_at = datetime.now(timezone.utc)
                db.commit()
                msg_count = (
                    db.query(func.count(ChatMessageRecord.message_id))
                    .filter(ChatMessageRecord.session_id == session_id)
                    .scalar()
                ) or 0
                return {
                    "session_id": rec.session_id,
                    "title": rec.title,
                    "message_count": int(msg_count),
                    "created_at": rec.created_at.isoformat() if rec.created_at else None,
                    "updated_at": rec.updated_at.isoformat() if rec.updated_at else None,
                }
            except SQLAlchemyError:
                db.rollback()
                logger.exception("Database error renaming chat session '%s'.", session_id)
                raise

    def delete_chat_session(self, session_id: str) -> bool:
        with SessionLocal() as db:
            try:
                rec = db.get(ChatSessionRecord, session_id)
                if not rec:
                    return False
                db.delete(rec)
                db.commit()
                return True
            except SQLAlchemyError:
                db.rollback()
                logger.exception("Database error deleting chat session '%s'.", session_id)
                raise

    def add_chat_message(
        self,
        message_id: str,
        session_id: str,
        role: str,
        content: str,
        sources: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        clean_content = sanitize_extracted_text(content, stage="db_chat_message")
        sources_list = [
            sanitize_extracted_text(s, stage="db_chat_source")
            for s in (sources or [])
        ]
        sources_json = sanitize_extracted_text(
            json.dumps(sources_list, ensure_ascii=False),
            stage="db_chat_sources_json",
            normalize=False,
        )
        now = datetime.now(timezone.utc)
        with SessionLocal() as db:
            try:
                session_rec = db.get(ChatSessionRecord, session_id)
                if not session_rec:
                    raise ValueError(f"Chat session '{session_id}' not found.")
                msg_rec = ChatMessageRecord(
                    message_id=message_id,
                    session_id=session_id,
                    role=role,
                    content=clean_content,
                    sources_json=sources_json,
                    created_at=now,
                )
                db.add(msg_rec)
                session_rec.updated_at = now
                db.commit()
                return {
                    "message_id": msg_rec.message_id,
                    "session_id": msg_rec.session_id,
                    "role": msg_rec.role,
                    "content": msg_rec.content,
                    "sources": sources_list,
                    "created_at": msg_rec.created_at.isoformat() if msg_rec.created_at else None,
                }
            except SQLAlchemyError:
                db.rollback()
                logger.exception("Database error adding message to session '%s'.", session_id)
                raise


store = DatabaseStore()
