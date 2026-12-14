import html
import io
import logging
import uuid
from typing import Any, Dict, List, Optional, Tuple
from fastapi import HTTPException
import pymupdf
from app.models.schemas import (
    AssistantContextSummary,
    AssistantMessageResponse,
    ChatMessageItem,
    ChatSessionSummary,
)
from app.services.analytics_service import compute_performance_analytics
from app.services.gemini_service import generate_text
from app.services.rag_service import retrieve_relevant_chunks_with_sources
from app.services.revision_service import (
    compute_knowledge_mastery_and_readiness,
    sync_and_get_revision_plan,
)
from app.services.store import store
from app.services.text_cleaner import has_tamil_content, sanitize_extracted_text

logger = logging.getLogger(__name__)


def get_assistant_context_summary() -> AssistantContextSummary:
    """Return real aggregated student performance & uploaded document counts."""
    docs = store.list_documents()
    analytics = compute_performance_analytics()
    return AssistantContextSummary(
        documents_count=len(docs),
        total_tests=analytics.total_tests,
        overall_accuracy=analytics.overall_accuracy,
        weak_topics=analytics.weak_topics,
        average_topics=analytics.average_topics,
        strong_topics=analytics.strong_topics,
        insufficient_data_topics=analytics.insufficient_data_topics,
    )


def _build_personalization_block(
    target_document_id: Optional[str] = None,
) -> Tuple[str, List[Dict[str, Any]], Optional[Dict[str, Any]]]:
    """Assemble verified student data from PostgreSQL (never fabricated)."""
    docs = store.list_documents()
    analytics = compute_performance_analytics()

    selected_doc: Optional[Dict[str, Any]] = None
    if target_document_id:
        selected_doc = next((d for d in docs if d["document_id"] == target_document_id), None)

    if selected_doc is not None:
        topic_titles = ", ".join(
            t.title for t in (selected_doc.get("topics") or [])[:12] if getattr(t, "title", "")
        )
        docs_text = (
            f"- [SELECTED DOCUMENT] {selected_doc['filename']} "
            f"({selected_doc.get('file_type', 'pdf').upper()}, {selected_doc.get('page_count', 0)} pages)"
            + (f" | Extracted Topics: {topic_titles}" if topic_titles else "")
        )
    elif docs:
        doc_lines = []
        for d in docs[:10]:
            topic_titles = ", ".join(
                t.title for t in (d.get("topics") or [])[:8] if getattr(t, "title", "")
            )
            doc_lines.append(
                f"- {d['filename']} ({d.get('file_type', 'pdf').upper()}, {d.get('page_count', 0)} pages)"
                + (f" | Extracted Topics: {topic_titles}" if topic_titles else "")
            )
        docs_text = "\n".join(doc_lines)
    else:
        docs_text = "None uploaded yet."

    if analytics.total_tests > 0:
        relevant_tests = (
            [t for t in analytics.recent_tests if t.document_id == target_document_id]
            if selected_doc is not None
            else analytics.recent_tests
        )
        recent_lines = [
            f"- {t.topic} ({t.difficulty}): {t.score}/{t.total} ({t.percentage}%)"
            + (f" [{t.document_filename}]" if t.document_filename else "")
            for t in relevant_tests[:8]
        ]
        perf_text = (
            f"Total Submitted Tests: {analytics.total_tests}\n"
            f"Total Questions Attempted: {analytics.total_questions_attempted}\n"
            f"Overall Accuracy: {analytics.overall_accuracy}%\n"
            f"Strong Topics (>=80%, >=5 attempts): {', '.join(analytics.strong_topics) or 'None yet'}\n"
            f"Average Topics (55-79%, >=5 attempts): {', '.join(analytics.average_topics) or 'None yet'}\n"
            f"Weak Topics (<55%, >=5 attempts): {', '.join(analytics.weak_topics) or 'None yet'}\n"
            f"Insufficient Data Topics (<5 attempts): {', '.join(analytics.insufficient_data_topics) or 'None'}\n"
            + (
                "Recent Test History (filtered to selected document):\n"
                if selected_doc is not None
                else "Recent Test History:\n"
            )
            + ("\n".join(recent_lines) if recent_lines else "- No tests recorded for this document yet.")
        )
    else:
        perf_text = (
            "Total Submitted Tests: 0 (No MCQ tests completed yet. "
            "Do NOT invent any scores, test attempts, or weak/strong topic claims.)"
        )

    extra_learning_block = ""
    if selected_doc is None:
        try:
            mastery_data = compute_knowledge_mastery_and_readiness()
            rev_data = sync_and_get_revision_plan()
            readiness = mastery_data["readiness"]
            daily_topics = ", ".join(t["topic"] for t in rev_data["daily_tasks"][:4]) or "None pending"
            extra_learning_block = (
                f"\n\nREVISION & READINESS CONTEXT:\n"
                f"Educational Readiness Estimate: {readiness['score']}% ({readiness['band']})\n"
                f"Mastery Counts: Strong={mastery_data['summary']['strong']}, "
                f"Average={mastery_data['summary']['average']}, "
                f"Needs Improvement={mastery_data['summary']['needs_improvement']}, "
                f"Insufficient Data={mastery_data['summary']['insufficient_data']}\n"
                f"Pending Daily Revision Priorities: {daily_topics}"
            )
        except Exception:
            extra_learning_block = ""

    block = f"UPLOADED STUDY DOCUMENTS:\n{docs_text}\n\nACTUAL STUDENT PERFORMANCE DATA:\n{perf_text}{extra_learning_block}"
    return block, docs, selected_doc


