from datetime import date, datetime, timedelta, timezone
import logging
from typing import Any, Dict, List, Optional
import uuid
from sqlalchemy import desc
from sqlalchemy.exc import SQLAlchemyError
from fastapi import HTTPException
from app.db.database import SessionLocal
from app.db.models import RevisionHistoryRecord, RevisionTaskRecord
from app.services.analytics_service import MIN_QUESTIONS_FOR_MASTERY, compute_performance_analytics
from app.services.store import store
from app.services.text_cleaner import sanitize_extracted_text

logger = logging.getLogger(__name__)


def _days_since_iso(iso_str: Optional[str]) -> int:
    if not iso_str:
        return 7
    try:
        dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        delta = datetime.now(timezone.utc) - dt
        return max(0, delta.days)
    except Exception:
        return 7


def _map_mastery_label(status: str) -> str:
    if status == "Weak":
        return "Needs Improvement"
    if status in ("Strong", "Average"):
        return status
    return "Insufficient Data"


def _compute_topic_priority(
    status: str,
    accuracy: float,
    attempts: int,
    last_studied_iso: Optional[str],
    tested: bool,
) -> tuple[str, float, str]:
    """Explainable priority scoring rule for Smart Revision Planner."""
    days_ago = _days_since_iso(last_studied_iso)
    if not tested:
        return (
            "Medium",
            58.0,
            "Extracted document topic not yet tested — schedule an initial practice check.",
        )
    if status == "Weak":
        score = round(92.0 - (accuracy * 0.25) + min(8.0, days_ago * 1.5), 1)
        return (
            "High",
            score,
            f"Needs Improvement ({accuracy}% accuracy across {attempts} attempts; last studied {days_ago}d ago).",
        )
    if status == "Average":
        score = round(68.0 - (accuracy * 0.15) + min(10.0, days_ago * 1.2), 1)
        return (
            "Medium",
            score,
            f"Average mastery ({accuracy}% accuracy across {attempts} attempts; reinforce to reach Strong >=80%).",
        )
    if status == "Insufficient Data":
        return (
            "Medium",
            62.0,
            f"Only {attempts} question(s) attempted (need >= {MIN_QUESTIONS_FOR_MASTERY} attempts to verify mastery).",
        )
    # Strong topic: low priority unless stale > 7 days
    score = round(25.0 + min(25.0, days_ago * 2.0), 1)
    return (
        "Low",
        score,
        f"Strong mastery ({accuracy}% accuracy across {attempts} attempts; spaced review every ~7 days).",
    )


def _find_topic_document_map(docs: List[Dict[str, Any]]) -> Dict[str, tuple[str, str]]:
    """Map normalized topic titles -> (document_id, filename)."""
    mapping: Dict[str, tuple[str, str]] = {}
    for d in docs:
        doc_id = d["document_id"]
        fname = d["filename"]
        for t in d.get("topics") or []:
            title = (getattr(t, "title", "") or "").strip()
            if title:
                mapping.setdefault(title.lower(), (doc_id, fname))
    return mapping


