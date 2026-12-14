from typing import Any, Dict, List
from app.models.schemas import ChatMessage, ChatResponse
from app.services.gemini_service import generate_text
from app.services.rag_service import retrieve_relevant_chunks_with_sources
from app.services.text_cleaner import (
    detect_document_language,
    has_tamil_content,
    sanitize_extracted_text,
)


def answer_document_question(
    document: Dict[str, Any],
    question: str,
    history: List[ChatMessage],
) -> ChatResponse:
    """Retrieve relevant chunks with source references and generate a grounded answer via Gemini (Tamil & English)."""
    doc_id = document["document_id"]
    clean_question = sanitize_extracted_text(question, stage="chat_question")
    hits = retrieve_relevant_chunks_with_sources(doc_id, clean_question, top_k=4)

    if hits:
        context = "\n\n---\n\n".join(f"[{h['source']}]\n{h['text']}" for h in hits)
        sources = [f"{h['source']}: {h['text'][:140]}..." for h in hits]
    else:
        context = document["full_text"][:8000]
        sources = []

    recent_history = history[-6:] if history else []
    history_text = "\n".join(
        f"{'Student' if m.role == 'user' else 'Tutor'}: {m.content}"
        for m in recent_history
    )

    topics_list = ", ".join(t.title for t in document.get("topics", [])) or "General"
    q_has_tamil = has_tamil_content(clean_question, min_chars=2)
    doc_lang = detect_document_language(document.get("full_text", ""))

    if q_has_tamil:
        lang_guidelines = (
            "- Answer clearly in **simple, natural Tamil (எளிய தமிழ்)** matching the student's question language.\n"
            "- Keep key English technical/constitutional terms in brackets where helpful.\n"
            '- Strictly avoid inventing facts not found in the document. If the uploaded document does not contain enough information, clearly reply in Tamil: "பதிவேற்றப்பட்ட ஆவணத்தில் இதற்கான போதிய தகவல் இல்லை."'
        )
    elif doc_lang in ("tamil", "mixed"):
        lang_guidelines = (
            "- Match the student's question language cleanly (English question -> clear English answer, translating Tamil source concepts accurately and preserving Tamil/English terminology where helpful; Tamil/mixed question -> clear Tamil explanation).\n"
            '- Strictly avoid inventing information not found in the document. If the uploaded document does not contain the answer, clearly state that the document does not cover it.'
        )
    else:
        lang_guidelines = (
            "- Explain concepts in simple, easy-to-understand English.\n"
            '- Strictly avoid inventing information not found in the document. If the uploaded document does not contain the answer, clearly state: "The uploaded document does not cover this."'
        )

    prompt = f"""
You are ExamMind AI, a friendly and clear competitive-exam study tutor.
Answer the student's question using ONLY the retrieved document context below.

Guidelines:
{lang_guidelines}
- When asked to summarize, provide structured bullet points.
- When asked for examples, give clear, practical examples related to the material.
- Highlight key exam facts in **bold** and include page/slide/chunk source references from the context labels when available.
- Use conversation history to understand follow-up questions.

Document: {document["filename"]}
Key Topics: {topics_list}

Retrieved Document Context:
\"\"\"
{context}
\"\"\"

Conversation History:
{history_text if history_text else "None"}

Student Question: {clean_question}
""".strip()

    answer = sanitize_extracted_text(generate_text(prompt), stage="chat_output")
    return ChatResponse(answer=answer, sources=sources)