def _retrieve_relevant_document_context(
    query: str,
    docs: List[Dict[str, Any]],
    target_document_id: Optional[str] = None,
    selected_doc: Optional[Dict[str, Any]] = None,
) -> Tuple[str, List[str]]:
    """Retrieve grounded RAG chunks strictly from the selected document, or across uploaded docs."""
    if not docs:
        return "No uploaded documents available.", []

    if target_document_id:
        if selected_doc is None:
            return "Selected document was not found.", []
        candidate_docs = [selected_doc]
        per_doc_k = 6
    else:
        candidate_docs = docs[:4]
        per_doc_k = 2

    context_parts: List[str] = []
    sources: List[str] = []

    for doc in candidate_docs:
        doc_id = doc["document_id"]
        fname = doc["filename"]
        try:
            hits = retrieve_relevant_chunks_with_sources(doc_id, query, top_k=per_doc_k)
        except Exception as exc:
            logger.warning("RAG retrieval failed for document '%s': %s", doc_id, exc)
            hits = []

        for h in hits:
            label = f"{fname} — {h['source']}"
            context_parts.append(f"[{label}]\n{h['text']}")
            sources.append(f"{label}: {h['text'][:140]}...")

    if not context_parts and selected_doc is not None:
        fallback_excerpt = (selected_doc.get("full_text") or "")[:10000].strip()
        if fallback_excerpt:
            label = f"{selected_doc['filename']} — Document Excerpt"
            context_parts.append(f"[{label}]\n{fallback_excerpt}")
            sources.append(f"{label}: {fallback_excerpt[:140]}...")

    if not context_parts:
        return "No strongly matching excerpts retrieved from uploaded documents.", []
    return "\n\n---\n\n".join(context_parts), sources


def _derive_session_title(first_message: str) -> str:
    clean = " ".join((first_message or "").strip().split())
    if not clean:
        return "Study Conversation"
    if len(clean) <= 52:
        return clean
    return clean[:49].rstrip() + "..."