def sync_and_get_revision_plan() -> Dict[str, Any]:
    """Generate/sync explainable daily & weekly revision tasks from real performance & documents."""
    analytics = compute_performance_analytics()
    docs = store.list_documents()
    topic_doc_map = _find_topic_document_map(docs)
    today = date.today()
    today_str = today.isoformat()

    # Build candidate priority list from tested topics + untested document topics
    candidates: List[Dict[str, Any]] = []
    seen_topics = set()

    for tp in analytics.topic_performance:
        key = tp.topic.strip().lower()
        seen_topics.add(key)
        doc_info = topic_doc_map.get(key)
        prio, score, reason = _compute_topic_priority(
            status=tp.status,
            accuracy=tp.accuracy,
            attempts=tp.questions_attempted,
            last_studied_iso=tp.last_tested_at,
            tested=True,
        )
        candidates.append(
            {
                "topic": tp.topic,
                "document_id": doc_info[0] if doc_info else None,
                "priority": prio,
                "score": score,
                "reason": reason,
            }
        )

    for d in docs:
        for t in d.get("topics") or []:
            title = (getattr(t, "title", "") or "").strip()
            if not title or title.lower() in seen_topics:
                continue
            seen_topics.add(title.lower())
            prio, score, reason = _compute_topic_priority(
                status="Insufficient Data",
                accuracy=0.0,
                attempts=0,
                last_studied_iso=None,
                tested=False,
            )
            candidates.append(
                {
                    "topic": title,
                    "document_id": d["document_id"],
                    "priority": prio,
                    "score": score,
                    "reason": reason,
                }
            )

    candidates.sort(key=lambda c: -c["score"])

    now = datetime.now(timezone.utc)
    with SessionLocal() as db:
        try:
            existing_pending = (
                db.query(RevisionTaskRecord)
                .filter(RevisionTaskRecord.status == "pending")
                .all()
            )
            pending_by_topic = {t.topic.strip().lower(): t for t in existing_pending}

            # Refresh priority/reason for existing auto tasks and add missing top candidates across 7 days
            for idx, cand in enumerate(candidates[:10]):
                t_key = cand["topic"].strip().lower()
                if t_key in pending_by_topic:
                    rec = pending_by_topic[t_key]
                    if rec.source_type == "auto":
                        rec.priority = cand["priority"]
                        rec.reason = cand["reason"]
                        if cand["document_id"] and not rec.document_id:
                            rec.document_id = cand["document_id"]
                        rec.updated_at = now
                else:
                    # Spread high-priority to today/tomorrow, medium/low across the 7-day week
                    day_offset = 0 if idx < 2 else min(6, idx // 2)
                    sched_date = (today + timedelta(days=day_offset)).isoformat()
                    db.add(
                        RevisionTaskRecord(
                            task_id=str(uuid.uuid4()),
                            document_id=cand["document_id"],
                            topic=cand["topic"][:255],
                            priority=cand["priority"],
                            scheduled_date=sched_date,
                            status="pending",
                            reason=cand["reason"],
                            source_type="auto",
                            created_at=now,
                            updated_at=now,
                        )
                    )
            db.commit()
        except SQLAlchemyError:
            db.rollback()
            logger.exception("Failed syncing revision tasks.")
            raise

        all_tasks = (
            db.query(RevisionTaskRecord)
            .order_by(RevisionTaskRecord.scheduled_date.asc(), RevisionTaskRecord.created_at.desc())
            .all()
        )
        history_rows = (
            db.query(RevisionHistoryRecord)
            .order_by(desc(RevisionHistoryRecord.completed_at))
            .limit(30)
            .all()
        )

    def _task_dict(r: RevisionTaskRecord) -> Dict[str, Any]:
        return {
            "task_id": r.task_id,
            "document_id": r.document_id,
            "topic": r.topic,
            "priority": r.priority,
            "scheduled_date": r.scheduled_date,
            "status": r.status,
            "reason": r.reason,
            "source_type": r.source_type,
            "completed_at": r.completed_at.isoformat() if r.completed_at else None,
        }

    task_dicts = [_task_dict(r) for r in all_tasks]
    pending_tasks = [t for t in task_dicts if t["status"] == "pending"]
    completed_tasks = [t for t in task_dicts if t["status"] == "completed"]
    daily_tasks = [t for t in pending_tasks if t["scheduled_date"] <= today_str]

    week_dates = [(today + timedelta(days=i)).isoformat() for i in range(7)]
    calendar_days = []
    for d_str in week_dates:
        day_tasks = [t for t in task_dicts if t["scheduled_date"] == d_str]
        calendar_days.append(
            {
                "date": d_str,
                "label": datetime.fromisoformat(d_str).strftime("%a %d %b"),
                "pending_count": sum(1 for t in day_tasks if t["status"] == "pending"),
                "completed_count": sum(1 for t in day_tasks if t["status"] == "completed"),
                "tasks": day_tasks,
            }
        )

    return {
        "daily_tasks": daily_tasks,
        "weekly_tasks": [t for t in task_dicts if t["scheduled_date"] in week_dates],
        "pending_tasks": pending_tasks,
        "completed_tasks": completed_tasks,
        "calendar_days": calendar_days,
        "revision_history": [
            {
                "history_id": h.history_id,
                "task_id": h.task_id,
                "topic": h.topic,
                "action": h.action,
                "notes": h.notes,
                "completed_at": h.completed_at.isoformat() if h.completed_at else None,
            }
            for h in history_rows
        ],
        "algorithm_summary": (
            "Topics are prioritized transparently from your real MCQ accuracy, attempt count, "
            "days since last studied, and untested extracted document topics: Weak (<55%, >=5 attempts) = High, "
            "Average (55-79%) or Insufficient/Untested = Medium, Strong (>=80%) = Low spaced review."
        ),
    }


def create_manual_revision_task(
    topic: str,
    scheduled_date: str,
    priority: str = "Medium",
    document_id: Optional[str] = None,
    reason: str = "",
) -> Dict[str, Any]:
    clean_topic = sanitize_extracted_text(topic, stage="revision_task_topic").strip()
    if not clean_topic:
        raise HTTPException(status_code=400, detail="Topic is required.")
    clean_reason = sanitize_extracted_text(
        reason or "Added manually by student.", stage="revision_task_reason"
    ).strip()

    now = datetime.now(timezone.utc)
    task_id = str(uuid.uuid4())
    with SessionLocal() as db:
        try:
            rec = RevisionTaskRecord(
                task_id=task_id,
                document_id=document_id,
                topic=clean_topic[:255],
                priority=priority if priority in ("High", "Medium", "Low") else "Medium",
                scheduled_date=scheduled_date[:16],
                status="pending",
                reason=clean_reason,
                source_type="manual",
                created_at=now,
                updated_at=now,
            )
            db.add(rec)
            db.commit()
            return {
                "task_id": rec.task_id,
                "document_id": rec.document_id,
                "topic": rec.topic,
                "priority": rec.priority,
                "scheduled_date": rec.scheduled_date,
                "status": rec.status,
                "reason": rec.reason,
                "source_type": rec.source_type,
                "completed_at": None,
            }
        except SQLAlchemyError:
            db.rollback()
            raise


def complete_revision_task(task_id: str, notes: str = "") -> Dict[str, Any]:
    now = datetime.now(timezone.utc)
    clean_notes = sanitize_extracted_text(notes, stage="revision_notes").strip()
    with SessionLocal() as db:
        try:
            rec = db.get(RevisionTaskRecord, task_id)
            if not rec:
                raise HTTPException(status_code=404, detail="Revision task not found.")
            rec.status = "completed"
            rec.completed_at = now
            rec.updated_at = now
            db.add(
                RevisionHistoryRecord(
                    history_id=str(uuid.uuid4()),
                    task_id=rec.task_id,
                    topic=rec.topic,
                    action="Completed Revision",
                    notes=clean_notes or f"Completed {rec.priority}-priority revision for {rec.topic}.",
                    completed_at=now,
                )
            )
            db.commit()
            return {
                "task_id": rec.task_id,
                "document_id": rec.document_id,
                "topic": rec.topic,
                "priority": rec.priority,
                "scheduled_date": rec.scheduled_date,
                "status": rec.status,
                "reason": rec.reason,
                "source_type": rec.source_type,
                "completed_at": rec.completed_at.isoformat() if rec.completed_at else None,
            }
        except HTTPException:
            raise
        except SQLAlchemyError:
            db.rollback()
            raise


def compute_knowledge_mastery_and_readiness() -> Dict[str, Any]:
    """Compute Knowledge Mastery Map and Educational Exam Readiness Estimate from real DB data."""
    analytics = compute_performance_analytics()
    docs = store.list_documents()
    topic_doc_map = _find_topic_document_map(docs)

    with SessionLocal() as db:
        all_tasks = db.query(RevisionTaskRecord).all()
        hist_rows = (
            db.query(RevisionHistoryRecord)
            .order_by(desc(RevisionHistoryRecord.completed_at))
            .all()
        )

    last_revised_by_topic: Dict[str, str] = {}
    for h in hist_rows:
        k = h.topic.strip().lower()
        if k not in last_revised_by_topic and h.completed_at:
            last_revised_by_topic[k] = h.completed_at.isoformat()

    mastery_topics: List[Dict[str, Any]] = []
    seen = set()

    for tp in analytics.topic_performance:
        key = tp.topic.strip().lower()
        seen.add(key)
        doc_info = topic_doc_map.get(key)
        level = _map_mastery_label(tp.status)

        last_revised = last_revised_by_topic.get(key)
        last_studied = max(
            [d for d in (tp.last_tested_at, last_revised) if d],
            default=None,
        )

        # Progress reflects both attempt sufficiency (>=5) and accuracy
        attempt_factor = min(1.0, tp.questions_attempted / MIN_QUESTIONS_FOR_MASTERY)
        progress_percent = round(tp.accuracy * attempt_factor, 1)

        mastery_topics.append(
            {
                "topic": tp.topic,
                "document_id": doc_info[0] if doc_info else None,
                "document_filename": doc_info[1] if doc_info else "",
                "accuracy": tp.accuracy,
                "attempts": tp.questions_attempted,
                "tests_count": tp.tests_count,
                "mastery_level": level,
                "last_studied_at": last_studied,
                "progress_percent": progress_percent,
            }
        )

    # Also include untested extracted document topics as Insufficient Data (0 attempts)
    for d in docs:
        for t in d.get("topics") or []:
            title = (getattr(t, "title", "") or "").strip()
            if not title or title.lower() in seen:
                continue
            seen.add(title.lower())
            key = title.lower()
            mastery_topics.append(
                {
                    "topic": title,
                    "document_id": d["document_id"],
                    "document_filename": d["filename"],
                    "accuracy": 0.0,
                    "attempts": 0,
                    "tests_count": 0,
                    "mastery_level": "Insufficient Data",
                    "last_studied_at": last_revised_by_topic.get(key),
                    "progress_percent": 0.0,
                }
            )

    strong_count = sum(1 for t in mastery_topics if t["mastery_level"] == "Strong")
    average_count = sum(1 for t in mastery_topics if t["mastery_level"] == "Average")
    needs_imp_count = sum(1 for t in mastery_topics if t["mastery_level"] == "Needs Improvement")
    insuff_count = sum(1 for t in mastery_topics if t["mastery_level"] == "Insufficient Data")

    # Exam Readiness Estimate (Educational Practice Indicator Only)
    total_extracted_topics = len(mastery_topics)
    tested_topics_count = sum(1 for t in mastery_topics if t["attempts"] > 0)
    coverage_pct = (
        round((tested_topics_count / total_extracted_topics) * 100, 1)
        if total_extracted_topics > 0
        else 0.0
    )

    recent_slice = analytics.recent_tests[:3]
    recent_perf_pct = (
        round(sum(t.percentage for t in recent_slice) / len(recent_slice), 1)
        if recent_slice
        else 0.0
    )

    total_rev_tasks = len(all_tasks)
    completed_rev_tasks = sum(1 for t in all_tasks if t.status == "completed")
    revision_pct = (
        round((completed_rev_tasks / total_rev_tasks) * 100, 1)
        if total_rev_tasks > 0
        else 0.0
    )

    verified_topics = strong_count + average_count + needs_imp_count
    mastery_ratio_pct = (
        round(((strong_count + 0.6 * average_count) / verified_topics) * 100, 1)
        if verified_topics > 0
        else 0.0
    )

    if analytics.total_tests == 0:
        readiness_score = 0.0
        readiness_band = "Not Yet Assessed"
    else:
        readiness_score = round(
            0.35 * analytics.overall_accuracy
            + 0.20 * coverage_pct
            + 0.20 * recent_perf_pct
            + 0.15 * revision_pct
            + 0.10 * mastery_ratio_pct,
            1,
        )
        if readiness_score >= 75.0:
            readiness_band = "Strong Practice Readiness"
        elif readiness_score >= 50.0:
            readiness_band = "Developing Readiness"
        else:
            readiness_band = "Early Preparation Stage"

    return {
        "min_attempts_for_mastery": MIN_QUESTIONS_FOR_MASTERY,
        "summary": {
            "strong": strong_count,
            "average": average_count,
            "needs_improvement": needs_imp_count,
            "insufficient_data": insuff_count,
        },
        "topics": mastery_topics,
        "readiness": {
            "score": readiness_score,
            "band": readiness_band,
            "components": [
                {"name": "Overall Test Accuracy", "weight_pct": 35, "value_pct": analytics.overall_accuracy},
                {"name": "Topic Coverage", "weight_pct": 20, "value_pct": coverage_pct},
                {"name": "Recent Test Performance (Last 3)", "weight_pct": 20, "value_pct": recent_perf_pct},
                {"name": "Revision Task Completion", "weight_pct": 15, "value_pct": revision_pct},
                {"name": "Verified Topic Mastery", "weight_pct": 10, "value_pct": mastery_ratio_pct},
            ],
            "formula_explanation": (
                "Weighted educational score: 35% Overall Test Accuracy + 20% Topic Coverage + "
                "20% Recent 3-Test Average + 15% Revision Completion + 10% Verified Mastery (>=5 attempts)."
            ),
            "disclaimer": (
                "This is an educational practice-readiness estimate derived from your stored tests "
                "and revision activity. It is not a guaranteed exam score or passing probability."
            ),
        },
    }
