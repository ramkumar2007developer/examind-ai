import io
import logging
import re
import shutil
import struct
import subprocess
from pathlib import Path
from typing import Dict, Tuple
import pymupdf
from docx import Document as DocxDocument
from fastapi import HTTPException
from pptx import Presentation
from app.services.text_cleaner import count_tamil_chars, sanitize_extracted_text

logger = logging.getLogger(__name__)

ALLOWED_EXTENSIONS = {".pdf", ".pptx", ".docx", ".txt"}
MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024  # 50 MB

_TAMIL_CONSONANTS_BY_GLYPH = {
    "ka": "\u0b95",
    "nga": "\u0b99",
    "ca": "\u0b9a",
    "ja": "\u0b9c",
    "nya": "\u0b9e",
    "tta": "\u0b9f",
    "nna": "\u0ba3",
    "ta": "\u0ba4",
    "na": "\u0ba8",
    "nnna": "\u0ba9",
    "pa": "\u0baa",
    "ma": "\u0bae",
    "ya": "\u0baf",
    "ra": "\u0bb0",
    "rra": "\u0bb1",
    "la": "\u0bb2",
    "lla": "\u0bb3",
    "llla": "\u0bb4",
    "va": "\u0bb5",
    "sha": "\u0bb6",
    "ssa": "\u0bb7",
    "sa": "\u0bb8",
    "ha": "\u0bb9",
    "tcha": "\u0b95\u0bcd\u0bb7",
    "kssa": "\u0b95\u0bcd\u0bb7",
}

_SUSPECT_INDIC_RE = re.compile(r"[\u0C80-\u0D7F]")
_VISUAL_PRE_VOWEL_RE = re.compile(r"([\u0bc6\u0bc7\u0bc8])(\u0b95\u0bcd\u0bb7|[\u0b95-\u0bb9])")
_ORPHAN_HALANT_WRAP_RE = re.compile(
    r"(?<=[\u0B80-\u0BFF])\n+([\u0B95-\u0BB9]\u0BCD(?=[\s,.;:!?)]|$))"
)


def _tamil_glyph_name_to_unicode(name: str) -> str | None:
    """Translate Noto/Adobe TrueType 'post' Tamil ligature glyph names to Unicode."""
    if name == "shritamil":
        return "\u0bb8\u0bcd\u0bb0\u0bc0"
    if name == "tchatamil":
        return "\u0b95\u0bcd\u0bb7"
    if name.startswith("ivowelsign") and name.endswith("tamil"):
        return "\u0bbf"
    if name.startswith("iivowelsign") and name.endswith("tamil"):
        return "\u0bc0"
    if name.startswith("uvowelsign") and name.endswith("tamil"):
        return "\u0bc1"
    if name.startswith("uuvowelsign") and name.endswith("tamil"):
        return "\u0bc2"
    if name.endswith("prehalftamil"):
        base = name[: -len("prehalftamil")]
        consonant = _TAMIL_CONSONANTS_BY_GLYPH.get(base)
        return f"{consonant}\u0bcd" if consonant else None

    for suffix, vowel in (
        ("iivowelsigntamil", "\u0bc0"),
        ("ivowelsigntamil", "\u0bbf"),
        ("uuvowelsigntamil", "\u0bc2"),
        ("uvowelsigntamil", "\u0bc1"),
    ):
        if name.endswith(suffix):
            base = name[: -len(suffix)]
            consonant = _TAMIL_CONSONANTS_BY_GLYPH.get(base)
            return f"{consonant}{vowel}" if consonant else None
    return None


