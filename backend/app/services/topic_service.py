from typing import List
from app.models.schemas import TopicItem
from app.services.gemini_service import generate_json
from app.services.text_cleaner import detect_document_language, sanitize_extracted_text


def _sample_text(full_text: str, max_chars: int = 18000) -> str:
    """Sample beginning, middle, and end for long documents so later chapters are represented."""
    if len(full_text) <= max_chars:
        return full_text
    head = full_text[:8000]
    mid_start = max(0, (len(full_text) // 2) - 2500)
    middle = full_text[mid_start : mid_start + 5000]
    tail = full_text[-5000:]
    return f"{head}\n\n...\n\n{middle}\n\n...\n\n{tail}"


def extract_topics_from_text(full_text: str) -> List[TopicItem]:
    """Use Gemini to extract key study topics and subtopics in the document's language."""
    clean_text = sanitize_extracted_text(full_text, stage="topic_extraction")
    sample = _sample_text(clean_text)
    lang = detect_document_language(clean_text)

    if lang == "tamil":
        language_rules = (
            "- The study material is written in Tamil. Write all topic titles and subtopics in clear, natural, readable Tamil grounded in the document.\n"
            "- Keep proper nouns, constitutional Articles, Acts, or standard technical terms accurate without mistranslating them (you may keep key English terms in brackets only if they appear in the source)."
        )
    elif lang == "mixed":
        language_rules = (
            "- The study material mixes Tamil and English. Output topics and subtopics matching the source language (primarily clear Tamil where Tamil concepts dominate, preserving exact English technical terms, Acts, and acronyms where appropriate)."
        )
    else:
        language_rules = "- Keep names clear, concise, and exam-focused in English."

    prompt = f"""
You are an expert competitive exam tutor. Analyze the following study material and extract the most important topics and their subtopics strictly supported by the text.

Return ONLY valid JSON as an array of objects in this exact format:
[
  {{
    "title": "Main Topic Name",
    "subtopics": ["Subtopic 1", "Subtopic 2", "Subtopic 3"]
  }}
]

Rules:
- Extract between 3 and 10 main topics depending on document length.
- Each topic should have 2 to 5 concise, distinct subtopics.
- Avoid duplicate topic titles or inventing topics absent from the material.
{language_rules}
- Do not include markdown fences or any extra text outside the JSON array.

Study Material:
\"\"\"
{sample}
\"\"\"
""".strip()

    data = generate_json(prompt)
    if not isinstance(data, list):
        return []

    topics: List[TopicItem] = []
    seen_titles: set[str] = set()
    for item in data:
        if not isinstance(item, dict):
            continue
        title = sanitize_extracted_text(str(item.get("title", "")).strip(), stage="topic_output")
        if not title:
            continue
        norm_key = " ".join(title.lower().split())
        if norm_key in seen_titles:
            continue
        seen_titles.add(norm_key)

        raw_subs = item.get("subtopics", [])
        subtopics: List[str] = []
        seen_subs: set[str] = set()
        if isinstance(raw_subs, list):
            for raw_sub in raw_subs:
                sub = sanitize_extracted_text(str(raw_sub).strip(), stage="topic_output")
                sub_key = " ".join(sub.lower().split())
                if sub and sub_key not in seen_subs:
                    seen_subs.add(sub_key)
                    subtopics.append(sub)
        topics.append(TopicItem(title=title, subtopics=subtopics))

    return topics