def send_personal_assistant_message(
    session_id: str,
    message: str,
    document_id: Optional[str] = None,
) -> AssistantMessageResponse:
    """Process a Personal AI Learning Assistant message with RAG, real performance data, and persistence."""
    session_data = store.get_chat_session(session_id)
    if not session_data:
        raise HTTPException(status_code=404, detail="Chat session not found.")

    clean_message = sanitize_extracted_text(message, stage="assistant_user_msg").strip()
    if not clean_message:
        raise HTTPException(status_code=400, detail="Message cannot be empty.")

    existing_messages = session_data["messages"]
    if (
        len(existing_messages) == 0
        and session_data["session"]["title"] in ("New Study Chat", "")
    ):
        store.rename_chat_session(session_id, _derive_session_title(clean_message))

    user_msg_dict = store.add_chat_message(
        message_id=str(uuid.uuid4()),
        session_id=session_id,
        role="user",
        content=clean_message,
        sources=[],
    )

    personalization_block, docs, selected_doc = _build_personalization_block(
        target_document_id=document_id
    )
    if document_id and selected_doc is None:
        raise HTTPException(status_code=404, detail="Selected document not found.")

    rag_context, sources = _retrieve_relevant_document_context(
        query=clean_message,
        docs=docs,
        target_document_id=document_id,
        selected_doc=selected_doc,
    )

    recent_history = existing_messages[-8:]
    history_text = "\n".join(
        f"{'Student' if m['role'] == 'user' else 'Assistant'}: {m['content']}"
        for m in recent_history
    )

    reply_in_tamil = has_tamil_content(clean_message, min_chars=2)
    lang_instruction = (
        "- Respond in clear, natural Tamil (எளிய தமிழ்), keeping important English technical/exam terms in brackets where helpful."
        if reply_in_tamil
        else "- Explain clearly in simple, well-structured English."
    )

    if selected_doc is not None:
        scope_instruction = (
            f'STRICT SELECTED-DOCUMENT MODE: The student has specifically selected "{selected_doc["filename"]}".\n'
            f'- Answer ONLY using the content, extracted topics, and retrieved excerpts of "{selected_doc["filename"]}".\n'
            '- Do NOT pull in information from other documents or give generic unrelated advice unless it directly explains a concept from this selected document.\n'
            '- Cite the page/slide/chunk source labels from the retrieved excerpts below.\n'
            '- If the selected document does not contain the answer to the student\'s question, clearly state that in the student\'s language instead of inventing facts.'
        )
    else:
        scope_instruction = (
            "Capabilities you support:\n"
            "1. Explain academic/subject doubts in simple terms with practical examples.\n"
            "2. Summarize uploaded study materials clearly using bullet points.\n"
            "3. Provide competitive exam preparation roadmaps, syllabus breakdowns, and exam patterns.\n"
            "4. Recommend standard books, reputable educational YouTube channels/topics, and legitimate official previous-year question paper (PYQ) portals (such as upsc.gov.in, ssc.gov.in, tnpsc.gov.in, nta.ac.in, ibps.in, ncert.nic.in — never invent fake URLs or unverified unofficial links).\n"
            "5. Build personalized daily and weekly study plans, weak-topic improvement strategies, and targeted revision activities.\n"
            "6. Answer questions grounded in the retrieved uploaded document chunks, citing document name and page/chunk source labels when used."
        )

    prompt = f"""
You are ExamMind Personal AI Learning Assistant — a dedicated competitive examination mentor and study coach.
You have access to the student's ACTUAL uploaded documents, extracted topics, real test history, and retrieved document excerpts below.

{scope_instruction}

Strict Honesty & Personalization Rules:
{lang_instruction}
- ONLY cite scores, test counts, weak topics, or strong topics that appear in ACTUAL STUDENT PERFORMANCE DATA below.
- If the student has 0 tests or a topic is marked Insufficient Data (<5 attempts), state that honestly and encourage taking a quick MCQ test rather than inventing performance data.
- When answering from uploaded documents, cite the document/page/chunk label; do not fabricate document facts that are absent.

{personalization_block}

RETRIEVED UPLOADED DOCUMENT EXCERPTS:
\"\"\"
{rag_context[:12000]}
\"\"\"

RECENT CONVERSATION HISTORY:
{history_text if history_text else "None"}

STUDENT MESSAGE:
{clean_message}
""".strip()

    assistant_reply = sanitize_extracted_text(
        generate_text(prompt), stage="assistant_reply"
    )
    assistant_msg_dict = store.add_chat_message(
        message_id=str(uuid.uuid4()),
        session_id=session_id,
        role="assistant",
        content=assistant_reply,
        sources=sources,
    )

    updated_session = store.get_chat_session(session_id)
    assert updated_session is not None

    return AssistantMessageResponse(
        session=ChatSessionSummary(**updated_session["session"]),
        user_message=ChatMessageItem(**user_msg_dict),
        assistant_message=ChatMessageItem(**assistant_msg_dict),
    )