def _extract_tamil_gid_map_from_fonts(doc: pymupdf.Document) -> Dict[int, str]:
    """
    Inspect embedded TTF/OTF fonts' 'post' tables to build a fallback map from
    unmapped CID/GID codepoints (outside U+0B80..0BFF) to proper Tamil Unicode.
    """
    gid_map: Dict[int, str] = {}
    seen_xrefs = set()

    for page in doc:
        for font_info in page.get_fonts():
            xref = font_info[0]
            if xref <= 0 or xref in seen_xrefs:
                continue
            seen_xrefs.add(xref)
            try:
                _, ext, _, buf = doc.extract_font(xref)
            except Exception:
                continue
            if not buf or ext not in ("ttf", "otf") or len(buf) < 16:
                continue

            try:
                num_tables = struct.unpack(">H", buf[4:6])[0]
                post_off = post_len = 0
                for idx in range(num_tables):
                    off = 12 + idx * 16
                    if off + 16 <= len(buf) and buf[off : off + 4] == b"post":
                        post_off, post_len = struct.unpack(">II", buf[off + 8 : off + 16])
                        break
                if post_len <= 34 or post_off + post_len > len(buf):
                    continue

                post_data = buf[post_off : post_off + post_len]
                version = struct.unpack(">I", post_data[:4])[0]
                if version != 0x00020000:
                    continue

                num_glyphs = struct.unpack(">H", post_data[32:34])[0]
                if 34 + 2 * num_glyphs > len(post_data):
                    continue
                indices = struct.unpack(f">{num_glyphs}H", post_data[34 : 34 + 2 * num_glyphs])
                pos = 34 + 2 * num_glyphs
                extra_names = []
                while pos < len(post_data):
                    slen = post_data[pos]
                    extra_names.append(post_data[pos + 1 : pos + 1 + slen].decode("ascii", errors="replace"))
                    pos += 1 + slen

                for gid in range(num_glyphs):
                    # Skip ranges that don't collide with unmapped Identity-H fallback (e.g. keep 0x0B80..0BFF intact)
                    if 0x0B80 <= gid <= 0x0BFF or gid < 0x0C80:
                        continue
                    nidx = indices[gid]
                    if nidx < 258 or (nidx - 258) >= len(extra_names):
                        continue
                    gname = extra_names[nidx - 258]
                    if "tamil" not in gname:
                        continue
                    mapped = _tamil_glyph_name_to_unicode(gname)
                    if mapped:
                        gid_map[gid] = mapped
            except Exception:
                continue

    return gid_map


def _repair_visual_tamil_text(text: str, trans_table: Dict[int, str]) -> str:
    """Apply font-derived CID->Tamil translation and reorder visual left-side vowel signs."""
    repaired = text.translate(trans_table)
    repaired = _VISUAL_PRE_VOWEL_RE.sub(r"\2\1", repaired)
    repaired = (
        repaired.replace("\u0bc6\u0bbe", "\u0bca")
        .replace("\u0bc7\u0bbe", "\u0bcb")
        .replace("\u0bc6\u0bd7", "\u0bcc")
    )
    repaired = _ORPHAN_HALANT_WRAP_RE.sub(r"\1", repaired)
    return repaired


def _try_local_tesseract_tamil_ocr(doc: pymupdf.Document) -> str | None:
    """
    Attempt optional, zero-cost local Tesseract OCR if both 'tesseract' binary and
    the Tamil ('tam') language pack are installed on the machine.
    """
    tesseract_cmd = shutil.which("tesseract")
    if not tesseract_cmd:
        return None

    try:
        langs_proc = subprocess.run(
            [tesseract_cmd, "--list-langs"],
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        available_langs = {line.strip().lower() for line in (langs_proc.stdout or "").splitlines()}
        if "tam" not in available_langs:
            return None
    except Exception:
        return None

    ocr_pages = []
    lang_arg = "tam+eng" if "eng" in available_langs else "tam"
    for idx, page in enumerate(doc, start=1):
        try:
            pix = page.get_pixmap(dpi=200)
            img_bytes = pix.tobytes("png")
            proc = subprocess.run(
                [tesseract_cmd, "stdin", "stdout", "-l", lang_arg],
                input=img_bytes,
                capture_output=True,
                timeout=45,
                check=False,
            )
            page_txt = sanitize_extracted_text(
                proc.stdout.decode("utf-8", errors="replace"),
                stage="pdf_ocr",
            ).strip()
            if page_txt:
                ocr_pages.append(f"[Page {idx}]\n{page_txt}")
        except Exception as exc:
            logger.warning("Tesseract OCR failed on page %d: %s", idx, exc)

    return "\n\n".join(ocr_pages).strip() if ocr_pages else None


def get_file_extension(filename: str) -> str:
    return Path(filename or "").suffix.lower()


def validate_upload(filename: str, content: bytes) -> str:
    """Validate extension, non-empty content, and max file size. Returns file_type ('pdf', etc.)."""
    ext = get_file_extension(filename)
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file format. Allowed formats: PDF, PPTX, DOCX, and TXT.",
        )

    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    if len(content) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=413,
            detail="File exceeds the 50 MB maximum size limit.",
        )

    return ext.lstrip(".")


