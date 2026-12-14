import uuid
from typing import Any, Dict, List
from fastapi import HTTPException
from app.models.schemas import (
    McqEvaluationDetail,
    McqGenerateResponse,
    McqQuestionPublic,
    McqSubmitResponse,
)
from app.services.gemini_service import generate_json
from app.services.rag_service import retrieve_relevant_chunks_with_sources
from app.services.text_cleaner import (
    detect_document_language,
    has_tamil_content,
    sanitize_extracted_text,
)


def generate_mcqs_for_topic(
    document: Dict[str, Any],
    topic: str,
    difficulty: str,
    count: int,
) -> Dict[str, Any]:
    """Generate MCQs grounded in the document using RAG context + source references + Gemini."""
    doc_id = document["document_id"]
    hits = retrieve_relevant_chunks_with_sources(doc_id, topic, topic=topic, top_k=6)

    if hits:
        context = "\n\n".join(f"[{h['source']}]\n{h['text']}" for h in hits)
        default_source = hits[0]["source"]
    else:
        context = document["full_text"][:12000]
        default_source = document.get("filename", "")

    lang = detect_document_language(context)
    if has_tamil_content(topic, min_chars=2) or lang == "tamil":
        lang_instruction = (
            '- Write "question", all 4 "options", and "explanation" in clear, accurate Tamil grounded in the study material (keep exact English terms/Articles in brackets only if present in source).'
        )
    elif lang == "mixed":
        lang_instruction = (
            '- Match the language of the selected topic and source context (use Tamil when the topic/context is in Tamil, preserving necessary English terminology).'
        )
    else:
        lang_instruction = '- Write questions, options, and explanations in clear English.'

    prompt = f"""
You are an expert competitive exam question setter.
Using ONLY the study material below, generate exactly {count} multiple-choice questions on the topic "{topic}" at "{difficulty}" difficulty.

Return ONLY valid JSON as an array of objects in this exact format:
[
  {{
    "question": "Clear question text?",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "correct_index": 0,
    "explanation": "Concise explanation of why the correct option is right.",
    "source_reference": "Page/Slide/Chunk label from the context (e.g. Page 12 (Chunk 3))"
  }}
]

Rules:
- Exactly {count} questions.
- Exactly 4 options per question.
- "correct_index" must be an integer 0, 1, 2, or 3.
- Difficulty "{difficulty}": Easy = direct recall, Medium = conceptual understanding, Hard = application/analysis.
{lang_instruction}
- Include "source_reference" matching the context label where the fact appears.
- Do not fabricate facts outside the provided study material.
- Do not include markdown fences or any extra text outside the JSON array.

Study Material:
\"\"\"
{context[:12000]}
\"\"\"
""".strip()

    raw_items = generate_json(prompt)
    if not isinstance(raw_items, list) or not raw_items:
        raise HTTPException(status_code=502, detail="Failed to generate valid MCQs. Please try again.")

    questions: List[Dict[str, Any]] = []
    for idx, item in enumerate(raw_items[:count]):
        if not isinstance(item, dict):
            continue
        q_text = sanitize_extracted_text(str(item.get("question", "")).strip(), stage="mcq_output")
        options = item.get("options", [])
        correct_index = item.get("correct_index")
        explanation = sanitize_extracted_text(str(item.get("explanation", "")).strip(), stage="mcq_output")
        source_ref = sanitize_extracted_text(
            str(item.get("source_reference", "")).strip() or default_source,
            stage="mcq_output",
        )

        if (
            not q_text
            or not isinstance(options, list)
            or len(options) != 4
            or not isinstance(correct_index, int)
            or correct_index not in (0, 1, 2, 3)
        ):
            continue

        clean_options = [
            sanitize_extracted_text(str(opt).strip(), stage="mcq_output") for opt in options
        ]
        if any(not opt for opt in clean_options):
            continue

        questions.append(
            {
                "id": f"q_{idx + 1}",
                "question": q_text,
                "options": clean_options,
                "correct_index": correct_index,
                "explanation": explanation or "Based on the uploaded study material.",
                "topic": topic,
                "difficulty": difficulty,
                "source_reference": source_ref,
            }
        )

    if not questions:
        raise HTTPException(status_code=502, detail="No valid MCQ items were produced. Please retry.")

    test_id = str(uuid.uuid4())
    return {
        "test_id": test_id,
        "document_id": doc_id,
        "topic": topic,
        "difficulty": difficulty,
        "questions": questions,
    }


def to_public_mcq_response(test_record: Dict[str, Any]) -> McqGenerateResponse:
    """Strip answer keys and explanations before sending generated questions to the frontend."""
    public_questions = [
        McqQuestionPublic(
            id=q["id"],
            question=q["question"],
            options=q["options"],
            topic=q.get("topic", test_record["topic"]),
            difficulty=q.get("difficulty", test_record["difficulty"]),
        )
        for q in test_record["questions"]
    ]
    return McqGenerateResponse(
        test_id=test_record["test_id"],
        document_id=test_record["document_id"],
        topic=test_record["topic"],
        difficulty=test_record["difficulty"],
        questions=public_questions,
    )


def evaluate_mcq_submission(
    test_record: Dict[str, Any],
    answers: Dict[str, int],
) -> McqSubmitResponse:
    """Score user answers against the stored test answer key."""
    questions = test_record["questions"]
    details: List[McqEvaluationDetail] = []
    score = 0

    for q in questions:
        q_id = q["id"]
        selected = answers.get(q_id)
        correct_idx = q["correct_index"]
        is_correct = selected == correct_idx
        if is_correct:
            score += 1

        details.append(
            McqEvaluationDetail(
                question_id=q_id,
                selected_index=selected,
                correct_index=correct_idx,
                is_correct=is_correct,
                explanation=q["explanation"],
                source_reference=q.get("source_reference", ""),
            )
        )

    total = len(questions)
    percentage = round((score / total) * 100, 1) if total > 0 else 0.0

    return McqSubmitResponse(
        test_id=test_record["test_id"],
        topic=test_record.get("topic", ""),
        difficulty=test_record.get("difficulty", ""),
        score=score,
        total=total,
        percentage=percentage,
        details=details,
    )
