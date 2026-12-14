from typing import Any, Dict, List
from app.models.schemas import ChatMessage, TeachResponse
from app.services.gemini_service import generate_text
from app.services.rag_service import retrieve_relevant_chunks_with_sources
from app.services.text_cleaner import (
    detect_document_language,
    has_tamil_content,
    sanitize_extracted_text,
)


def teach_topic(
    document: Dict[str, Any],
    topic: str,
    follow_up: str = "",
    history: List[ChatMessage] | None = None,
) -> TeachResponse:
    """Provide optional, interactive AI teaching grounded in the uploaded document (English or Tamil)."""
    doc_id = document["document_id"]
    query = sanitize_extracted_text(f"{topic} {follow_up}".strip(), stage="teach_query")
    hits = retrieve_relevant_chunks_with_sources(
        document_id=doc_id,
        query=query,
        topic=topic,
        top_k=5,
    )

    if hits:
        context = "\n\n".join(f"[{h['source']}]\n{h['text']}" for h in hits)
        sources = [f"{h['source']}: {h['text'][:140]}..." for h in hits]
    else:
        context = document["full_text"][:9000]
        sources = []

    recent_history = (history or [])[-6:]
    history_text = "\n".join(
        f"{'Student' if m.role == 'user' else 'Tutor'}: {m.content}"
        for m in recent_history
    )

    doc_lang = detect_document_language(document.get("full_text", ""))
    topic_has_tamil = has_tamil_content(topic, min_chars=2)
    followup_has_tamil = has_tamil_content(follow_up, min_chars=2)
    use_tamil = topic_has_tamil or followup_has_tamil or doc_lang in ("tamil", "mixed")

    if follow_up.strip():
        if use_tamil:
            lang_rule = (
                "- Answer in simple, beginner-friendly Tamil (எளிய தமிழ்). If the student's follow-up is in English, answer in English or clear Tamil+English accordingly.\n"
                "- Preserve key English technical/constitutional terms in brackets where helpful.\n"
                "- Do not invent facts outside the document; clearly state in Tamil if the uploaded document does not cover part of the question."
            )
        else:
            lang_rule = (
                "- Use simple, clear English.\n"
                "- Give practical examples where helpful and explain any difficult terms.\n"
                "- If the uploaded document does not contain the answer to part of the question, clearly say so instead of inventing facts."
            )

        prompt = f"""
You are ExamMind AI, a patient competitive-exam tutor teaching the topic "{topic}" from "{document['filename']}".
Answer the student's follow-up question or response using ONLY the retrieved document context below.

Rules:
{lang_rule}
- Highlight important key concepts in **bold** where helpful.
- Cite page/slide/chunk references from the context labels when available.

Retrieved Document Context:
\"\"\"
{context}
\"\"\"

Teaching Conversation So Far:
{history_text if history_text else "None"}

Student Follow-up: {follow_up}
""".strip()
    elif use_tamil:
        prompt = f"""
You are ExamMind AI, a friendly competitive-exam tutor. Teach the topic "{topic}" from "{document['filename']}" strictly using the retrieved document context below.

Write the entire lesson in **simple, clear Tamil (எளிய தமிழ்)** suitable for beginners (keep important English technical or constitutional terms in brackets where helpful, e.g. "(Regulating Act)").
Structure your lesson using these exact section headings:
### 1. எளிய விளக்கம் (Simple Definition)
- Give a clear, beginner-friendly definition in simple Tamil.
### 2. படிப்படியான விளக்கம் (Step-by-Step Explanation)
- Break down important concepts step by step from the document context in simple Tamil.
### 3. நடைமுறை உதாரணங்கள் (Practical Examples)
- Give 1-2 simple practical examples grounded in the material.
### 4. கடினமான சொற்களுக்கான விளக்கம் (Difficult Terms)
- Briefly explain difficult terms or concepts found in the context in easy Tamil.
### 5. விரைவு சுயபரிசோதனை கேள்விகள் (Quick Check Questions)
- Ask 2 short interactive questions in Tamil so the student can test their understanding and reply.

Rules:
- Base everything strictly on the retrieved context; do NOT invent facts outside the document.
- Cite source references (Page/Slide/Chunk) from the labels where available.
- If the context only partially covers a detail, state that clearly in Tamil.

Retrieved Document Context:
\"\"\"
{context}
\"\"\"
""".strip()
    else:
        prompt = f"""
You are ExamMind AI, a friendly competitive-exam tutor. Teach the topic "{topic}" from "{document['filename']}" using ONLY the retrieved document context below.

Structure your lesson clearly with these sections:
1. **Simple Definition**: A clear, beginner-friendly definition.
2. **Step-by-Step Explanation**: Break down the important concepts one step at a time in simple English.
3. **Practical Examples**: Give 1-2 concrete examples grounded in the material.
4. **Difficult Terms Explained**: Briefly explain any technical terms found in the context.
5. **Quick Check Questions**: Ask 2 short interactive questions for the student to test themselves (invite them to reply with their answers).

Rules:
- Base everything strictly on the retrieved context; do not invent facts outside the document.
- Cite source references (e.g. Page/Slide/Chunk) from the labels where available.
- If the context only partially covers a detail, state that clearly.

Retrieved Document Context:
\"\"\"
{context}
\"\"\"
""".strip()

    content = sanitize_extracted_text(generate_text(prompt), stage="teach_output")
    return TeachResponse(topic=topic, content=content, sources=sources)
