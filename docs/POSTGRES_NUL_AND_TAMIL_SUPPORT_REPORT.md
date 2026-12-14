# ExamMind AI — Targeted Fix Report: PostgreSQL NUL-Byte Error & Tamil Language Support

## 1. Executive Summary

This targeted maintenance update resolves two blocking issues in the existing ExamMind AI application without redesigning the UI, modifying unrelated Phase 5/Phase 6 modules, changing database schemas, adding authentication, or deleting existing project data:

1. **PostgreSQL NUL (`\x00`) Byte Rejection (`psycopg.DataError`)**: Eliminated `0x00` bytes extracted from PDFs (specifically `Lakshmikanth Indian polity 8th edition (1).pdf`) via a centralized, Unicode-safe sanitization pipeline (`sanitize_extracted_text`) applied across extraction, topic processing, RAG indexing, API preview handling, and SQLAlchemy persistence, paired with explicit transaction rollback and orphan-artifact cleanup.
2. **End-to-End Tamil Language Support**: Diagnosed and repaired incomplete `/ToUnicode` Identity-H font mappings (`AZICKT+NotoSans-Regular`) using embedded TrueType `'post'` glyph tables, restored visual-to-logical Tamil Unicode order, validated and integrated multilingual semantic embeddings (`sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`) in a separate versioned ChromaDB collection, and extended Topic Extraction, AI Teaching (including TTS language routing), MCQ Generation/Evaluation, and Document Chatbot RAG workflows for Tamil, English, and Mixed Tamil–English content.

---

## 2. Scope & Preservation Compliance

All project preservation constraints were upheld:
- No frontend visual redesign (UI components, Tailwind palette, layout, and navigation untouched).
- No authentication added.
- No Alembic schema migration or existing table alteration required.
- Existing ChromaDB collection `examind_documents` (`10,530` vectors), SQLite backup (`backend/examindai.db.backup`, `729,088` bytes), PostgreSQL database (`examindai`), and `backend/uploads/` files (`3` PDFs) remain preserved.

---

## 3. Exact Files Inspected

### Backend
- `backend/app/api/routes.py`
- `backend/app/db/database.py`
- `backend/app/db/models.py`
- `backend/app/core/config.py`
- `backend/app/main.py`
- `backend/app/models/schemas.py`
- `backend/app/services/store.py`
- `backend/app/services/pdf_service.py`
- `backend/app/services/topic_service.py`
- `backend/app/services/rag_service.py`
- `backend/app/services/teach_service.py`
- `backend/app/services/mcq_service.py`
- `backend/app/services/chat_service.py`
- `backend/app/services/gemini_service.py`
- `backend/requirements.txt`

### Uploaded Data & Storage
- `backend/uploads/12519d30-d201-4193-8b26-886d4d2b99ea.pdf` (20,507,498 bytes, 1,073 pages)
- `backend/chroma_db/`
- `backend/examindai.db` & `backend/examindai.db.backup`

### Frontend
- `frontend/src/components/TopicTeaching.jsx`
- `frontend/src/services/voiceService.js`
- `frontend/src/utils/lessonParser.js`

---

## 4. Exact Files Created & Modified

