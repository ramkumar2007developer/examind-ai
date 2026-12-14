from datetime import date, datetime, timezone
import hashlib
import html as html_lib
import logging
import re
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote, urljoin
from urllib.robotparser import RobotFileParser
import uuid
import httpx
from sqlalchemy import desc
from sqlalchemy.exc import SQLAlchemyError
from app.db.database import SessionLocal
from app.db.models import (
    ExamSourceRecord,
    ExamUpdateHistoryRecord,
    ExamUpdateRecord,
    SourceCheckLogRecord,
)
from app.services.gemini_service import generate_json
from app.services.text_cleaner import sanitize_extracted_text

logger = logging.getLogger(__name__)

USER_AGENT = "ExamMindAI-OfficialExamTracker/1.0"
SYNC_INTERVAL_HOURS = 6

OFFICIAL_SOURCES = [
    {
        "source_id": "tnpsc",
        "organization": "TNPSC",
        "name": "Tamil Nadu Public Service Commission",
        "base_url": "https://www.tnpsc.gov.in/",
        "notifications_url": "https://www.tnpsc.gov.in/English/Notification.aspx",
        "calendar_url": "https://www.tnpsc.gov.in/DynamicPortals/AnnualPlanner/AnnualPlanner.aspx",
        "syllabus_url": "https://www.tnpsc.gov.in/English/syllabus.html",
        "pyq_url": "https://www.tnpsc.gov.in/previous-questions.html",
    },
    {
        "source_id": "upsc",
        "organization": "UPSC",
        "name": "Union Public Service Commission",
        "base_url": "https://www.upsc.gov.in/",
        "notifications_url": "https://www.upsc.gov.in/exam-notification/",
        "calendar_url": "https://www.upsc.gov.in/examination-calendar/",
        "syllabus_url": "https://www.upsc.gov.in/examinations/syllabus",
        "pyq_url": "https://www.upsc.gov.in/previous-exam-details/",
    },
    {
        "source_id": "ssc",
        "organization": "SSC",
        "name": "Staff Selection Commission",
        "base_url": "https://ssc.gov.in/",
        "notifications_url": "https://ssc.gov.in/api/general-website/portal/notice-boards",
        "calendar_url": "https://ssc.gov.in/api/general-website/portal/records",
        "syllabus_url": "https://ssc.gov.in/",
        "pyq_url": "https://ssc.gov.in/",
    },
    {
        "source_id": "trb",
        "organization": "TRB",
        "name": "Tamil Nadu Teachers Recruitment Board",
        "base_url": "https://www.trb.tn.gov.in/",
        "notifications_url": "https://www.trb.tn.gov.in/notification.php?language=LG-1&status=Active",
        "calendar_url": "https://www.trb.tn.gov.in/annual-planner.php?language=LG-1&status=Active",
        "syllabus_url": "https://www.trb.tn.gov.in/syllabus1.php?language=LG-1&status=Active",
        "pyq_url": "https://www.trb.tn.gov.in/model-paper.php?language=LG-1&status=Active",
    },
]

_TAG_RE = re.compile(r"<[^>]+>")
_WS_RE = re.compile(r"\s+")
_TR_RE = re.compile(r"<tr[^>]*>(.*?)</tr>", re.IGNORECASE | re.DOTALL)
_TD_RE = re.compile(r"<t[dh][^>]*>(.*?)</t[dh]>", re.IGNORECASE | re.DOTALL)
_HREF_RE = re.compile(r'href=["\']([^"\']+)["\']', re.IGNORECASE)
_DATE_DMY_RE = re.compile(r"(\d{2})[/-](\d{2})[/-](\d{4})")
_DATE_YMD_RE = re.compile(r"(\d{4})-(\d{2})-(\d{2})")


def _clean_html_text(fragment: str) -> str:
    txt = html_lib.unescape(_TAG_RE.sub(" ", fragment or ""))
    return sanitize_extracted_text(_WS_RE.sub(" ", txt).strip(), stage="exam_update_html")


def _parse_date_obj(raw: Optional[str]) -> Optional[date]:
    if not raw:
        return None
    m_ymd = _DATE_YMD_RE.search(raw)
    if m_ymd:
        try:
            return date(int(m_ymd.group(1)), int(m_ymd.group(2)), int(m_ymd.group(3)))
        except ValueError:
            pass
    m_dmy = _DATE_DMY_RE.search(raw)
    if m_dmy:
        try:
            return date(int(m_dmy.group(3)), int(m_dmy.group(2)), int(m_dmy.group(1)))
        except ValueError:
            pass
    return None


def _classify_category_deterministic(title: str, default: str = "Notification") -> str:
    t = title.lower()
    if "calendar" in t or "annual planner" in t:
        return "Exam Calendar"
    if "admit card" in t or "hall ticket" in t or "e-admit" in t:
        return "Admit Card"
    if "answer key" in t:
        return "Answer Key"
    if "result" in t or "marks" in t or "final list" in t:
        return "Result"
    if "syllabus" in t or "scheme of examination" in t:
        return "Syllabus"
    if "previous" in t and "question" in t:
        return "PYQ"
    return default


def _compute_verification_status(
    is_tentative: bool,
    has_official_proof: bool,
    application_end_date: Optional[str],
    exam_date: Optional[str],
) -> str:
    if is_tentative:
        # Never mark tentative calendars/planners as Confirmed
        end_d = _parse_date_obj(application_end_date)
        ex_d = _parse_date_obj(exam_date)
        today = date.today()
        if end_d and end_d < today and (ex_d is None or ex_d < today):
            return "Expired"
        return "Tentative"

    today = date.today()
    end_d = _parse_date_obj(application_end_date)
    ex_d = _parse_date_obj(exam_date)
    if (end_d and end_d < today) and (ex_d is None or ex_d < today):
        return "Expired"
    if ex_d and ex_d < today and end_d is None:
        return "Expired"

    return "Confirmed" if has_official_proof else "Unverified"


def _can_fetch_url(client: httpx.Client, base_url: str, target_url: str) -> bool:
    """Respect robots.txt when present; allow when robots.txt is absent or non-restrictive."""
    try:
        robots_url = urljoin(base_url, "/robots.txt")
        r = client.get(robots_url, timeout=5.0)
        if r.status_code == 200 and "user-agent" in r.text.lower():
            rp = RobotFileParser()
            rp.parse(r.text.splitlines())
            return rp.can_fetch(USER_AGENT, target_url)
    except Exception:
        pass
    return True


def _make_dedup_key(organization: str, title: str, url: str) -> str:
    norm = f"{organization.strip().upper()}|{' '.join(title.lower().split())}|{url.strip()}"
    return hashlib.sha256(norm.encode("utf-8")).hexdigest()


