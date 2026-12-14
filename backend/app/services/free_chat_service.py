from collections import defaultdict, deque
import html
import re
import threading
import time
from typing import Deque, Dict, List, Literal, Tuple
import httpx
from fastapi import HTTPException
from app.models.schemas import ChatMessage, FreeChatResponse
from app.services.gemini_service import generate_text
from app.services.text_cleaner import sanitize_extracted_text

# Lightweight guest abuse protection: 20 requests per 60 seconds per client IP
RATE_LIMIT_MAX_REQUESTS = 20
RATE_LIMIT_WINDOW_SECONDS = 60

_rate_lock = threading.Lock()
_request_timestamps: Dict[str, Deque[float]] = defaultdict(deque)

OFFICIAL_EXAM_PORTALS: List[Dict[str, object]] = [
    {
        "name": "UPSC",
        "url": "https://upsc.gov.in/",
        "keywords": ("upsc", "ias", "ips", "civil service", "nda", "cds", "capf", "ies"),
    },
    {
        "name": "SSC",
        "url": "https://ssc.gov.in/",
        "keywords": ("ssc", "cgl", "chsl", "mts", "gd", "cpo", "stenographer", "je"),
    },
    {
        "name": "Railway (RRB)",
        "url": "https://www.rrbapply.gov.in/",
        "keywords": ("rrb", "railway", "ntpc", "alp", "group d", "technician", "ரயில்வே"),
    },
    {
        "name": "IBPS",
        "url": "https://www.ibps.in/",
        "keywords": ("ibps", "bank", "po", "clerk", "so", "rrb po", "வங்கி"),
    },
    {
        "name": "SBI Careers",
        "url": "https://sbi.bank.in/web/careers/",
        "keywords": ("sbi", "state bank", "sbi po", "sbi clerk"),
    },
    {
        "name": "TNPSC",
        "url": "https://www.tnpsc.gov.in/",
        "keywords": ("tnpsc", "group 1", "group 2", "group 4", "vao", "tamil nadu", "தமிழ்நாடு"),
    },
    {
        "name": "TN TRB",
        "url": "https://www.trb.tn.gov.in/",
        "keywords": ("trb", "tet", "teacher", "pg trb", "tn trb", "ஆசிரியர்"),
    },
    {
        "name": "Indian Army",
        "url": "https://joinindianarmy.nic.in/",
        "keywords": ("army", "agniveer", "indian army", "defence", "ராணுவம்"),
    },
]

_LIVE_FETCH_TRIGGERS = (
    "notification",
    "vacancy",
    "vacancies",
    "latest",
    "current",
    "update",
    "admit card",
    "result",
    "answer key",
    "deadline",
    "last date",
    "apply",
    "date",
    "அறிவிப்பு",
    "காலியிடம்",
    "தேதி",
    "விண்ணப்பிக்க",
    "முடிவு",
)

_PORTAL_CACHE_TTL_SECONDS = 900  # 15 minutes
_portal_cache: Dict[str, Tuple[float, str]] = {}
_TAG_RE = re.compile(r"<[^>]+>")
_SCRIPT_STYLE_RE = re.compile(r"<(script|style|noscript)[^>]*>.*?</\1>", re.IGNORECASE | re.DOTALL)
_WS_RE = re.compile(r"\s+")


def check_guest_rate_limit(client_key: str) -> None:
    """Enforce a sliding-window per-client rate limit for open guest chat."""
    now = time.monotonic()
    cutoff = now - RATE_LIMIT_WINDOW_SECONDS
    key = client_key or "unknown"

    with _rate_lock:
        bucket = _request_timestamps[key]
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= RATE_LIMIT_MAX_REQUESTS:
            raise HTTPException(
                status_code=429,
                detail="Too many requests. Please wait a minute before asking another question.",
            )
        bucket.append(now)


def _select_relevant_portals(question: str) -> List[Dict[str, object]]:
    q_lower = question.lower()
    matched = [
        p for p in OFFICIAL_EXAM_PORTALS
        if any(kw in q_lower for kw in p["keywords"])  # type: ignore[arg-type]
    ]
    if matched:
        return matched[:3]
    # For general notification/update queries without a named authority, sample primary portals
    if any(t in q_lower for t in _LIVE_FETCH_TRIGGERS):
        return OFFICIAL_EXAM_PORTALS[:3]
    return []