| Action | File | Purpose |
|---|---|---|
| Created | `backend/app/services/text_cleaner.py` | Shared NUL-byte & surrogate cleaner (`sanitize_extracted_text`), Tamil script counters (`count_tamil_chars`, `has_tamil_content`), and `detect_document_language()`. |
| Created | `backend/tests/test_tamil_and_nul_fix.py` | Automated `unittest` suite (12 cases) covering NUL removal, Tamil NFC preservation, PDF/OCR/corruption handling, PostgreSQL roundtrips, API upload rollback, multilingual RAG, and mocked AI services. |
| Created | `docs/POSTGRES_NUL_AND_TAMIL_SUPPORT_REPORT.md` | This completion & verification report. |
| Modified | `backend/app/services/pdf_service.py` | NUL cleanup across PDF/PPTX/DOCX/TXT, embedded `'post'`-table Tamil CID reconstruction, visual-to-logical matra reordering, scanned-PDF detection + optional local Tesseract (`tam+eng`) check, corrupted-encoding rejection. |
| Modified | `backend/app/services/store.py` | Sanitization of persisted text & JSON fields (`save_document`, `_serialize_topics`, `save_test`) plus explicit `db.rollback()` error handling on `SQLAlchemyError`. |
| Modified | `backend/app/api/routes.py` | Upload-stage sanitization (`filename`, `full_text`, `text_preview`) and `try/except` cleanup of newly written upload files & Chroma vectors if database persistence fails. |
| Modified | `backend/app/services/rag_service.py` | Preserved `examind_documents` (`all-MiniLM-L6-v2`); added versioned `examind_documents_multilingual_v1` (`paraphrase-multilingual-MiniLM-L12-v2`); batched upserts (`500` chunks/batch); added Tamil Unicode & stem keyword re-ranking; cross-collection vector deletion. |
| Modified | `backend/app/services/topic_service.py` | Tamil/Mixed/English prompt branching, duplicate topic removal, expanded `_sample_text` (`18,000` chars), and output sanitization. |
| Modified | `backend/app/services/teach_service.py` | Simple Tamil lesson & follow-up doubt instructions with bilingual section headings (`### 1. ... (Simple Definition)`) and bracketed English technical terms. |
| Modified | `backend/app/services/mcq_service.py` | Tamil MCQ question/options/explanation generation grounded in RAG chunks while retaining hidden answer keys and scoring schema. |
| Modified | `backend/app/services/chat_service.py` | Language-matched Tamil/English/Mixed RAG chatbot prompts with honest out-of-scope Tamil fallback message. |
| Modified | `frontend/src/utils/lessonParser.js` | Non-UI fix: `splitIntoSentences` now recognizes Tamil characters (`\u0B80-\u0BFF`) at sentence starts. |
| Modified | `frontend/src/services/voiceService.js` | Non-UI fix: `SpeechSynthesisUtterance` detects Tamil text and assigns a Tamil voice / `ta-IN` instead of forcing an `en-US` voice. |

---

## 5. Root Cause Analysis

### 5.1 PostgreSQL NUL Byte (`0x00`) Failure
Inspecting `backend/uploads/12519d30-d201-4193-8b26-886d4d2b99ea.pdf` (`Lakshmikanth Indian polity 8th edition (1).pdf`):
- PyMuPDF raw extraction yielded **2,078,475 characters**, containing **19 literal NUL (`\x00`) bytes** (4 on page 116 and 15 on page 916).
- Inspection of the PDF `/ToUnicode` stream (`xref 12`) for font `AZICKT+NotoSans-Regular` (`Type0`, `/Encoding /Identity-H`) confirmed that glyph ID `<0001>` (`std_0`) explicitly maps to `<0000>` (`\x00`).
- Because `pdf_service.py`, `routes.py`, and `store.py` passed raw extracted strings directly into `db.commit()`, PostgreSQL rejected the UTF-8 `Text` column with `psycopg.DataError: PostgreSQL text fields cannot contain NUL (0x00) bytes`, while leaving previously written PDF files and ChromaDB vectors orphaned.

### 5.2 Corrupted Tamil Text Extraction (Non-OCR Cause)
- Visually rendering Page 17 confirmed crisp Tamil text (`அத்தியாயம் 1 வரலாற்றுப் பின்னணி`), proving the PDF is **searchable vector text, not scanned**.
- However, PyMuPDF raw output extracted `அംதൔயாயആ 1 வரலாഉഽഅ ப൓ഄனணி` (mixing Tamil base letters with **Malayalam/Kannada codepoints `U+0C80–U+0D7F`**, ~663 chars on Page 17 alone).
- Inspection of the embedded font (`xref 6` / `xref 10`) showed:
  1. `/ToUnicode` mapped only base Tamil glyphs (`<0CB2>..<0CF9> -> U+0B82..0BFA`) and **omitted 81+ shaped Tamil ligature/pre-half/vowel glyphs (`0x0CFA..0x0D56`)**. PyMuPDF therefore emitted raw CIDs (`U+0CFA..0x0D56`), colliding with Malayalam/Kannada Unicode blocks.
  2. The OpenType stream emitted Tamil left-side matras (`ெ` `\u0BC6`, `ே` `\u0BC7`, `ை` `\u0BC8`) in visual left-to-right order before their consonant (`ெபரு` instead of `பெரு`).
  3. The embedded TTF's `'post'` table (format `0x20000`, 3,415 glyphs) retained exact Adobe/Noto glyph names (`taprehalftamil`, `ivowelsign2tamil`, `kauvowelsigntamil`, `lllauvowelsigntamil`, `shritamil`, etc.), enabling deterministic **100% font-table recovery** without OCR.

---

## 6. NUL Cleaning & Unicode Preservation Details