def _make_content_hash(item: Dict[str, Any]) -> str:
    payload = "|".join(
        str(item.get(k) or "")
        for k in (
            "exam_name",
            "update_title",
            "important_details",
            "verification_status",
            "application_start_date",
            "application_end_date",
            "exam_date",
            "pdf_url",
        )
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def ensure_official_sources() -> None:
    """Seed or update the 3 permitted official sources (TNPSC, UPSC, SSC) in PostgreSQL."""
    with SessionLocal() as db:
        try:
            for src in OFFICIAL_SOURCES:
                existing = db.get(ExamSourceRecord, src["source_id"])
                if existing:
                    existing.organization = src["organization"]
                    existing.name = src["name"]
                    existing.base_url = src["base_url"]
                    existing.notifications_url = src["notifications_url"]
                    existing.calendar_url = src["calendar_url"]
                    existing.syllabus_url = src["syllabus_url"]
                    existing.pyq_url = src["pyq_url"]
                else:
                    db.add(ExamSourceRecord(**src))
            db.commit()
        except SQLAlchemyError:
            db.rollback()
            logger.exception("Failed seeding official exam sources.")
            raise


def _fetch_tnpsc_updates(client: httpx.Client) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    notif_url = "https://www.tnpsc.gov.in/English/Notification.aspx"
    if not _can_fetch_url(client, "https://www.tnpsc.gov.in/", notif_url):
        return items


def _classify_trb_category(text: str) -> str:
    t = text.lower()
    if "polytechnic" in t:
        return "Polytechnic Lecturer"
    if "assistant professor" in t or "associate professor" in t or "collegiate educational" in t:
        return "Assistant Professor"
    if "post graduate" in t or "pg assistant" in t or "physical director grade" in t or "computer instructor" in t:
        return "PG TRB"
    if "graduate teacher" in t or "bt assistant" in t or "brte" in t or "secondary grade" in t:
        return "UG TRB"
    if "paper - ii" in t or "paper ii" in t or "paper-ii" in t or "paper 2" in t:
        return "TNTET Paper II"
    if "paper - i" in t or "paper i" in t or "paper-i" in t or "paper 1" in t or "tntet" in t or "teacher eligibility test" in t:
        return "TNTET Paper I"
    return "Notification"


def _fetch_trb_updates(client: httpx.Client) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    base = "https://www.trb.tn.gov.in/"
    notif_url = "https://www.trb.tn.gov.in/notification.php?language=LG-1&status=Active"
    planner_url = "https://www.trb.tn.gov.in/annual-planner.php?language=LG-1&status=Active"
    syllabus_url = "https://www.trb.tn.gov.in/syllabus1.php?language=LG-1&status=Active"
    papers_url = "https://www.trb.tn.gov.in/model-paper.php?language=LG-1&status=Active"
    results_url = "https://www.trb.tn.gov.in/result.php?language=LG-1&status=Active"

    # 1. Active Notifications (UG TRB, PG TRB, TNTET, Assistant Professor)
    if _can_fetch_url(client, base, notif_url):
        r = client.get(notif_url)
        r.raise_for_status()
        for tr_html in _TR_RE.findall(r.text):
            cells = _TD_RE.findall(tr_html)
            if len(cells) < 5:
                continue
            sno = _clean_html_text(cells[0])
            if not sno.isdigit():
                continue

            notif_no = _clean_html_text(cells[1])
            exam_name = _clean_html_text(cells[2])
            dates_text = " ".join(_clean_html_text(c) for c in cells[3:])
            found_dates = _DATE_DMY_RE.findall(dates_text)
            formatted_dates = [f"{d}/{m}/{y}" for d, m, y in found_dates]

            app_start = formatted_dates[0] if len(formatted_dates) >= 1 else None
            app_end = formatted_dates[1] if len(formatted_dates) >= 2 else None
            exam_date = formatted_dates[2] if len(formatted_dates) >= 3 else None

            pdf_hrefs = [h for h in _HREF_RE.findall(tr_html) if ".pdf" in h.lower()]
            pdf_url = urljoin(notif_url, pdf_hrefs[0]).replace(" ", "%20") if pdf_hrefs else None

            raw_cat = _classify_trb_category(f"{exam_name} {dates_text}")
            status = _compute_verification_status(
                is_tentative=False,
                has_official_proof=bool(pdf_url or notif_no),
                application_end_date=app_end,
                exam_date=exam_date,
            )

            # For general TNTET notifications covering both Papers I & II, emit clear Paper I & II entries
            is_general_tntet = (
                raw_cat == "TNTET Paper I"
                and "paper - i" not in f"{exam_name} {dates_text}".lower()
                and "paper-i" not in f"{exam_name} {dates_text}".lower()
            )
            cats_to_add = ["TNTET Paper I", "TNTET Paper II"] if is_general_tntet else [raw_cat]

            for cat in cats_to_add:
                extra_note = ""
                if cat == "TNTET Paper I":
                    extra_note = " (Eligibility Exam for Classes 1 to 5 — not direct recruitment)."
                elif cat == "TNTET Paper II":
                    extra_note = " (Eligibility Exam for Classes 6 to 8 — not direct recruitment)."

                title_prefix = f"{cat}: " if is_general_tntet else ""
                title = f"{title_prefix}{exam_name} (Notification {notif_no})" if notif_no else f"{title_prefix}{exam_name}"
                items.append(
                    {
                        "source_id": "trb",
                        "organization": "TRB",
                        "exam_name": exam_name[:480],
                        "update_title": title[:480],
                        "category": cat,
                        "important_details": f"Official TRB Notification {notif_no}.{extra_note} {dates_text}".strip(),
                        "published_date": app_start,
                        "application_start_date": app_start,
                        "application_end_date": app_end,
                        "exam_date": exam_date,
                        "verification_status": status,
                        "official_website_url": notif_url,
                        "pdf_url": pdf_url,
                    }
                )

    # 2. Annual Planner (Tentative)
    if _can_fetch_url(client, base, planner_url):
        rp = client.get(planner_url)
        if rp.status_code == 200:
            planner_pdfs = re.findall(
                r'<a[^>]+href=["\']([^"\']+\.pdf[^"\']*)["\'][^>]*>(.*?)</a>',
                rp.text,
                re.IGNORECASE | re.DOTALL,
            )
            seen_planner = set()
            for href, label_html in planner_pdfs:
                label = _clean_html_text(label_html)
                if "annual planner" not in (label + " " + href).lower():
                    continue
                full_pdf = urljoin(planner_url, href).replace(" ", "%20")
                if full_pdf in seen_planner:
                    continue
                seen_planner.add(full_pdf)
                if "2026" in (label + full_pdf) or "2025" in (label + full_pdf):
                    items.append(
                        {
                            "source_id": "trb",
                            "organization": "TRB",
                            "exam_name": label or "TRB Annual Planner",
                            "update_title": f"TRB {label or 'Annual Planner'} (Tentative Schedule)"[:480],
                            "category": "Exam Calendar",
                            "important_details": "Official TRB Tentative Annual Recruitment Planner PDF.",
                            "published_date": None,
                            "application_start_date": None,
                            "application_end_date": None,
                            "exam_date": None,
                            "verification_status": "Tentative",
                            "official_website_url": planner_url,
                            "pdf_url": full_pdf,
                        }
                    )
                    if len(seen_planner) >= 2:
                        break

    # 3. Official Syllabus Links (PG TRB, Assistant Professor, TNTET Paper I & II)
    if _can_fetch_url(client, base, syllabus_url):
        rs = client.get(syllabus_url)
        if rs.status_code == 200:
            for tr_html in _TR_RE.findall(rs.text):
                txt = _clean_html_text(tr_html)
                cat = _classify_trb_category(txt)
                if cat not in ("PG TRB", "UG TRB", "Assistant Professor", "Polytechnic Lecturer", "TNTET Paper I", "TNTET Paper II"):
                    continue
                links = [urljoin(syllabus_url, h) for h in _HREF_RE.findall(tr_html) if "syllabus_view.php" in h.lower()]
                if not links:
                    continue
                if "tntet" in txt.lower():
                    for tet_cat in ("TNTET Paper I", "TNTET Paper II"):
                        items.append(
                            {
                                "source_id": "trb",
                                "organization": "TRB",
                                "exam_name": f"{tet_cat} Official Syllabus",
                                "update_title": f"{tet_cat} — Official Syllabus ({'Classes 1 to 5' if tet_cat == 'TNTET Paper I' else 'Classes 6 to 8'})",
                                "category": tet_cat,
                                "important_details": f"Official TRB syllabus page for {tet_cat}. TNTET is an eligibility examination, not direct recruitment.",
                                "published_date": None,
                                "application_start_date": None,
                                "application_end_date": None,
                                "exam_date": None,
                                "verification_status": "Confirmed",
                                "official_website_url": links[0],
                                "pdf_url": None,
                            }
                        )
                else:
                    items.append(
                        {
                            "source_id": "trb",
                            "organization": "TRB",
                            "exam_name": f"{cat} Official Syllabus",
                            "update_title": f"{cat} — Subject-wise Official Syllabus",
                            "category": cat,
                            "important_details": f"Official TRB subject-wise syllabus: {txt[:220]}",
                            "published_date": None,
                            "application_start_date": None,
                            "application_end_date": None,
                            "exam_date": None,
                            "verification_status": "Confirmed",
                            "official_website_url": links[0],
                            "pdf_url": None,
                        }
                    )

    # 4. Official Question Papers (PG TRB & Polytechnic Lecturer)
    if _can_fetch_url(client, base, papers_url):
        rm = client.get(papers_url)
        if rm.status_code == 200:
            for tr_html in _TR_RE.findall(rm.text):
                txt = _clean_html_text(tr_html)
                cat = _classify_trb_category(txt)
                if cat not in ("PG TRB", "UG TRB", "Assistant Professor", "Polytechnic Lecturer"):
                    continue
                links = [urljoin(papers_url, h) for h in _HREF_RE.findall(tr_html) if "question_view.php" in h.lower()]
                if links:
                    items.append(
                        {
                            "source_id": "trb",
                            "organization": "TRB",
                            "exam_name": f"{cat} Question Papers",
                            "update_title": f"{cat} — Official Model & Previous-Year Question Papers",
                            "category": cat,
                            "important_details": f"Official TRB question paper archive: {txt[:220]}",
                            "published_date": None,
                            "application_start_date": None,
                            "application_end_date": None,
                            "exam_date": None,
                            "verification_status": "Confirmed",
                            "official_website_url": links[0],
                            "pdf_url": None,
                        }
                    )

    # 5. Recent Results (top 4 from result.php)
    if _can_fetch_url(client, base, results_url):
        rr = client.get(results_url)
        if rr.status_code == 200:
            res_count = 0
            for tr_html in _TR_RE.findall(rr.text):
                cells = _TD_RE.findall(tr_html)
                if len(cells) < 4:
                    continue
                sno = _clean_html_text(cells[0])
                if not sno.isdigit():
                    continue
                notif_no = _clean_html_text(cells[1])
                post_name = _clean_html_text(cells[2])
                cat = _classify_trb_category(post_name)
                pdf_hrefs = [h for h in _HREF_RE.findall(tr_html) if ".pdf" in h.lower()]
                pdf_url = urljoin(results_url, pdf_hrefs[0]).replace(" ", "%20") if pdf_hrefs else None
                items.append(
                    {
                        "source_id": "trb",
                        "organization": "TRB",
                        "exam_name": post_name[:480] or f"TRB Result {notif_no}",
                        "update_title": f"Result: {post_name or notif_no} ({notif_no})"[:480],
                        "category": cat,
                        "important_details": f"Official TRB result update for Notification {notif_no}.",
                        "published_date": None,
                        "application_start_date": None,
                        "application_end_date": None,
                        "exam_date": None,
                        "verification_status": "Confirmed",
                        "official_website_url": results_url,
                        "pdf_url": pdf_url,
                    }
                )
                res_count += 1
                if res_count >= 4:
                    break

    return items

    r = client.get(notif_url)
    r.raise_for_status()

    for tr_html in _TR_RE.findall(r.text):
        cells = _TD_RE.findall(tr_html)
        if len(cells) < 5:
            continue
        sno = _clean_html_text(cells[0])
        if not sno.isdigit():
            continue

        notif_no = _clean_html_text(cells[1])
        post_raw = _clean_html_text(cells[2])
        # Strip inline button labels from post title
        exam_name = re.sub(
            r"\b(APPLY ONLINE|Download Hall Ticket|ADDENDUM_[A-Z0-9]+|CORRIGENDUM)\b",
            "",
            post_raw,
            flags=re.IGNORECASE,
        ).strip()
        exam_name = _WS_RE.sub(" ", exam_name) or post_raw

        # Extract registration dates & exam date from remaining cells
        dates_text = " ".join(_clean_html_text(c) for c in cells[3:])
        found_dates = _DATE_DMY_RE.findall(dates_text)
        formatted_dates = [f"{d}/{m}/{y}" for d, m, y in found_dates]

        pub_date = formatted_dates[0] if len(formatted_dates) >= 1 else None
        app_start = formatted_dates[0] if len(formatted_dates) >= 1 else None
        app_end = formatted_dates[1] if len(formatted_dates) >= 2 else None
        exam_date = formatted_dates[2] if len(formatted_dates) >= 3 else None

        pdf_hrefs = [h for h in _HREF_RE.findall(tr_html) if ".pdf" in h.lower()]
        pdf_url = urljoin(notif_url, pdf_hrefs[0].replace(" ", "%20")) if pdf_hrefs else None

        title = f"{exam_name} (Notification {notif_no})" if notif_no else exam_name
        status = _compute_verification_status(
            is_tentative=False,
            has_official_proof=bool(pdf_url or notif_no),
            application_end_date=app_end,
            exam_date=exam_date,
        )
        items.append(
            {
                "source_id": "tnpsc",
                "organization": "TNPSC",
                "exam_name": exam_name[:480],
                "update_title": title[:480],
                "category": _classify_category_deterministic(title, "Notification"),
                "important_details": f"Official TNPSC Notification {notif_no}. {dates_text}".strip(),
                "published_date": pub_date,
                "application_start_date": app_start,
                "application_end_date": app_end,
                "exam_date": exam_date,
                "verification_status": status,
                "official_website_url": notif_url,
                "pdf_url": pdf_url,
            }
        )
        if len(items) >= 15:
            break

    # Add official TNPSC Annual Planner (Tentative), Syllabus & PYQ portal entries
    items.extend(
        [
            {
                "source_id": "tnpsc",
                "organization": "TNPSC",
                "exam_name": "TNPSC Annual Planner",
                "update_title": "TNPSC Annual Examination Planner (Official Tentative Schedule)",
                "category": "Exam Calendar",
                "important_details": "Official TNPSC Annual Planner portal listing tentative upcoming recruitment schedules.",
                "published_date": None,
                "application_start_date": None,
                "application_end_date": None,
                "exam_date": None,
                "verification_status": "Tentative",
                "official_website_url": "https://www.tnpsc.gov.in/DynamicPortals/AnnualPlanner/AnnualPlanner.aspx",
                "pdf_url": None,
            },
            {
                "source_id": "tnpsc",
                "organization": "TNPSC",
                "exam_name": "TNPSC Official Syllabus",
                "update_title": "TNPSC Official Examination Syllabus & Scheme Updates",
                "category": "Syllabus",
                "important_details": "Official TNPSC syllabus and scheme of examination portal for Group I, II, IV and technical services.",
                "published_date": None,
                "application_start_date": None,
                "application_end_date": None,
                "exam_date": None,
                "verification_status": "Confirmed",
                "official_website_url": "https://www.tnpsc.gov.in/English/syllabus.html",
                "pdf_url": None,
            },
            {
                "source_id": "tnpsc",
                "organization": "TNPSC",
                "exam_name": "TNPSC Previous-Year Question Papers",
                "update_title": "TNPSC Official Previous-Year Question Papers & Answer Keys",
                "category": "PYQ",
                "important_details": "Official TNPSC archive of previous-year examination question papers.",
                "published_date": None,
                "application_start_date": None,
                "application_end_date": None,
                "exam_date": None,
                "verification_status": "Confirmed",
                "official_website_url": "https://www.tnpsc.gov.in/previous-questions.html",
                "pdf_url": None,
            },
        ]
    )
    return items


def _classify_trb_category(text: str) -> str:
    t = text.lower()
    if "polytechnic" in t:
        return "Polytechnic Lecturer"
    if "assistant professor" in t or "associate professor" in t or "collegiate educational" in t:
        return "Assistant Professor"
    if "post graduate" in t or "pg assistant" in t or "physical director grade" in t or "computer instructor" in t:
        return "PG TRB"
    if "graduate teacher" in t or "bt assistant" in t or "brte" in t or "secondary grade" in t:
        return "UG TRB"
    if "paper - ii" in t or "paper ii" in t or "paper-ii" in t or "paper 2" in t:
        return "TNTET Paper II"
    if "paper - i" in t or "paper i" in t or "paper-i" in t or "paper 1" in t or "tntet" in t or "teacher eligibility test" in t:
        return "TNTET Paper I"
    return "Notification"


def _fetch_trb_updates(client: httpx.Client) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    base = "https://www.trb.tn.gov.in/"
    notif_url = "https://www.trb.tn.gov.in/notification.php?language=LG-1&status=Active"
    planner_url = "https://www.trb.tn.gov.in/annual-planner.php?language=LG-1&status=Active"
    syllabus_url = "https://www.trb.tn.gov.in/syllabus1.php?language=LG-1&status=Active"
    papers_url = "https://www.trb.tn.gov.in/model-paper.php?language=LG-1&status=Active"
    results_url = "https://www.trb.tn.gov.in/result.php?language=LG-1&status=Active"

    # 1. Active Notifications (UG TRB, PG TRB, TNTET, Assistant Professor)
    if _can_fetch_url(client, base, notif_url):
        r = client.get(notif_url)
        r.raise_for_status()
        for tr_html in _TR_RE.findall(r.text):
            cells = _TD_RE.findall(tr_html)
            if len(cells) < 5:
                continue
            sno = _clean_html_text(cells[0])
            if not sno.isdigit():
                continue

            notif_no = _clean_html_text(cells[1])
            exam_name = _clean_html_text(cells[2])
            dates_text = " ".join(_clean_html_text(c) for c in cells[3:])
            found_dates = _DATE_DMY_RE.findall(dates_text)
            formatted_dates = [f"{d}/{m}/{y}" for d, m, y in found_dates]

            app_start = formatted_dates[0] if len(formatted_dates) >= 1 else None
            app_end = formatted_dates[1] if len(formatted_dates) >= 2 else None
            exam_date = formatted_dates[2] if len(formatted_dates) >= 3 else None

            pdf_hrefs = [h for h in _HREF_RE.findall(tr_html) if ".pdf" in h.lower()]
            pdf_url = urljoin(notif_url, pdf_hrefs[0]).replace(" ", "%20") if pdf_hrefs else None

            raw_cat = _classify_trb_category(f"{exam_name} {dates_text}")
            status = _compute_verification_status(
                is_tentative=False,
                has_official_proof=bool(pdf_url or notif_no),
                application_end_date=app_end,
                exam_date=exam_date,
            )

            # For general TNTET notifications covering both Papers I & II, emit clear Paper I & II entries
            is_general_tntet = (
                raw_cat == "TNTET Paper I"
                and "paper - i" not in f"{exam_name} {dates_text}".lower()
                and "paper-i" not in f"{exam_name} {dates_text}".lower()
            )
            cats_to_add = ["TNTET Paper I", "TNTET Paper II"] if is_general_tntet else [raw_cat]

            for cat in cats_to_add:
                extra_note = ""
                if cat == "TNTET Paper I":
                    extra_note = " (Eligibility Exam for Classes 1 to 5 — not direct recruitment)."
                elif cat == "TNTET Paper II":
                    extra_note = " (Eligibility Exam for Classes 6 to 8 — not direct recruitment)."

                title_prefix = f"{cat}: " if is_general_tntet else ""
                title = f"{title_prefix}{exam_name} (Notification {notif_no})" if notif_no else f"{title_prefix}{exam_name}"
                items.append(
                    {
                        "source_id": "trb",
                        "organization": "TRB",
                        "exam_name": exam_name[:480],
                        "update_title": title[:480],
                        "category": cat,
                        "important_details": f"Official TRB Notification {notif_no}.{extra_note} {dates_text}".strip(),
                        "published_date": app_start,
                        "application_start_date": app_start,
                        "application_end_date": app_end,
                        "exam_date": exam_date,
                        "verification_status": status,
                        "official_website_url": notif_url,
                        "pdf_url": pdf_url,
                    }
                )

    # 2. Annual Planner (Tentative)
    if _can_fetch_url(client, base, planner_url):
        rp = client.get(planner_url)
        if rp.status_code == 200:
            planner_pdfs = re.findall(
                r'<a[^>]+href=["\']([^"\']+\.pdf[^"\']*)["\'][^>]*>(.*?)</a>',
                rp.text,
                re.IGNORECASE | re.DOTALL,
            )
            seen_planner = set()
            for href, label_html in planner_pdfs:
                label = _clean_html_text(label_html)
                if "annual planner" not in (label + " " + href).lower():
                    continue
                full_pdf = urljoin(planner_url, href).replace(" ", "%20")
                if full_pdf in seen_planner:
                    continue
                seen_planner.add(full_pdf)
                if "2026" in (label + full_pdf) or "2025" in (label + full_pdf):
                    items.append(
                        {
                            "source_id": "trb",
                            "organization": "TRB",
                            "exam_name": label or "TRB Annual Planner",
                            "update_title": f"TRB {label or 'Annual Planner'} (Tentative Schedule)"[:480],
                            "category": "Exam Calendar",
                            "important_details": "Official TRB Tentative Annual Recruitment Planner PDF.",
                            "published_date": None,
                            "application_start_date": None,
                            "application_end_date": None,
                            "exam_date": None,
                            "verification_status": "Tentative",
                            "official_website_url": planner_url,
                            "pdf_url": full_pdf,
                        }
                    )
                    if len(seen_planner) >= 2:
                        break

    # 3. Official Syllabus Links (PG TRB, Assistant Professor, TNTET Paper I & II)
    if _can_fetch_url(client, base, syllabus_url):
        rs = client.get(syllabus_url)
        if rs.status_code == 200:
            for tr_html in _TR_RE.findall(rs.text):
                txt = _clean_html_text(tr_html)
                cat = _classify_trb_category(txt)
                if cat not in ("PG TRB", "UG TRB", "Assistant Professor", "Polytechnic Lecturer", "TNTET Paper I", "TNTET Paper II"):
                    continue
                links = [urljoin(syllabus_url, h) for h in _HREF_RE.findall(tr_html) if "syllabus_view.php" in h.lower()]
                if not links:
                    continue
                if "tntet" in txt.lower():
                    for tet_cat in ("TNTET Paper I", "TNTET Paper II"):
                        items.append(
                            {
                                "source_id": "trb",
                                "organization": "TRB",
                                "exam_name": f"{tet_cat} Official Syllabus",
                                "update_title": f"{tet_cat} — Official Syllabus ({'Classes 1 to 5' if tet_cat == 'TNTET Paper I' else 'Classes 6 to 8'})",
                                "category": tet_cat,
                                "important_details": f"Official TRB syllabus page for {tet_cat}. TNTET is an eligibility examination, not direct recruitment.",
                                "published_date": None,
                                "application_start_date": None,
                                "application_end_date": None,
                                "exam_date": None,
                                "verification_status": "Confirmed",
                                "official_website_url": links[0],
                                "pdf_url": None,
                            }
                        )
                else:
                    items.append(
                        {
                            "source_id": "trb",
                            "organization": "TRB",
                            "exam_name": f"{cat} Official Syllabus",
                            "update_title": f"{cat} — Subject-wise Official Syllabus",
                            "category": cat,
                            "important_details": f"Official TRB subject-wise syllabus: {txt[:220]}",
                            "published_date": None,
                            "application_start_date": None,
                            "application_end_date": None,
                            "exam_date": None,
                            "verification_status": "Confirmed",
                            "official_website_url": links[0],
                            "pdf_url": None,
                        }
                    )

    # 4. Official Question Papers (PG TRB & Polytechnic Lecturer)
    if _can_fetch_url(client, base, papers_url):
        rm = client.get(papers_url)
        if rm.status_code == 200:
            for tr_html in _TR_RE.findall(rm.text):
                txt = _clean_html_text(tr_html)
                cat = _classify_trb_category(txt)
                if cat not in ("PG TRB", "UG TRB", "Assistant Professor", "Polytechnic Lecturer"):
                    continue
                links = [urljoin(papers_url, h) for h in _HREF_RE.findall(tr_html) if "question_view.php" in h.lower()]
                if links:
                    items.append(
                        {
                            "source_id": "trb",
                            "organization": "TRB",
                            "exam_name": f"{cat} Question Papers",
                            "update_title": f"{cat} — Official Model & Previous-Year Question Papers",
                            "category": cat,
                            "important_details": f"Official TRB question paper archive: {txt[:220]}",
                            "published_date": None,
                            "application_start_date": None,
                            "application_end_date": None,
                            "exam_date": None,
                            "verification_status": "Confirmed",
                            "official_website_url": links[0],
                            "pdf_url": None,
                        }
                    )

    # 5. Recent Results (top 4 from result.php)
    if _can_fetch_url(client, base, results_url):
        rr = client.get(results_url)
        if rr.status_code == 200:
            res_count = 0
            for tr_html in _TR_RE.findall(rr.text):
                cells = _TD_RE.findall(tr_html)
                if len(cells) < 4:
                    continue
                sno = _clean_html_text(cells[0])
                if not sno.isdigit():
                    continue
                notif_no = _clean_html_text(cells[1])
                post_name = _clean_html_text(cells[2])
                cat = _classify_trb_category(post_name)
                pdf_hrefs = [h for h in _HREF_RE.findall(tr_html) if ".pdf" in h.lower()]
                pdf_url = urljoin(results_url, pdf_hrefs[0]).replace(" ", "%20") if pdf_hrefs else None
                items.append(
                    {
                        "source_id": "trb",
                        "organization": "TRB",
                        "exam_name": post_name[:480] or f"TRB Result {notif_no}",
                        "update_title": f"Result: {post_name or notif_no} ({notif_no})"[:480],
                        "category": cat,
                        "important_details": f"Official TRB result update for Notification {notif_no}.",
                        "published_date": None,
                        "application_start_date": None,
                        "application_end_date": None,
                        "exam_date": None,
                        "verification_status": "Confirmed",
                        "official_website_url": results_url,
                        "pdf_url": pdf_url,
                    }
                )
                res_count += 1
                if res_count >= 4:
                    break

    return items


def _fetch_upsc_updates(client: httpx.Client) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    notif_url = "https://www.upsc.gov.in/exam-notification/"
    cal_url = "https://www.upsc.gov.in/examination-calendar/"

    if _can_fetch_url(client, "https://www.upsc.gov.in/", notif_url):
        r = client.get(notif_url)
        r.raise_for_status()
        # Map filename -> full https://www.upsc.gov.in/uploads/... URL embedded in RSC script
        pdf_full_urls = {
            u.rsplit("/", 1)[-1]: u
            for u in re.findall(r"https://www\.upsc\.gov\.in/uploads/[^\s\"'\\]+\.pdf", r.text)
        }

        for tr_html in _TR_RE.findall(r.text):
            cells = _TD_RE.findall(tr_html)
            if len(cells) < 5:
                continue
            exam_name = _clean_html_text(cells[0])
            if not exam_name or exam_name.lower().startswith("name of examination"):
                continue

            notif_date = _clean_html_text(cells[1]) or None
            exam_date = _clean_html_text(cells[2]) or None
            duration = _clean_html_text(cells[3])
            last_date = _clean_html_text(cells[4]) or None

            title_match = re.search(r'title="([^"]+\.pdf)"', tr_html)
            pdf_name = title_match.group(1) if title_match else None
            pdf_url = pdf_full_urls.get(pdf_name) if pdf_name else None

            status = _compute_verification_status(
                is_tentative=False,
                has_official_proof=bool(pdf_url or notif_date),
                application_end_date=last_date,
                exam_date=exam_date,
            )
            details_parts = []
            if duration:
                details_parts.append(f"Duration: {duration}")
            if last_date:
                details_parts.append(f"Last Date to Apply: {last_date}")
            if exam_date:
                details_parts.append(f"Exam Date: {exam_date}")

            items.append(
                {
                    "source_id": "upsc",
                    "organization": "UPSC",
                    "exam_name": exam_name[:480],
                    "update_title": f"{exam_name} — Official Notification"[:480],
                    "category": "Notification",
                    "important_details": " | ".join(details_parts) or "Official UPSC Examination Notification.",
                    "published_date": notif_date,
                    "application_start_date": notif_date,
                    "application_end_date": last_date,
                    "exam_date": exam_date,
                    "verification_status": status,
                    "official_website_url": notif_url,
                    "pdf_url": pdf_url,
                }
            )
            if len(items) >= 15:
                break

    if _can_fetch_url(client, "https://www.upsc.gov.in/", cal_url):
        rc = client.get(cal_url)
        if rc.status_code == 200:
            cal_pdfs = {
                u.rsplit("/", 1)[-1]: u
                for u in re.findall(r"https://www\.upsc\.gov\.in/uploads/[^\s\"'\\]+\.pdf", rc.text)
            }
            for pdf_name, pdf_url in list(cal_pdfs.items())[:4]:
                clean_title = pdf_name.replace(".pdf", "").replace("-", " ")
                items.append(
                    {
                        "source_id": "upsc",
                        "organization": "UPSC",
                        "exam_name": f"UPSC {clean_title}"[:480],
                        "update_title": f"UPSC Examination Calendar ({clean_title})"[:480],
                        "category": "Exam Calendar",
                        "important_details": "Official UPSC Tentative Examination Calendar PDF.",
                        "published_date": None,
                        "application_start_date": None,
                        "application_end_date": None,
                        "exam_date": None,
                        "verification_status": "Tentative",
                        "official_website_url": cal_url,
                        "pdf_url": pdf_url,
                    }
                )

    return items


def _classify_trb_category(text: str) -> str:
    t = text.lower()
    if "polytechnic" in t:
        return "Polytechnic Lecturer"
    if "assistant professor" in t or "associate professor" in t or "collegiate educational" in t:
        return "Assistant Professor"
    if "post graduate" in t or "pg assistant" in t or "physical director grade" in t or "computer instructor" in t:
        return "PG TRB"
    if "graduate teacher" in t or "bt assistant" in t or "brte" in t or "secondary grade" in t:
        return "UG TRB"
    if "paper - ii" in t or "paper ii" in t or "paper-ii" in t or "paper 2" in t:
        return "TNTET Paper II"
    if "paper - i" in t or "paper i" in t or "paper-i" in t or "paper 1" in t or "tntet" in t or "teacher eligibility test" in t:
        return "TNTET Paper I"
    return "Notification"


def _fetch_trb_updates(client: httpx.Client) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    base = "https://www.trb.tn.gov.in/"
    notif_url = "https://www.trb.tn.gov.in/notification.php?language=LG-1&status=Active"
    planner_url = "https://www.trb.tn.gov.in/annual-planner.php?language=LG-1&status=Active"
    syllabus_url = "https://www.trb.tn.gov.in/syllabus1.php?language=LG-1&status=Active"
    papers_url = "https://www.trb.tn.gov.in/model-paper.php?language=LG-1&status=Active"
    results_url = "https://www.trb.tn.gov.in/result.php?language=LG-1&status=Active"

    # 1. Active Notifications (UG TRB, PG TRB, TNTET, Assistant Professor)
    if _can_fetch_url(client, base, notif_url):
        r = client.get(notif_url)
        r.raise_for_status()
        for tr_html in _TR_RE.findall(r.text):
            cells = _TD_RE.findall(tr_html)
            if len(cells) < 5:
                continue
            sno = _clean_html_text(cells[0])
            if not sno.isdigit():
                continue

            notif_no = _clean_html_text(cells[1])
            exam_name = _clean_html_text(cells[2])
            dates_text = " ".join(_clean_html_text(c) for c in cells[3:])
            found_dates = _DATE_DMY_RE.findall(dates_text)
            formatted_dates = [f"{d}/{m}/{y}" for d, m, y in found_dates]

            app_start = formatted_dates[0] if len(formatted_dates) >= 1 else None
            app_end = formatted_dates[1] if len(formatted_dates) >= 2 else None
            exam_date = formatted_dates[2] if len(formatted_dates) >= 3 else None

            pdf_hrefs = [h for h in _HREF_RE.findall(tr_html) if ".pdf" in h.lower()]
            pdf_url = urljoin(notif_url, pdf_hrefs[0]).replace(" ", "%20") if pdf_hrefs else None

            raw_cat = _classify_trb_category(f"{exam_name} {dates_text}")
            status = _compute_verification_status(
                is_tentative=False,
                has_official_proof=bool(pdf_url or notif_no),
                application_end_date=app_end,
                exam_date=exam_date,
            )

            # For general TNTET notifications covering both Papers I & II, emit clear Paper I & II entries
            is_general_tntet = (
                raw_cat == "TNTET Paper I"
                and "paper - i" not in f"{exam_name} {dates_text}".lower()
                and "paper-i" not in f"{exam_name} {dates_text}".lower()
            )
            cats_to_add = ["TNTET Paper I", "TNTET Paper II"] if is_general_tntet else [raw_cat]

            for cat in cats_to_add:
                extra_note = ""
                if cat == "TNTET Paper I":
                    extra_note = " (Eligibility Exam for Classes 1 to 5 — not direct recruitment)."
                elif cat == "TNTET Paper II":
                    extra_note = " (Eligibility Exam for Classes 6 to 8 — not direct recruitment)."

                title_prefix = f"{cat}: " if is_general_tntet else ""
                title = f"{title_prefix}{exam_name} (Notification {notif_no})" if notif_no else f"{title_prefix}{exam_name}"
                items.append(
                    {
                        "source_id": "trb",
                        "organization": "TRB",
                        "exam_name": exam_name[:480],
                        "update_title": title[:480],
                        "category": cat,
                        "important_details": f"Official TRB Notification {notif_no}.{extra_note} {dates_text}".strip(),
                        "published_date": app_start,
                        "application_start_date": app_start,
                        "application_end_date": app_end,
                        "exam_date": exam_date,
                        "verification_status": status,
                        "official_website_url": notif_url,
                        "pdf_url": pdf_url,
                    }
                )

    # 2. Annual Planner (Tentative)
    if _can_fetch_url(client, base, planner_url):
        rp = client.get(planner_url)
        if rp.status_code == 200:
            planner_pdfs = re.findall(
                r'<a[^>]+href=["\']([^"\']+\.pdf[^"\']*)["\'][^>]*>(.*?)</a>',
                rp.text,
                re.IGNORECASE | re.DOTALL,
            )
            seen_planner = set()
            for href, label_html in planner_pdfs:
                label = _clean_html_text(label_html)
                if "annual planner" not in (label + " " + href).lower():
                    continue
                full_pdf = urljoin(planner_url, href).replace(" ", "%20")
                if full_pdf in seen_planner:
                    continue
                seen_planner.add(full_pdf)
                if "2026" in (label + full_pdf) or "2025" in (label + full_pdf):
                    items.append(
                        {
                            "source_id": "trb",
                            "organization": "TRB",
                            "exam_name": label or "TRB Annual Planner",
                            "update_title": f"TRB {label or 'Annual Planner'} (Tentative Schedule)"[:480],
                            "category": "Exam Calendar",
                            "important_details": "Official TRB Tentative Annual Recruitment Planner PDF.",
                            "published_date": None,
                            "application_start_date": None,
                            "application_end_date": None,
                            "exam_date": None,
                            "verification_status": "Tentative",
                            "official_website_url": planner_url,
                            "pdf_url": full_pdf,
                        }
                    )
                    if len(seen_planner) >= 2:
                        break

    # 3. Official Syllabus Links (PG TRB, Assistant Professor, TNTET Paper I & II)
    if _can_fetch_url(client, base, syllabus_url):
        rs = client.get(syllabus_url)
        if rs.status_code == 200:
            for tr_html in _TR_RE.findall(rs.text):
                txt = _clean_html_text(tr_html)
                cat = _classify_trb_category(txt)
                if cat not in ("PG TRB", "UG TRB", "Assistant Professor", "Polytechnic Lecturer", "TNTET Paper I", "TNTET Paper II"):
                    continue
                links = [urljoin(syllabus_url, h) for h in _HREF_RE.findall(tr_html) if "syllabus_view.php" in h.lower()]
                if not links:
                    continue
                if "tntet" in txt.lower():
                    for tet_cat in ("TNTET Paper I", "TNTET Paper II"):
                        items.append(
                            {
                                "source_id": "trb",
                                "organization": "TRB",
                                "exam_name": f"{tet_cat} Official Syllabus",
                                "update_title": f"{tet_cat} — Official Syllabus ({'Classes 1 to 5' if tet_cat == 'TNTET Paper I' else 'Classes 6 to 8'})",
                                "category": tet_cat,
                                "important_details": f"Official TRB syllabus page for {tet_cat}. TNTET is an eligibility examination, not direct recruitment.",
                                "published_date": None,
                                "application_start_date": None,
                                "application_end_date": None,
                                "exam_date": None,
                                "verification_status": "Confirmed",
                                "official_website_url": links[0],
                                "pdf_url": None,
                            }
                        )
                else:
                    items.append(
                        {
                            "source_id": "trb",
                            "organization": "TRB",
                            "exam_name": f"{cat} Official Syllabus",
                            "update_title": f"{cat} — Subject-wise Official Syllabus",
                            "category": cat,
                            "important_details": f"Official TRB subject-wise syllabus: {txt[:220]}",
                            "published_date": None,
                            "application_start_date": None,
                            "application_end_date": None,
                            "exam_date": None,
                            "verification_status": "Confirmed",
                            "official_website_url": links[0],
                            "pdf_url": None,
                        }
                    )

    # 4. Official Question Papers (PG TRB & Polytechnic Lecturer)
    if _can_fetch_url(client, base, papers_url):
        rm = client.get(papers_url)
        if rm.status_code == 200:
            for tr_html in _TR_RE.findall(rm.text):
                txt = _clean_html_text(tr_html)
                cat = _classify_trb_category(txt)
                if cat not in ("PG TRB", "UG TRB", "Assistant Professor", "Polytechnic Lecturer"):
                    continue
                links = [urljoin(papers_url, h) for h in _HREF_RE.findall(tr_html) if "question_view.php" in h.lower()]
                if links:
                    items.append(
                        {
                            "source_id": "trb",
                            "organization": "TRB",
                            "exam_name": f"{cat} Question Papers",
                            "update_title": f"{cat} — Official Model & Previous-Year Question Papers",
                            "category": cat,
                            "important_details": f"Official TRB question paper archive: {txt[:220]}",
                            "published_date": None,
                            "application_start_date": None,
                            "application_end_date": None,
                            "exam_date": None,
                            "verification_status": "Confirmed",
                            "official_website_url": links[0],
                            "pdf_url": None,
                        }
                    )

    # 5. Recent Results (top 4 from result.php)
    if _can_fetch_url(client, base, results_url):
        rr = client.get(results_url)
        if rr.status_code == 200:
            res_count = 0
            for tr_html in _TR_RE.findall(rr.text):
                cells = _TD_RE.findall(tr_html)
                if len(cells) < 4:
                    continue
                sno = _clean_html_text(cells[0])
                if not sno.isdigit():
                    continue
                notif_no = _clean_html_text(cells[1])
                post_name = _clean_html_text(cells[2])
                cat = _classify_trb_category(post_name)
                pdf_hrefs = [h for h in _HREF_RE.findall(tr_html) if ".pdf" in h.lower()]
                pdf_url = urljoin(results_url, pdf_hrefs[0]).replace(" ", "%20") if pdf_hrefs else None
                items.append(
                    {
                        "source_id": "trb",
                        "organization": "TRB",
                        "exam_name": post_name[:480] or f"TRB Result {notif_no}",
                        "update_title": f"Result: {post_name or notif_no} ({notif_no})"[:480],
                        "category": cat,
                        "important_details": f"Official TRB result update for Notification {notif_no}.",
                        "published_date": None,
                        "application_start_date": None,
                        "application_end_date": None,
                        "exam_date": None,
                        "verification_status": "Confirmed",
                        "official_website_url": results_url,
                        "pdf_url": pdf_url,
                    }
                )
                res_count += 1
                if res_count >= 4:
                    break

    return items


def _fetch_ssc_updates(client: httpx.Client) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    base_params = {
        "page": 1,
        "limit": 12,
        "key": "createdAt",
        "order": "DESC",
        "isAttachment": "true",
        "language": "english",
        "attributes": "id,headline,examId,contentType,startDate,endDate,language,createdAt",
    }

    # 1. Notice Board (Recruitment notifications, Answer Keys, Results)
    r_nb = client.get(
        "https://ssc.gov.in/api/general-website/portal/notice-boards",
        params=base_params,
    )
    if r_nb.status_code == 200:
        payload = r_nb.json()
        for row in (payload.get("data") or [])[:12]:
            headline = sanitize_extracted_text(str(row.get("headline") or "").strip(), stage="ssc_nb")
            if not headline:
                continue
            created = str(row.get("createdAt") or "")[:10] or None
            start_d = str(row.get("startDate") or "")[:10] or None
            end_d = str(row.get("endDate") or "")[:10] or None
            atts = row.get("attachments") or []
            pdf_url = None
            if atts and isinstance(atts[0], dict) and atts[0].get("path"):
                rel_path = str(atts[0]["path"]).replace("\\", "/").lstrip("/")
                pdf_url = "https://ssc.gov.in/api/attachment/" + quote(rel_path, safe="/")

            exam_name = headline.split(":")[0].strip() if ":" in headline else headline
            status = _compute_verification_status(
                is_tentative=False,
                has_official_proof=bool(pdf_url or created),
                application_end_date=end_d,
                exam_date=None,
            )
            items.append(
                {
                    "source_id": "ssc",
                    "organization": "SSC",
                    "exam_name": exam_name[:480],
                    "update_title": headline[:480],
                    "category": _classify_category_deterministic(headline, "Notification"),
                    "important_details": f"Published on SSC official notice board ({created or 'date not listed'}).",
                    "published_date": created,
                    "application_start_date": start_d,
                    "application_end_date": end_d,
                    "exam_date": None,
                    "verification_status": status,
                    "official_website_url": "https://ssc.gov.in/",
                    "pdf_url": pdf_url,
                }
            )

    # 2. SSC Calendar (Tentative)
    cal_params = dict(base_params, contentType="ssc-calendar", limit=10)
    r_cal = client.get(
        "https://ssc.gov.in/api/general-website/portal/records",
        params=cal_params,
    )
    if r_cal.status_code == 200:
        payload = r_cal.json()
        for row in (payload.get("data") or [])[:10]:
            headline = sanitize_extracted_text(str(row.get("headline") or "").strip(), stage="ssc_cal")
            if not headline:
                continue
            start_d = str(row.get("startDate") or "")[:10] or None
            end_d = str(row.get("endDate") or "")[:10] or None
            exam_month = sanitize_extracted_text(str(row.get("content") or "").strip(), stage="ssc_cal") or None
            desc_stage = sanitize_extracted_text(str(row.get("desc") or "").strip(), stage="ssc_cal")
            created = str(row.get("createdAt") or "")[:10] or None

            status = _compute_verification_status(
                is_tentative=True,
                has_official_proof=True,
                application_end_date=end_d,
                exam_date=exam_month,
            )
            details = " | ".join(
                p for p in (f"Stage: {desc_stage}" if desc_stage else "", f"Tentative Exam: {exam_month}" if exam_month else "") if p
            )
            items.append(
                {
                    "source_id": "ssc",
                    "organization": "SSC",
                    "exam_name": headline[:480],
                    "update_title": f"{headline} ({desc_stage or 'Calendar'})"[:480],
                    "category": "Exam Calendar",
                    "important_details": details or "Official SSC Tentative Examination Calendar entry.",
                    "published_date": created,
                    "application_start_date": start_d,
                    "application_end_date": end_d,
                    "exam_date": exam_month,
                    "verification_status": status,
                    "official_website_url": "https://ssc.gov.in/",
                    "pdf_url": None,
                }
            )

    return items


def _classify_trb_category(text: str) -> str:
    t = text.lower()
    if "polytechnic" in t:
        return "Polytechnic Lecturer"
    if "assistant professor" in t or "associate professor" in t or "collegiate educational" in t:
        return "Assistant Professor"
    if "post graduate" in t or "pg assistant" in t or "physical director grade" in t or "computer instructor" in t:
        return "PG TRB"
    if "graduate teacher" in t or "bt assistant" in t or "brte" in t or "secondary grade" in t:
        return "UG TRB"
    if "paper - ii" in t or "paper ii" in t or "paper-ii" in t or "paper 2" in t:
        return "TNTET Paper II"
    if "paper - i" in t or "paper i" in t or "paper-i" in t or "paper 1" in t or "tntet" in t or "teacher eligibility test" in t:
        return "TNTET Paper I"
    return "Notification"


def _fetch_trb_updates(client: httpx.Client) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    base = "https://www.trb.tn.gov.in/"
    notif_url = "https://www.trb.tn.gov.in/notification.php?language=LG-1&status=Active"
    planner_url = "https://www.trb.tn.gov.in/annual-planner.php?language=LG-1&status=Active"
    syllabus_url = "https://www.trb.tn.gov.in/syllabus1.php?language=LG-1&status=Active"
    papers_url = "https://www.trb.tn.gov.in/model-paper.php?language=LG-1&status=Active"
    results_url = "https://www.trb.tn.gov.in/result.php?language=LG-1&status=Active"

    # 1. Active Notifications (UG TRB, PG TRB, TNTET, Assistant Professor)
    if _can_fetch_url(client, base, notif_url):
        r = client.get(notif_url)
        r.raise_for_status()
        for tr_html in _TR_RE.findall(r.text):
            cells = _TD_RE.findall(tr_html)
            if len(cells) < 5:
                continue
            sno = _clean_html_text(cells[0])
            if not sno.isdigit():
                continue

            notif_no = _clean_html_text(cells[1])
            exam_name = _clean_html_text(cells[2])
            dates_text = " ".join(_clean_html_text(c) for c in cells[3:])
            found_dates = _DATE_DMY_RE.findall(dates_text)
            formatted_dates = [f"{d}/{m}/{y}" for d, m, y in found_dates]

            app_start = formatted_dates[0] if len(formatted_dates) >= 1 else None
            app_end = formatted_dates[1] if len(formatted_dates) >= 2 else None
            exam_date = formatted_dates[2] if len(formatted_dates) >= 3 else None

            pdf_hrefs = [h for h in _HREF_RE.findall(tr_html) if ".pdf" in h.lower()]
            pdf_url = urljoin(notif_url, pdf_hrefs[0]).replace(" ", "%20") if pdf_hrefs else None

            raw_cat = _classify_trb_category(f"{exam_name} {dates_text}")
            status = _compute_verification_status(
                is_tentative=False,
                has_official_proof=bool(pdf_url or notif_no),
                application_end_date=app_end,
                exam_date=exam_date,
            )

            # For general TNTET notifications covering both Papers I & II, emit clear Paper I & II entries
            is_general_tntet = (
                raw_cat == "TNTET Paper I"
                and "paper - i" not in f"{exam_name} {dates_text}".lower()
                and "paper-i" not in f"{exam_name} {dates_text}".lower()
            )
            cats_to_add = ["TNTET Paper I", "TNTET Paper II"] if is_general_tntet else [raw_cat]

            for cat in cats_to_add:
                extra_note = ""
                if cat == "TNTET Paper I":
                    extra_note = " (Eligibility Exam for Classes 1 to 5 — not direct recruitment)."
                elif cat == "TNTET Paper II":
                    extra_note = " (Eligibility Exam for Classes 6 to 8 — not direct recruitment)."

                title_prefix = f"{cat}: " if is_general_tntet else ""
                title = f"{title_prefix}{exam_name} (Notification {notif_no})" if notif_no else f"{title_prefix}{exam_name}"
                items.append(
                    {
                        "source_id": "trb",
                        "organization": "TRB",
                        "exam_name": exam_name[:480],
                        "update_title": title[:480],
                        "category": cat,
                        "important_details": f"Official TRB Notification {notif_no}.{extra_note} {dates_text}".strip(),
                        "published_date": app_start,
                        "application_start_date": app_start,
                        "application_end_date": app_end,
                        "exam_date": exam_date,
                        "verification_status": status,
                        "official_website_url": notif_url,
                        "pdf_url": pdf_url,
                    }
                )

    # 2. Annual Planner (Tentative)
    if _can_fetch_url(client, base, planner_url):
        rp = client.get(planner_url)
        if rp.status_code == 200:
            planner_pdfs = re.findall(
                r'<a[^>]+href=["\']([^"\']+\.pdf[^"\']*)["\'][^>]*>(.*?)</a>',
                rp.text,
                re.IGNORECASE | re.DOTALL,
            )
            seen_planner = set()
            for href, label_html in planner_pdfs:
                label = _clean_html_text(label_html)
                if "annual planner" not in (label + " " + href).lower():
                    continue
                full_pdf = urljoin(planner_url, href).replace(" ", "%20")
                if full_pdf in seen_planner:
                    continue
                seen_planner.add(full_pdf)
                if "2026" in (label + full_pdf) or "2025" in (label + full_pdf):
                    items.append(
                        {
                            "source_id": "trb",
                            "organization": "TRB",
                            "exam_name": label or "TRB Annual Planner",
                            "update_title": f"TRB {label or 'Annual Planner'} (Tentative Schedule)"[:480],
                            "category": "Exam Calendar",
                            "important_details": "Official TRB Tentative Annual Recruitment Planner PDF.",
                            "published_date": None,
                            "application_start_date": None,
                            "application_end_date": None,
                            "exam_date": None,
                            "verification_status": "Tentative",
                            "official_website_url": planner_url,
                            "pdf_url": full_pdf,
                        }
                    )
                    if len(seen_planner) >= 2:
                        break

    # 3. Official Syllabus Links (PG TRB, Assistant Professor, TNTET Paper I & II)
    if _can_fetch_url(client, base, syllabus_url):
        rs = client.get(syllabus_url)
        if rs.status_code == 200:
            for tr_html in _TR_RE.findall(rs.text):
                txt = _clean_html_text(tr_html)
                cat = _classify_trb_category(txt)
                if cat not in ("PG TRB", "UG TRB", "Assistant Professor", "Polytechnic Lecturer", "TNTET Paper I", "TNTET Paper II"):
                    continue
                links = [urljoin(syllabus_url, h) for h in _HREF_RE.findall(tr_html) if "syllabus_view.php" in h.lower()]
                if not links:
                    continue
                if "tntet" in txt.lower():
                    for tet_cat in ("TNTET Paper I", "TNTET Paper II"):
                        items.append(
                            {
                                "source_id": "trb",
                                "organization": "TRB",
                                "exam_name": f"{tet_cat} Official Syllabus",
                                "update_title": f"{tet_cat} — Official Syllabus ({'Classes 1 to 5' if tet_cat == 'TNTET Paper I' else 'Classes 6 to 8'})",
                                "category": tet_cat,
                                "important_details": f"Official TRB syllabus page for {tet_cat}. TNTET is an eligibility examination, not direct recruitment.",
                                "published_date": None,
                                "application_start_date": None,
                                "application_end_date": None,
                                "exam_date": None,
                                "verification_status": "Confirmed",
                                "official_website_url": links[0],
                                "pdf_url": None,
                            }
                        )
                else:
                    items.append(
                        {
                            "source_id": "trb",
                            "organization": "TRB",
                            "exam_name": f"{cat} Official Syllabus",
                            "update_title": f"{cat} — Subject-wise Official Syllabus",
                            "category": cat,
                            "important_details": f"Official TRB subject-wise syllabus: {txt[:220]}",
                            "published_date": None,
                            "application_start_date": None,
                            "application_end_date": None,
                            "exam_date": None,
                            "verification_status": "Confirmed",
                            "official_website_url": links[0],
                            "pdf_url": None,
                        }
                    )

    # 4. Official Question Papers (PG TRB & Polytechnic Lecturer)
    if _can_fetch_url(client, base, papers_url):
        rm = client.get(papers_url)
        if rm.status_code == 200:
            for tr_html in _TR_RE.findall(rm.text):
                txt = _clean_html_text(tr_html)
                cat = _classify_trb_category(txt)
                if cat not in ("PG TRB", "UG TRB", "Assistant Professor", "Polytechnic Lecturer"):
                    continue
                links = [urljoin(papers_url, h) for h in _HREF_RE.findall(tr_html) if "question_view.php" in h.lower()]
                if links:
                    items.append(
                        {
                            "source_id": "trb",
                            "organization": "TRB",
                            "exam_name": f"{cat} Question Papers",
                            "update_title": f"{cat} — Official Model & Previous-Year Question Papers",
                            "category": cat,
                            "important_details": f"Official TRB question paper archive: {txt[:220]}",
                            "published_date": None,
                            "application_start_date": None,
                            "application_end_date": None,
                            "exam_date": None,
                            "verification_status": "Confirmed",
                            "official_website_url": links[0],
                            "pdf_url": None,
                        }
                    )

    # 5. Recent Results (top 4 from result.php)
    if _can_fetch_url(client, base, results_url):
        rr = client.get(results_url)
        if rr.status_code == 200:
            res_count = 0
            for tr_html in _TR_RE.findall(rr.text):
                cells = _TD_RE.findall(tr_html)
                if len(cells) < 4:
                    continue
                sno = _clean_html_text(cells[0])
                if not sno.isdigit():
                    continue
                notif_no = _clean_html_text(cells[1])
                post_name = _clean_html_text(cells[2])
                cat = _classify_trb_category(post_name)
                pdf_hrefs = [h for h in _HREF_RE.findall(tr_html) if ".pdf" in h.lower()]
                pdf_url = urljoin(results_url, pdf_hrefs[0]).replace(" ", "%20") if pdf_hrefs else None
                items.append(
                    {
                        "source_id": "trb",
                        "organization": "TRB",
                        "exam_name": post_name[:480] or f"TRB Result {notif_no}",
                        "update_title": f"Result: {post_name or notif_no} ({notif_no})"[:480],
                        "category": cat,
                        "important_details": f"Official TRB result update for Notification {notif_no}.",
                        "published_date": None,
                        "application_start_date": None,
                        "application_end_date": None,
                        "exam_date": None,
                        "verification_status": "Confirmed",
                        "official_website_url": results_url,
                        "pdf_url": pdf_url,
                    }
                )
                res_count += 1
                if res_count >= 4:
                    break

    return items


def _enrich_categories_with_gemini(items: List[Dict[str, Any]]) -> None:
    """
    Use Gemini strictly to refine category & concise 1-sentence summary from extracted
    official titles/details without ever altering dates, names, or URLs.
    """
    if not items:
        return
    sample = items[:15]
    lines = [
        f"{idx}: [{it['organization']}] {it['update_title']} | {it['important_details'][:180]}"
        for idx, it in enumerate(sample)
    ]
    prompt = (
        "Classify each official exam item into one category from: "
        "[Notification, Exam Calendar, Syllabus, Admit Card, Answer Key, Result, PYQ] "
        "and write a 1-sentence factual summary using ONLY the provided text (never invent dates or facts). "
        'Return ONLY a JSON array: [{"index": 0, "category": "...", "summary": "..."}]\n\n'
        + "\n".join(lines)
    )
    try:
        res = generate_json(prompt)
        if not isinstance(res, list):
            return
        allowed = {"Notification", "Exam Calendar", "Syllabus", "Admit Card", "Answer Key", "Result", "PYQ"}
        for entry in res:
            if not isinstance(entry, dict):
                continue
            idx = entry.get("index")
            if isinstance(idx, int) and 0 <= idx < len(sample):
                cat = str(entry.get("category") or "").strip()
                summ = sanitize_extracted_text(str(entry.get("summary") or "").strip(), stage="exam_gemini_summary")
                if cat in allowed and sample[idx]["category"] != "Exam Calendar":
                    sample[idx]["category"] = cat
                if summ and len(summ) <= 300:
                    sample[idx]["important_details"] = summ
    except Exception:
        # Fallback deterministically when Gemini is unavailable or rate-limited
        pass


def _upsert_source_items(source_id: str, items: List[Dict[str, Any]]) -> Tuple[int, int]:
    """Persist official items into PostgreSQL, preventing duplicates and saving update history."""
    now = datetime.now(timezone.utc)
    new_count = 0
    updated_count = 0

    with SessionLocal() as db:
        try:
            for item in items:
                dedup_key = _make_dedup_key(
                    item["organization"],
                    item["update_title"],
                    item.get("pdf_url") or item["official_website_url"],
                )
                content_hash = _make_content_hash(item)
                existing = (
                    db.query(ExamUpdateRecord)
                    .filter(ExamUpdateRecord.dedup_key == dedup_key)
                    .first()
                )
                if existing is None:
                    db.add(
                        ExamUpdateRecord(
                            update_id=str(uuid.uuid4()),
                            source_id=source_id,
                            organization=item["organization"],
                            dedup_key=dedup_key,
                            exam_name=item["exam_name"],
                            update_title=item["update_title"],
                            category=item["category"],
                            important_details=item["important_details"],
                            published_date=item.get("published_date"),
                            application_start_date=item.get("application_start_date"),
                            application_end_date=item.get("application_end_date"),
                            exam_date=item.get("exam_date"),
                            verification_status=item["verification_status"],
                            official_website_url=item["official_website_url"],
                            pdf_url=item.get("pdf_url"),
                            content_hash=content_hash,
                            last_checked_at=now,
                            created_at=now,
                            updated_at=now,
                        )
                    )
                    new_count += 1
                else:
                    existing.last_checked_at = now
                    if existing.content_hash != content_hash:
                        db.add(
                            ExamUpdateHistoryRecord(
                                history_id=str(uuid.uuid4()),
                                update_id=existing.update_id,
                                previous_title=existing.update_title,
                                previous_details=existing.important_details,
                                previous_status=existing.verification_status,
                                previous_exam_date=existing.exam_date,
                                change_note="Official source content updated",
                                recorded_at=now,
                            )
                        )
                        existing.exam_name = item["exam_name"]
                        existing.update_title = item["update_title"]
                        existing.category = item["category"]
                        existing.important_details = item["important_details"]
                        existing.published_date = item.get("published_date")
                        existing.application_start_date = item.get("application_start_date")
                        existing.application_end_date = item.get("application_end_date")
                        existing.exam_date = item.get("exam_date")
                        existing.verification_status = item["verification_status"]
                        existing.pdf_url = item.get("pdf_url")
                        existing.content_hash = content_hash
                        existing.updated_at = now
                        updated_count += 1

            src_rec = db.get(ExamSourceRecord, source_id)
            if src_rec:
                src_rec.last_checked_at = now
                src_rec.last_status = "success"
                src_rec.last_error = None
                src_rec.items_found = len(items)

            db.add(
                SourceCheckLogRecord(
                    log_id=str(uuid.uuid4()),
                    source_id=source_id,
                    status="success",
                    items_fetched=len(items),
                    new_items=new_count,
                    updated_items=updated_count,
                    message=f"Synced {len(items)} items ({new_count} new, {updated_count} updated).",
                    checked_at=now,
                )
            )
            db.commit()
        except SQLAlchemyError:
            db.rollback()
            logger.exception("Database error upserting updates for source '%s'.", source_id)
            raise

    return new_count, updated_count


def _record_source_error(source_id: str, err_msg: str) -> None:
    now = datetime.now(timezone.utc)
    with SessionLocal() as db:
        try:
            src_rec = db.get(ExamSourceRecord, source_id)
            if src_rec:
                src_rec.last_checked_at = now
                src_rec.last_status = "error"
                src_rec.last_error = err_msg[:500]
            db.add(
                SourceCheckLogRecord(
                    log_id=str(uuid.uuid4()),
                    source_id=source_id,
                    status="error",
                    items_fetched=0,
                    new_items=0,
                    updated_items=0,
                    message=err_msg[:500],
                    checked_at=now,
                )
            )
            db.commit()
        except SQLAlchemyError:
            db.rollback()


def sync_official_sources(
    source_filter: Optional[str] = None,
    use_gemini: bool = False,
) -> Dict[str, Any]:
    """Check TNPSC, UPSC, and SSC official portals, verify updates, and save in PostgreSQL."""
    ensure_official_sources()
    fetchers = {
        "tnpsc": _fetch_tnpsc_updates,
        "upsc": _fetch_upsc_updates,
        "ssc": _fetch_ssc_updates,
        "trb": _fetch_trb_updates,
    }
    target_ids = (
        [source_filter.lower()]
        if source_filter and source_filter.lower() in fetchers
        else list(fetchers.keys())
    )

    results: List[Dict[str, Any]] = []
    with httpx.Client(
        timeout=15.0,
        follow_redirects=True,
        headers={"User-Agent": USER_AGENT},
    ) as client:
        for sid in target_ids:
            try:
                items = fetchers[sid](client)
                if use_gemini and items:
                    _enrich_categories_with_gemini(items)
                new_cnt, upd_cnt = _upsert_source_items(sid, items)
                results.append(
                    {
                        "source_id": sid,
                        "status": "success",
                        "fetched": len(items),
                        "new": new_cnt,
                        "updated": upd_cnt,
                    }
                )
            except Exception as exc:
                err_msg = f"{type(exc).__name__}: {exc}"
                logger.warning("Failed syncing source '%s': %s", sid, err_msg)
                _record_source_error(sid, err_msg)
                results.append(
                    {
                        "source_id": sid,
                        "status": "error",
                        "error": err_msg,
                    }
                )

    return {"synced_at": datetime.now(timezone.utc).isoformat(), "sources": results}


def list_exam_updates(
    organization: Optional[str] = None,
    category: Optional[str] = None,
    status: Optional[str] = None,
    search: Optional[str] = None,
    calendar_only: bool = False,
) -> Dict[str, Any]:
    """Query verified exam updates, source statuses, and recent check logs from PostgreSQL."""
    ensure_official_sources()
    with SessionLocal() as db:
        q = db.query(ExamUpdateRecord)
        if organization and organization.upper() in ("TNPSC", "UPSC", "SSC", "TRB"):
            q = q.filter(ExamUpdateRecord.organization == organization.upper())
        if category and category != "All":
            q = q.filter(ExamUpdateRecord.category == category)
        if status and status != "All":
            q = q.filter(ExamUpdateRecord.verification_status == status)
        if calendar_only:
            q = q.filter(
                (ExamUpdateRecord.category == "Exam Calendar")
                | (ExamUpdateRecord.exam_date.isnot(None))
                | (ExamUpdateRecord.application_end_date.isnot(None))
            )
        if search and search.strip():
            like = f"%{search.strip()}%"
            q = q.filter(
                ExamUpdateRecord.exam_name.ilike(like)
                | ExamUpdateRecord.update_title.ilike(like)
                | ExamUpdateRecord.important_details.ilike(like)
            )

        rows = q.order_by(desc(ExamUpdateRecord.updated_at)).limit(150).all()
        sources = db.query(ExamSourceRecord).order_by(ExamSourceRecord.organization.asc()).all()
        logs = (
            db.query(SourceCheckLogRecord)
            .order_by(desc(SourceCheckLogRecord.checked_at))
            .limit(12)
            .all()
        )

        return {
            "updates": [
                {
                    "update_id": r.update_id,
                    "source_id": r.source_id,
                    "organization": r.organization,
                    "exam_name": r.exam_name,
                    "update_title": r.update_title,
                    "category": r.category,
                    "important_details": r.important_details,
                    "published_date": r.published_date,
                    "application_start_date": r.application_start_date,
                    "application_end_date": r.application_end_date,
                    "exam_date": r.exam_date,
                    "verification_status": r.verification_status,
                    "official_website_url": r.official_website_url,
                    "pdf_url": r.pdf_url,
                    "last_checked_at": r.last_checked_at.isoformat() if r.last_checked_at else None,
                    "updated_at": r.updated_at.isoformat() if r.updated_at else None,
                }
                for r in rows
            ],
            "sources": [
                {
                    "source_id": s.source_id,
                    "organization": s.organization,
                    "name": s.name,
                    "base_url": s.base_url,
                    "notifications_url": s.notifications_url,
                    "calendar_url": s.calendar_url,
                    "syllabus_url": s.syllabus_url,
                    "pyq_url": s.pyq_url,
                    "last_checked_at": s.last_checked_at.isoformat() if s.last_checked_at else None,
                    "last_status": s.last_status,
                    "last_error": s.last_error,
                    "items_found": s.items_found,
                }
                for s in sources
            ],
            "recent_logs": [
                {
                    "log_id": lg.log_id,
                    "source_id": lg.source_id,
                    "status": lg.status,
                    "items_fetched": lg.items_fetched,
                    "new_items": lg.new_items,
                    "updated_items": lg.updated_items,
                    "message": lg.message,
                    "checked_at": lg.checked_at.isoformat() if lg.checked_at else None,
                }
                for lg in logs
            ],
            "sync_interval_hours": SYNC_INTERVAL_HOURS,
        }


def get_update_history(update_id: str) -> List[Dict[str, Any]]:
    with SessionLocal() as db:
        rows = (
            db.query(ExamUpdateHistoryRecord)
            .filter(ExamUpdateHistoryRecord.update_id == update_id)
            .order_by(desc(ExamUpdateHistoryRecord.recorded_at))
            .all()
        )
        return [
            {
                "history_id": h.history_id,
                "previous_title": h.previous_title,
                "previous_details": h.previous_details,
                "previous_status": h.previous_status,
                "previous_exam_date": h.previous_exam_date,
                "change_note": h.change_note,
                "recorded_at": h.recorded_at.isoformat() if h.recorded_at else None,
            }
            for h in rows
        ]