def export_chat_session(session_id: str, fmt: str = "txt") -> Tuple[bytes, str, str]:
    """Export a saved Personal AI Assistant chat session as UTF-8 TXT or multi-page PDF."""
    data = store.get_chat_session(session_id)
    if not data:
        raise HTTPException(status_code=404, detail="Chat session not found.")

    session = data["session"]
    messages = data["messages"]
    safe_slug = "".join(
        ch if ch.isalnum() or ch in ("-", "_") else "_"
        for ch in (session["title"] or "study_chat")
    ).strip("_")[:50] or "study_chat"

    if fmt == "txt":
        lines = [
            f"ExamMind AI — Personal Learning Assistant Transcript",
            f"Title: {session['title']}",
            f"Created: {session.get('created_at') or ''}",
            f"Updated: {session.get('updated_at') or ''}",
            "=" * 60,
            "",
        ]
        for m in messages:
            role_label = "STUDENT" if m["role"] == "user" else "PERSONAL AI ASSISTANT"
            lines.append(f"[{role_label}] ({m.get('created_at') or ''})")
            lines.append(m["content"])
            if m.get("sources"):
                lines.append("Sources:")
                for src in m["sources"]:
                    lines.append(f"  - {src}")
            lines.append("")
        return "\n".join(lines).encode("utf-8"), "text/plain; charset=utf-8", f"{safe_slug}.txt"

    if fmt == "pdf":
        msg_blocks = []
        for m in messages:
            role_label = "Student" if m["role"] == "user" else "Personal AI Assistant"
            bg = "#f1f5f9" if m["role"] == "user" else "#ffffff"
            border = "#0a192f" if m["role"] == "user" else "#cbd5e1"
            body_html = html.escape(m["content"]).replace("\n", "<br/>")
            sources_html = ""
            if m.get("sources"):
                src_items = "".join(f"<li>{html.escape(s)}</li>" for s in m["sources"])
                sources_html = f"<div style='margin-top:6px;font-size:8.5pt;color:#475569;'><b>Sources:</b><ul>{src_items}</ul></div>"
            msg_blocks.append(
                f"<div style='margin-bottom:12px;padding:10px;background:{bg};border-left:3px solid {border};'>"
                f"<div style='font-weight:bold;color:#0a192f;font-size:9.5pt;margin-bottom:4px;'>{role_label}</div>"
                f"<div style='font-size:10pt;line-height:1.45;color:#0f172a;'>{body_html}</div>"
                f"{sources_html}</div>"
            )

        if not msg_blocks:
            msg_blocks.append("<p style='color:#64748b;'>No messages in this conversation yet.</p>")

        html_doc = (
            "<html><body style='font-family:sans-serif;'>"
            f"<h2 style='color:#0a192f;margin-bottom:4px;'>ExamMind AI — Personal Learning Assistant</h2>"
            f"<p style='font-size:9.5pt;color:#475569;margin-top:0;'><b>Conversation:</b> {html.escape(session['title'])}</p>"
            "<hr/>"
            + "".join(msg_blocks)
            + "</body></html>"
        )

        bio = io.BytesIO()
        story = pymupdf.Story(html=html_doc)
        writer = pymupdf.DocumentWriter(bio)
        mediabox = pymupdf.paper_rect("a4")
        where = mediabox + (36, 36, -36, -36)
        more = True
        while more:
            dev = writer.begin_page(mediabox)
            more, _ = story.place(where)
            story.draw(dev, None)
            writer.end_page()
        writer.close()
        pdf_bytes = bio.getvalue()
        return pdf_bytes, "application/pdf", f"{safe_slug}.pdf"

    raise HTTPException(status_code=400, detail="Unsupported export format. Use 'txt' or 'pdf'.")