def save_uploaded_file(upload_dir: Path, document_id: str, file_type: str, content: bytes) -> Path:
    """Persist uploaded bytes to disk under a unique document ID and format extension."""
    file_path = upload_dir / f"{document_id}.{file_type}"
    file_path.write_bytes(content)
    return file_path


def save_pdf_file(upload_dir: Path, document_id: str, content: bytes) -> Path:
    """Backward-compatible wrapper for saving PDF bytes."""
    return save_uploaded_file(upload_dir, document_id, "pdf", content)


def delete_uploaded_file(upload_dir: Path, document_id: str) -> None:
    """Remove any stored file on disk matching document_id.* safely."""
    for path in upload_dir.glob(f"{document_id}.*"):
        path.unlink(missing_ok=True)


def extract_text_from_pdf(content: bytes) -> Tuple[str, int]:
    """
    Extract text and page count from PDF bytes using PyMuPDF, safely strip NUL bytes,
    repair incomplete ToUnicode Tamil Identity-H fonts via embedded 'post' glyph tables
    when needed, and fall back cleanly for scanned/corrupted PDFs.
    """
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    try:
        doc = pymupdf.open(stream=content, filetype="pdf")
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid or corrupted PDF file: {str(exc)}",
        ) from exc

    try:
        page_count = doc.page_count
        raw_pages: list[tuple[int, str]] = []
        has_images = False

        for idx, page in enumerate(doc, start=1):
            raw_text = page.get_text("text")
            if raw_text and raw_text.strip():
                raw_pages.append((idx, raw_text))
            if not has_images and idx <= 5 and page.get_images():
                has_images = True

        combined_sample = "\n".join(txt for _, txt in raw_pages)[:100000]
        tamil_in_sample = count_tamil_chars(combined_sample)
        suspect_indic_count = len(_SUSPECT_INDIC_RE.findall(combined_sample))

        trans_table: Dict[int, str] | None = None
        if tamil_in_sample > 0 and suspect_indic_count >= 5:
            gid_map = _extract_tamil_gid_map_from_fonts(doc)
            if gid_map:
                trans_table = str.maketrans(gid_map)
                logger.info(
                    "Detected incomplete Tamil ToUnicode CMap (%d unmapped font glyphs); applying post-table recovery.",
                    len(gid_map),
                )

        pages_text = []
        for idx, raw_text in raw_pages:
            cleaned = sanitize_extracted_text(raw_text, stage="pdf_extraction")
            if trans_table is not None:
                cleaned = _repair_visual_tamil_text(cleaned, trans_table)
                cleaned = sanitize_extracted_text(cleaned, stage="pdf_tamil_repair")
            cleaned = cleaned.strip()
            if cleaned:
                pages_text.append(f"[Page {idx}]\n{cleaned}")

        full_text = "\n\n".join(pages_text).strip()

        if not full_text:
            if has_images:
                ocr_text = _try_local_tesseract_tamil_ocr(doc)
                if ocr_text:
                    return ocr_text, page_count
                raise HTTPException(
                    status_code=400,
                    detail=(
                        "This PDF appears to be scanned or image-based with no searchable text. "
                        "Local Tamil OCR requires Tesseract OCR with the Tamil language pack "
                        "(tam.traineddata / '-l tam+eng'), which is not installed."
                    ),
                )
            raise HTTPException(
                status_code=400,
                detail="No readable text found in this PDF. Please upload a searchable text-based PDF.",
            )

        non_ws_len = max(1, sum(1 for ch in full_text if not ch.isspace()))
        repl_ratio = full_text.count("\ufffd") / non_ws_len
        if repl_ratio > 0.25 and count_tamil_chars(full_text) < 20:
            raise HTTPException(
                status_code=400,
                detail="Unable to recover readable text from this PDF due to corrupted font encoding.",
            )

        return full_text, page_count
    finally:
        doc.close()