- Implemented in `backend/app/services/text_cleaner.py` via `sanitize_extracted_text(text, stage, normalize=True)`:
  1. Counts `\x00` occurrences, removes them without touching surrounding characters, and logs `WARNING: Removed <N> NUL (0x00) character(s) during stage '<stage>'`.
  2. Strips invalid UTF-16 surrogates (`[\ud800-\udfff]`).
  3. Applies Unicode **`NFC`** normalization only (`unicodedata.normalize("NFC", ...)`), never `NFKC`, preserving all Tamil consonants, vowel signs, pulli (`\u0BCD`), combining sequences, English text, numbers, punctuation, and newlines.
- Full-document recovery benchmark on all **1,073 pages** of `12519d30-d201-4193-8b26-886d4d2b99ea.pdf`:
  - Extraction + recovery runtime: **`6.61s`**
  - Extracted length: **`2,610,167` characters** (`2,140,295` Tamil Unicode characters)
  - Remaining Malayalam/Kannada fallback characters: **`0`**
  - Remaining NUL bytes: **`0`**

### Scanned & Corrupted PDF Safeguards
- **Image-only PDFs:** Detected when extracted text is empty while pages contain images (`page.get_images()`). Checks for local `tesseract` binary + `tam` traineddata (`tesseract --list-langs`). If unavailable, raises HTTP `400` explicitly identifying `tam.traineddata` rather than calling paid APIs or fabricating text.
- **Unrecoverable replacement-character corruption:** Rejects documents with `>25%` `U+FFFD` replacement characters and `<20` recovered Tamil characters cleanly via HTTP `400`.
- **Clean Unicode PDFs/DOCX/TXT:** `_repair_visual_tamil_text()` only runs when incomplete-`ToUnicode` Indic fallback glyphs (`U+0C80..0x0D7F`) co-occur with Tamil in a PDF whose font `'post'` table defines Tamil ligature glyphs—preventing any alteration to properly encoded UTF-8 Tamil files.

---

## 7. Multilingual Embedding Evaluation & RAG Architecture

### Empirical Comparison on Reconstructed Lakshmikanth Tamil Chunks (10-page slice)

