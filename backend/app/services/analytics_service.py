from collections import defaultdict
from typing import Dict, List
from app.models.schemas import (
    PerformanceAnalyticsResponse,
    TestHistoryItem,
    TopicPerformanceItem,
)
from app.services.store import store

MIN_QUESTIONS_FOR_MASTERY = 5


def _classify_topic_status(accuracy: float, questions_attempted: int) -> str:
    """Never claim Strong/Average/Weak mastery when attempts are insufficient."""
    if questions_attempted < MIN_QUESTIONS_FOR_MASTERY:
        return "Insufficient Data"
    if accuracy >= 80.0:
        return "Strong"
    if accuracy >= 55.0:
        return "Average"
    return "Weak"


def compute_performance_analytics() -> PerformanceAnalyticsResponse:
    """Aggregate real submitted MCQ test records from PostgreSQL into analytics."""
    all_tests = store.list_test_history(limit=None)

    total_tests = len(all_tests)
    total_questions_attempted = sum(t.get("total") or 0 for t in all_tests)
    correct_answers = sum(t.get("score") or 0 for t in all_tests)
    incorrect_answers = max(0, total_questions_attempted - correct_answers)
    overall_accuracy = (
        round((correct_answers / total_questions_attempted) * 100, 1)
        if total_questions_attempted > 0
        else 0.0
    )

    topic_buckets: Dict[str, dict] = defaultdict(
        lambda: {
            "tests_count": 0,
            "questions_attempted": 0,
            "correct_answers": 0,
            "last_tested_at": None,
        }
    )

    for t in all_tests:
        topic_name = (t.get("topic") or "General").strip()
        bucket = topic_buckets[topic_name]
        bucket["tests_count"] += 1
        bucket["questions_attempted"] += t.get("total") or 0
        bucket["correct_answers"] += t.get("score") or 0
        sub_at = t.get("submitted_at")
        if sub_at and (bucket["last_tested_at"] is None or sub_at > bucket["last_tested_at"]):
            bucket["last_tested_at"] = sub_at

    topic_performance: List[TopicPerformanceItem] = []
    strong_topics: List[str] = []
    average_topics: List[str] = []
    weak_topics: List[str] = []
    insufficient_data_topics: List[str] = []

    for topic_name, stats in topic_buckets.items():
        q_att = stats["questions_attempted"]
        corr = stats["correct_answers"]
        acc = round((corr / q_att) * 100, 1) if q_att > 0 else 0.0
        status = _classify_topic_status(acc, q_att)

        topic_performance.append(
            TopicPerformanceItem(
                topic=topic_name,
                tests_count=stats["tests_count"],
                questions_attempted=q_att,
                correct_answers=corr,
                accuracy=acc,
                status=status,
                last_tested_at=stats["last_tested_at"],
            )
        )

        if status == "Strong":
            strong_topics.append(topic_name)
        elif status == "Average":
            average_topics.append(topic_name)
        elif status == "Weak":
            weak_topics.append(topic_name)
        else:
            insufficient_data_topics.append(topic_name)

    topic_performance.sort(key=lambda item: (-item.questions_attempted, -item.accuracy))

    recent_tests = [
        TestHistoryItem(
            test_id=t["test_id"],
            document_id=t["document_id"],
            document_filename=t.get("document_filename", ""),
            topic=t["topic"],
            difficulty=t["difficulty"],
            score=t["score"],
            total=t["total"],
            percentage=t["percentage"],
            submitted_at=t.get("submitted_at"),
        )
        for t in all_tests[:20]
    ]

    return PerformanceAnalyticsResponse(
        total_tests=total_tests,
        total_questions_attempted=total_questions_attempted,
        correct_answers=correct_answers,
        incorrect_answers=incorrect_answers,
        overall_accuracy=overall_accuracy,
        min_questions_for_mastery=MIN_QUESTIONS_FOR_MASTERY,
        topic_performance=topic_performance,
        strong_topics=strong_topics,
        average_topics=average_topics,
        weak_topics=weak_topics,
        insufficient_data_topics=insufficient_data_topics,
        recent_tests=recent_tests,
    )