def extract_text_from_pptx(content: bytes) -> Tuple[str, int]:
    """Extract text and slide count from PPTX bytes using python-pptx."""
    try:
        prs = Presentation(io.BytesIO(content))
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid or corrupted PPTX file: {str(exc)}",
        ) from exc

    slide_count = len(prs.slides)
    slides_text = []
    for idx, slide in enumerate(prs.slides, start=1):
        parts = []
        for shape in slide.shapes:
            if shape.has_text_frame:
                txt = shape.text_frame.text.strip()
                if txt:
                    parts.append(txt)
            if shape.has_table:
                for row in shape.table.rows:
                    row_text = " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
                    if row_text:
                        parts.append(row_text)
        if parts:
            slides_text.append(f"[Slide {idx}]\n" + "\n".join(parts))

    full_text = sanitize_extracted_text(
        "\n\n".join(slides_text).strip(), stage="pptx_extraction"
    )
    if not full_text:
        raise HTTPException(
            status_code=400,
            detail="No readable text found in this PPTX file.",
        )

    return full_text, slide_count


def extract_text_from_docx(content: bytes) -> Tuple[str, int]:
    """Extract paragraphs and tables from DOCX bytes using python-docx."""
    try:
        doc = DocxDocument(io.BytesIO(content))
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid or corrupted DOCX file: {str(exc)}",
        ) from exc

    blocks = []
    for para in doc.paragraphs:
        txt = para.text.strip()
        if txt:
            blocks.append(txt)

    for table in doc.tables:
        for row in table.rows:
            row_text = " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
            if row_text:
                blocks.append(row_text)

    full_text = sanitize_extracted_text(
        "\n\n".join(blocks).strip(), stage="docx_extraction"
    )
    if not full_text:
        raise HTTPException(
            status_code=400,
            detail="No readable text found in this DOCX file.",
        )

    section_count = max(1, len(doc.sections))
    return full_text, section_count


def extract_text_from_txt(content: bytes) -> Tuple[str, int]:
    """Decode plain text bytes (UTF-8 with fallback) and count logical sections."""
    text = ""
    for encoding in ("utf-8", "utf-8-sig", "cp1252", "latin-1"):
        try:
            text = content.decode(encoding)
            break
        except UnicodeDecodeError:
            continue

    full_text = sanitize_extracted_text(text.strip(), stage="txt_extraction")
    if not full_text:
        raise HTTPException(
            status_code=400,
            detail="No readable text found in this TXT file.",
        )

    paragraphs = [p for p in full_text.split("\n\n") if p.strip()]
    section_count = max(1, len(paragraphs))
    return full_text, section_count


def extract_text_from_file(filename: str, content: bytes) -> Tuple[str, int, str]:
    """Validate and extract text from PDF, PPTX, DOCX, or TXT files."""
    file_type = validate_upload(filename, content)

    if file_type == "pdf":
        full_text, count = extract_text_from_pdf(content)
    elif file_type == "pptx":
        full_text, count = extract_text_from_pptx(content)
    elif file_type == "docx":
        full_text, count = extract_text_from_docx(content)
    else:
        full_text, count = extract_text_from_txt(content)

    full_text = sanitize_extracted_text(full_text, stage="file_extraction")
    return full_text, count, file_type
