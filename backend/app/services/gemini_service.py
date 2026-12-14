import json
import re
from typing import Any
from google import genai
from fastapi import HTTPException
from app.core.config import settings


def get_gemini_client() -> genai.Client:
    """Return an authenticated Gemini client or raise a clear 500 error."""
    if not settings.GEMINI_API_KEY or settings.GEMINI_API_KEY == "your_gemini_api_key_here":
        raise HTTPException(
            status_code=500,
            detail="GEMINI_API_KEY is not configured. Copy .env.example to .env and set a valid key.",
        )
    return genai.Client(api_key=settings.GEMINI_API_KEY)


def generate_text(prompt: str) -> str:
    """Generate text from Gemini with consistent error handling."""
    client = get_gemini_client()
    try:
        response = client.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=prompt,
        )
        text = (response.text or "").strip()
        if not text:
            raise HTTPException(status_code=502, detail="Gemini returned an empty response.")
        return text
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Gemini API error: {str(exc)}") from exc


def generate_json(prompt: str) -> Any:
    """Generate and parse a JSON payload from Gemini, stripping markdown fences if present."""
    raw = generate_text(prompt)
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw, flags=re.IGNORECASE | re.DOTALL).strip()
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise HTTPException(
            status_code=502,
            detail="Gemini returned malformed JSON. Please try again.",
        ) from exc