| Query | `all-MiniLM-L6-v2` (Existing) | `paraphrase-multilingual-MiniLM-L12-v2` (Selected) |
|---|---|---|
| `வரலாற்றுப் பின்னணி கம்பெனி ஆட்சி` (pure Tamil) | `sim=0.0776` (near noise floor `0.0731`) | **`sim=0.7526` (`p.17` rank #1)** |
| `1773 ஒழுங்குமுறைச் சட்டத்தின் முக்கிய அம்சங்கள் என்ன?` | `sim=0.6473` (digit-driven `1773` match) | **`sim=0.6893` / `0.6851` (`p.19`, `p.17` top-2)** |
| CPU Encoding Throughput (200 chunks) | Baseline | **`6.44s` (`31.1 chunks/s`; ~`112.7s` est. for 3,500 chunks)** |

### Safe Dual-Collection Strategy
- **`examind_documents`** (`all-MiniLM-L6-v2`): Preserved untouched for all existing embeddings (`10,530` vectors) and English-only document uploads.
- **`examind_documents_multilingual_v1`** (`sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`): Versioned collection used automatically whenever `has_tamil_content(clean_text)` detects Tamil/mixed content, upserted in safe `500`-chunk batches.
- **Hybrid Re-Ranking:** `_extract_search_keywords` indexes both English words `[a-zA-Z0-9]{3,}` and Tamil tokens `[\u0B80-\u0BFF]{2,}` plus 5-character Tamil stem prefixes to match agglutinative Tamil inflections (verified via Citizenship `Page 115` retrieval).

---

## 8. Verification & Test Results

### 8.1 Automated Backend & PostgreSQL Suite (`backend/tests/test_tamil_and_nul_fix.py`)
Command: `.\backend\venv\Scripts\python.exe backend\tests\test_tamil_and_nul_fix.py`  
Result: **Ran 12 tests in `14.669s` — OK (0 failures, 0 errors)**

| Test Case | Outcome | Key Assertion Verified |
|---|---|---|
| `test_nul_removal_and_logging` | PASS | Strips 3 `\x00` bytes, preserves Tamil+English newlines, logs exact count & stage |
| `test_tamil_unicode_and_nfc_preservation` | PASS | Preserves vowel signs, pulli `\u0BCD`, `க்ஷ`, `ஸ்ரீ` under NFC |
| `test_mixed_language_detection` | PASS | Classifies `english`, `tamil`, and `mixed` accurately |
| `test_empty_and_corrupted_pdf` | PASS | Raises HTTP `400` on empty/corrupted streams |
| `test_scanned_image_pdf_reports_missing_tamil_ocr` | PASS | Raises HTTP `400` naming `tam.traineddata` when Tesseract Tamil OCR missing |
| `test_english_pdf_and_postgres_roundtrip` | PASS | Extracts PDF, strips `\x00` in DB store, persists/reads in PostgreSQL |
| `test_actual_lakshmikanth_tamil_pdf_and_postgres_persistence` | PASS | Extracts 1,073 pages (`>2M` chars), strips `4 + 15` NULs, recovers `"வரலாற்றுப் பின்னணி"` & `"கம்பெனி ஆட்சி"`, 0 `\u0d54`/`\u0d02`, PostgreSQL save/load OK |
| `test_health_and_upload_rollback_on_db_error` | PASS | Simulates `SQLAlchemyError` -> returns HTTP `500` with orphan cleanup |
| `test_tamil_topic_extraction_validation` | PASS | Validates Tamil topics & case/whitespace deduplication |
| `test_tamil_rag_indexing_retrieval_teach_mcq_and_chat` | PASS | Verifies multilingual RAG (`Page 115` top hit), Tamil Teaching/MCQ/Chat prompts & hidden answers pre-submit |
| `test_english_chatbot_preserved` | PASS | Verifies English doc routes via `examind_documents` + English guidelines |
| `test_existing_chromadb_collection_preserved` | PASS | Verifies `examind_documents` count remains `10,530` |

### 8.2 Live Gemini End-to-End Smoke Verification (Reconstructed Lakshmikanth Ch. 1 Slice)
Executed live Gemini calls against a 14,000-char Chapter 1 slice (`[Page 16]`+) with cleanup of temporary vectors afterward:
- **Chunking/Indexing:** Indexed 22 chunks into `examind_documents_multilingual_v1`.
- **Topics:** Extracted `வரலாற்றுப் பின்னணி`, `பட்டயச் சட்டங்கள் மற்றும் பிற சட்டங்கள்`, `பிரிட்டிஷ் முடியாட்சி ஆட்சி மற்றும் இந்திய கவுன்சில்கள் சட்டம்`.
- **AI Teaching:** Returned beginner Tamil lesson structured with `### 1. எளிய விளக்கம் (Simple Definition)` and bracketed English terminology.
- **MCQ Generation & Evaluation:** Generated Tamil MCQ (`பிரிட்டிஷார் எந்த ஆண்டில் வர்த்தகர்களாக இந்தியாவிற்கு வந்தனர்?`), hid answers prior to submission, and returned Tamil evaluation explanation.
- **Document Chatbot:** Answered Tamil query grounded in chunks with `[Chunk 9]` citation and honestly stated in Tamil when full 1773 Act details fell outside the 14k sample.

### 8.3 Frontend Build Verification
Command: `cd frontend; npm run lint; npm run build`
- `oxlint`: **0 errors** (`5` pre-existing React hook warnings unchanged across `ChatbotSection.jsx`, `McqSection.jsx`, `TopicTeaching.jsx`).
- `vite build`: **Exited `0`** (`2,815` modules transformed, built in `1.37s`).

---

## 9. Storage Integrity Check After Completion
Verified directly against PostgreSQL, ChromaDB, and filesystem:
- PostgreSQL `examindai`: `0` leftover test rows (`documents: 0`, `mcq_tests: 0`).
- ChromaDB `examind_documents`: **`10,530` vectors preserved**.
- ChromaDB `examind_documents_multilingual_v1`: **`0` vectors** (temporary test vectors cleaned up).
- SQLite backup `backend/examindai.db.backup`: **Present (`729,088` bytes)**.
- Uploaded PDFs in `backend/uploads/`: **3 files preserved**.

---

## 10. Known Limitations & Next Action for User
1. **Re-uploading Lakshmikanth PDF**: Because prior upload attempts rolled back on PostgreSQL before this fix, `documents` is currently empty. Uploading `Lakshmikanth Indian polity 8th edition (1).pdf` from the UI will now succeed and persist in PostgreSQL + `examind_documents_multilingual_v1`; expect ~2 minutes on CPU to embed ~3,500+ chunks.
2. **Scanned Tamil PDFs**: Fully image-only Tamil PDFs require installing local Tesseract OCR with the `tam` (`tam.traineddata`) language pack.
3. **Browser Tamil TTS**: On Windows without an installed `ta-IN` Speech Synthesis voice, browser TTS may fall back silently or skip Tamil utterances unless an OS/browser Tamil voice pack is present.
4. **Occasional PDF Layout Line Breaks**: Rarely, MuPDF splits non-halant Tamil syllables across lines where the source PDF places wide glyph gaps (e.g., `த்தையும்` on Page 916).
