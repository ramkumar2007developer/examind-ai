from collections import OrderedDict
import logging
from typing import Literal, Tuple
import edge_tts
from fastapi import HTTPException
from app.services.text_cleaner import has_tamil_content, sanitize_extracted_text

logger = logging.getLogger(__name__)

VOICE_MAP = {
    ("tamil", "RIO"): "ta-IN-ValluvarNeural",
    ("tamil", "SRI"): "ta-IN-PallaviNeural",
    ("english", "RIO"): "en-US-GuyNeural",
    ("english", "SRI"): "en-US-AriaNeural",
}

_MAX_CACHE_ENTRIES = 64
_AUDIO_CACHE: OrderedDict[Tuple[str, str], bytes] = OrderedDict()


def resolve_neural_voice_name(
    teacher: Literal["RIO", "SRI"],
    text: str,
    language: Literal["auto", "tamil", "english"] = "auto",
) -> str:
    """Resolve the Edge Neural voice ID for RIO/SRI and Tamil/English content."""
    if language == "tamil":
        lang_key = "tamil"
    elif language == "english":
        lang_key = "english"
    else:
        lang_key = "tamil" if has_tamil_content(text, min_chars=1) else "english"
    return VOICE_MAP.get((lang_key, teacher), VOICE_MAP[(lang_key, "RIO")])


async def synthesize_teacher_speech(
    text: str,
    teacher: Literal["RIO", "SRI"] = "RIO",
    language: Literal["auto", "tamil", "english"] = "auto",
) -> Tuple[bytes, str]:
    """
    Synthesize MP3 speech bytes using Edge Neural TTS for the AI Topic Tutor.
    Automatically selects Tamil neural voices (Valluvar / Pallavi) when Tamil is detected.
    """
    clean_text = sanitize_extracted_text(text, stage="tts_input").strip()
    if not clean_text:
        raise HTTPException(status_code=400, detail="Text for speech synthesis is empty.")

    voice_name = resolve_neural_voice_name(teacher=teacher, text=clean_text, language=language)
    cache_key = (voice_name, clean_text)
    if cache_key in _AUDIO_CACHE:
        _AUDIO_CACHE.move_to_end(cache_key)
        return _AUDIO_CACHE[cache_key], voice_name

    try:
        communicator = edge_tts.Communicate(clean_text[:2000], voice_name)
        audio_bytes = bytearray()
        async for chunk in communicator.stream():
            if chunk.get("type") == "audio" and chunk.get("data"):
                audio_bytes.extend(chunk["data"])
    except Exception as exc:
        logger.warning("Neural TTS synthesis failed for voice '%s': %s", voice_name, exc)
        raise HTTPException(
            status_code=503,
            detail=f"Neural speech synthesis unavailable: {str(exc)}",
        ) from exc

    if not audio_bytes:
        raise HTTPException(status_code=502, detail="Speech synthesis returned empty audio.")

    result = bytes(audio_bytes)
    _AUDIO_CACHE[cache_key] = result
    if len(_AUDIO_CACHE) > _MAX_CACHE_ENTRIES:
        _AUDIO_CACHE.popitem(last=False)

    return result, voice_name