def _fetch_official_portal_snippets(question: str) -> str:
    """
    Best-effort live fetch of official government portals when user asks about
    current notifications, vacancies, or application updates.
    Never invents information when portals are unreachable or blocked.
    """
    q_lower = question.lower()
    wants_live = any(t in q_lower for t in _LIVE_FETCH_TRIGGERS)
    portals = _select_relevant_portals(question)
    if not portals or not wants_live:
        return ""

    now = time.monotonic()
    snippets: List[str] = []

    for portal in portals:
        name = str(portal["name"])
        url = str(portal["url"])
        cached = _portal_cache.get(url)
        if cached and (now - cached[0]) < _PORTAL_CACHE_TTL_SECONDS:
            snippets.append(cached[1])
            continue

        try:
            with httpx.Client(timeout=4.0, follow_redirects=True) as client:
                resp = client.get(
                    url,
                    headers={"User-Agent": "ExamMindAI-StudyAssistant/1.0"},
                )
            if resp.status_code == 200 and resp.text:
                body = _SCRIPT_STYLE_RE.sub(" ", resp.text)
                plain = html.unescape(_TAG_RE.sub(" ", body))
                plain = sanitize_extracted_text(_WS_RE.sub(" ", plain).strip(), stage="official_portal")
                entry = f"[{name} — {url}] Live snapshot: {plain[:900]}"
            else:
                entry = f"[{name} — {url}] Live snapshot unavailable (HTTP {resp.status_code})."
        except Exception:
            entry = f"[{name} — {url}] Live portal connection timed out or blocked."

        _portal_cache[url] = (now, entry)
        snippets.append(entry)

    return "\n".join(snippets)


def answer_free_exam_doubt(
    question: str,
    language: Literal["en", "ta"] = "en",
    history: List[ChatMessage] | None = None,
    client_key: str = "guest",
) -> FreeChatResponse:
    """
    Answer general academic doubts & government exam career guidance in English or Tamil
    without accessing any private user documents, test results, or Personal AI Assistant history.
    """
    check_guest_rate_limit(client_key)

    clean_question = sanitize_extracted_text(question, stage="free_chat_question").strip()
    if not clean_question:
        raise HTTPException(status_code=400, detail="Question cannot be empty.")

    recent_history = (history or [])[-8:]
    history_lines = []
    for msg in recent_history:
        role_label = "Student" if msg.role == "user" else "Tutor"
        clean_msg = sanitize_extracted_text(msg.content, stage="free_chat_history")[:800]
        if clean_msg:
            history_lines.append(f"{role_label}: {clean_msg}")
    history_text = "\n".join(history_lines)

    official_list_text = "\n".join(
        f"- {p['name']}: {p['url']}" for p in OFFICIAL_EXAM_PORTALS
    )
    live_portal_context = _fetch_official_portal_snippets(clean_question)

    if language == "ta":
        lang_rules = (
            "- Respond in **simple, clear Tamil (எளிய தமிழ்)** easy for beginners to understand.\n"
            "- Keep key exam names, mathematical formulas, or official portal URLs clearly readable (with English terms in brackets where helpful)."
        )
    else:
        lang_rules = (
            "- Respond in **simple, clear English** easy for beginners and government exam aspirants.\n"
            "- Show step-by-step calculations for Maths/Reasoning, clear facts for Science/GK, and structured bullet points for exam guidance."
        )

    prompt = f"""
You are ExamMind Free AI Exam Doubt Chat & Government Exam Career Guide — an open-access tutor and career mentor.
You help students with BOTH academic doubts AND government/competitive exam career guidance:
1. **Academic & Subject Doubts**: Mathematics, Science, Reasoning, General Knowledge, simple explanations, examples, practice questions, and revision tips.
2. **Exam Finder**: Suggest suitable government/competitive exams based on education level (10th, 12th, Diploma, UG/Graduation, PG).
3. **Eligibility Checker**: Explain educational qualifications, age limits, category age relaxation rules, and physical/other requirements.
4. **Exam Details**: Explain syllabus, subjects, exam pattern, marks, duration, negative marking (if applicable), and selection stages.
5. **Vacancy & Job Details**: Explain job roles, departments, typical posting locations, and officially announced vacancies ONLY when verified.
6. **Application Guidance**: Provide clear step-by-step application instructions and clickable official portal links from the verified list below.
7. **Preparation Guidance**: Suggest study subjects, standard books, previous-year papers, free official resources, and daily study plans.
8. **Exam Updates**: Explain notification dates, deadlines, admit cards, exam dates, answer keys, and results.

Verified Official Websites (use Markdown links like [UPSC](https://upsc.gov.in/) so links are clickable):
{official_list_text}

{f"LIVE OFFICIAL PORTAL CONTEXT:{chr(10)}{live_portal_context}" if live_portal_context else ""}

Strict Accuracy & Privacy Rules:
{lang_rules}
- **NEVER invent** vacancy numbers, exact notification dates, application deadlines, eligibility rules, or unofficial URLs.
- If live dates, exact current vacancies, or latest official notices are NOT verified in the live context above, clearly state that current official dates/vacancies must be checked directly on the official portal link provided.
- Keep this chatbot completely independent: never claim access to personal uploaded documents, personal test scores, or private chat history.

Current Session Conversation History:
{history_text if history_text else "None"}

Student Question:
{clean_question}
""".strip()

    answer = sanitize_extracted_text(generate_text(prompt), stage="free_chat_answer")
    return FreeChatResponse(answer=answer, language=language)
