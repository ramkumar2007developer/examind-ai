import logging
import re
import unicodedata
from typing import Literal

logger = logging.getLogger(__name__)

_SURROGATE_RE = re.compile(r"[\ud800-\udfff]")
_TAMIL_CHAR_RE = re.compile(r"[\u0B80-\u0BFF]")
_LATIN_ALPHA_RE = re.compile(r"[A-Za-z]")


def sanitize_extracted_text(
    text: str | None,
    stage: str = "extraction",
    normalize: bool = True,
) -> str:
    """
    Safely remove NUL (0x00) bytes and invalid UTF-16 surrogates from text while
    preserving all valid Tamil Unicode characters, English text, punctuation,
    and line breaks. Uses Unicode NFC (never NFKC) when normalization is enabled.
    """
    if not text:
        return ""

    nul_count = text.count("\x00")
    cleaned = text
    if nul_count:
        cleaned = cleaned.replace("\x00", "")
        logger.warning(
            "Removed %d NUL (0x00) character(s) during stage '%s'.",
            nul_count,
            stage,
        )

    if _SURROGATE_RE.search(cleaned):
        cleaned = _SURROGATE_RE.sub("", cleaned)
        logger.warning(
            "Removed invalid UTF-16 surrogate character(s) during stage '%s'.",
            stage,
        )

    if normalize:
        cleaned = unicodedata.normalize("NFC", cleaned)

    return cleaned


def count_tamil_chars(text: str | None) -> int:
    """Count characters belonging to the Unicode Tamil block (U+0B80..U+0BFF)."""
    if not text:
        return 0
    return len(_TAMIL_CHAR_RE.findall(text))


def has_tamil_content(text: str | None, min_chars: int = 5) -> bool:
    """Return True when text contains at least min_chars Tamil Unicode characters."""
    if not text:
        return False
    return count_tamil_chars(text) >= min_chars


def detect_document_language(
    text: str | None,
    sample_limit: int = 20000,
) -> Literal["tamil", "mixed", "english"]:
    """
    Detect whether text is primarily Tamil, mixed Tamil-English, or English
    by counting Unicode Tamil characters vs Latin alphabetic characters.
    """
    if not text:
        return "english"

    sample = text[:sample_limit]
    tamil_count = len(_TAMIL_CHAR_RE.findall(sample))
    latin_count = len(_LATIN_ALPHA_RE.findall(sample))

    if tamil_count < 10:
        return "english"

    total_alpha = tamil_count + latin_count
    tamil_ratio = tamil_count / max(total_alpha, 1)

    if tamil_ratio >= 0.65 or latin_count < 25:
        return "tamil"
    if tamil_count >= 10:
        return "mixed"
    return "english"
