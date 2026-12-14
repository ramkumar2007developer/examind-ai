import logging
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
import pymupdf
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.exc import SQLAlchemyError

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402
from app.services.chat_service import answer_document_question  # noqa: E402
from app.services.mcq_service import (  # noqa: E402
    evaluate_mcq_submission,
    generate_mcqs_for_topic,
    to_public_mcq_response,
)
from app.services.pdf_service import extract_text_from_pdf  # noqa: E402
from app.services.rag_service import (  # noqa: E402
    delete_document_vectors,
    get_collection,
    index_document,
    retrieve_relevant_chunks_with_sources,
)
from app.services.store import store  # noqa: E402
from app.services.teach_service import teach_topic  # noqa: E402
from app.services.text_cleaner import (  # noqa: E402
    count_tamil_chars,
    detect_document_language,
    sanitize_extracted_text,
)
from app.services.topic_service import extract_topics_from_text  # noqa: E402


def _make_text_pdf_bytes(lines: list[str]) -> bytes:
    """Create a minimal in-memory searchable PDF for tests (English text)."""
    doc = pymupdf.open()
    page = doc.new_page()
    y = 72
    for line in lines:
        page.insert_text((72, y), line, fontsize=11)
        y += 18
    buf = doc.tobytes()
    doc.close()
    return buf


def _make_image_only_pdf_bytes() -> bytes:
    """Create an image-only scanned PDF with zero extractable text."""
    pix = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 200, 100), False)
    pix.clear_with(255)
    img_bytes = pix.tobytes("png")
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_image(pymupdf.Rect(50, 50, 250, 150), stream=img_bytes)
    buf = doc.tobytes()
    doc.close()
    return buf


class TestTextCleanerAndLanguage(unittest.TestCase):
    def test_nul_removal_and_logging(self):
        sample = "அத்தியாயம்\x00 1\x00\x00 வரலாறு\nIndian Polity\r\nSection 2."
        with self.assertLogs("app.services.text_cleaner", level="WARNING") as cm:
            cleaned = sanitize_extracted_text(sample, stage="unit_test")
        self.assertNotIn("\x00", cleaned)
        self.assertIn("Removed 3 NUL (0x00) character(s) during stage 'unit_test'", cm.output[0])
        self.assertIn("அத்தியாயம் 1 வரலாறு\nIndian Polity\r\nSection 2.", cleaned)

    def test_tamil_unicode_and_nfc_preservation(self):
        # All vowel signs, consonants, pulli (\u0BCD), and Grantha conjuncts preserved
        tamil = "அரசியலமைப்பின் வரலாற்றுப் பின்னணி — க்ஷ, ஸ்ரீ, ஒழுங்குமுறைச் சட்டம் (1773)!"
        # Decomposed NFD form should normalize back cleanly under NFC
        cleaned = sanitize_extracted_text(tamil, stage="nfc_check")
        self.assertEqual(cleaned, tamil)
        self.assertGreater(count_tamil_chars(cleaned), 40)

    def test_mixed_language_detection(self):
        self.assertEqual(
            detect_document_language("This is an English Constitutional Law study guide."),
            "english",
        )
        self.assertEqual(
            detect_document_language("இந்திய அரசியலமைப்பின் வரலாற்றுப் பின்னணி மற்றும் முக்கிய அம்சங்கள்."),
            "tamil",
        )
        self.assertEqual(
            detect_document_language(
                "இந்திய அரசியலமைப்பு - Historical Background of the Constitution of India. "
                "Regulating Act 1773 laid central administration foundations in British India."
            ),
            "mixed",
        )


class TestPdfExtractionAndPostgres(unittest.TestCase):
    def test_empty_and_corrupted_pdf(self):
        with self.assertRaises(HTTPException) as ctx_empty:
            extract_text_from_pdf(b"")
        self.assertEqual(ctx_empty.exception.status_code, 400)

        with self.assertRaises(HTTPException) as ctx_bad:
            extract_text_from_pdf(b"not-a-valid-pdf-stream-12345")
        self.assertEqual(ctx_bad.exception.status_code, 400)

    def test_scanned_image_pdf_reports_missing_tamil_ocr(self):
        scanned_bytes = _make_image_only_pdf_bytes()
        with patch("app.services.pdf_service._try_local_tesseract_tamil_ocr", return_value=None):
            with self.assertRaises(HTTPException) as ctx:
                extract_text_from_pdf(scanned_bytes)
        self.assertEqual(ctx.exception.status_code, 400)
        self.assertIn("tam.traineddata", ctx.exception.detail)

    def test_english_pdf_and_postgres_roundtrip(self):
        pdf_bytes = _make_text_pdf_bytes([
            "Indian Polity Chapter 1",
            "Regulating Act of 1773 established central administration in India.",
        ])
        full_text, pages = extract_text_from_pdf(pdf_bytes)
        self.assertEqual(pages, 1)
        self.assertIn("Regulating Act of 1773", full_text)

        doc_id = "__test_en_doc_phase_fix__"
        try:
            store.save_document(
                doc_id,
                {
                    "document_id": doc_id,
                    "filename": "test_en.pdf",
                    "file_type": "pdf",
                    "page_count": pages,
                    "char_count": len(full_text),
                    "full_text": full_text + "\x00",
                    "text_preview": full_text[:100] + "\x00",
                    "topics": [],
                    "chunk_count": 1,
                },
            )
            loaded = store.get_document(doc_id)
            self.assertIsNotNone(loaded)
            self.assertNotIn("\x00", loaded["full_text"])
        finally:
            store.delete_document(doc_id)

    def test_actual_lakshmikanth_tamil_pdf_and_postgres_persistence(self):
        lak_path = BACKEND_DIR / "uploads" / "12519d30-d201-4193-8b26-886d4d2b99ea.pdf"
        if not lak_path.exists():
            self.skipTest("Lakshmikanth PDF not present in backend/uploads/")

        full_text, page_count = extract_text_from_pdf(lak_path.read_bytes())
        self.assertEqual(page_count, 1073)
        self.assertGreater(len(full_text), 2_000_000)
        self.assertNotIn("\x00", full_text)
        # Ensure reconstructed clean Tamil appears and broken Malayalam fallback codepoints are gone
        self.assertIn("வரலாற்றுப் பின்னணி", full_text)
        self.assertIn("கம்பெனி ஆட்சி", full_text)
        self.assertNotIn("\u0d54", full_text)
        self.assertNotIn("\u0d02", full_text)

        doc_id = "__test_lakshmikanth_pg__"
        try:
            store.save_document(
                doc_id,
                {
                    "document_id": doc_id,
                    "filename": "Lakshmikanth_Test.pdf",
                    "file_type": "pdf",
                    "page_count": page_count,
                    "char_count": len(full_text),
                    "full_text": full_text,
                    "text_preview": full_text[:1500],
                    "topics": [{"title": "வரலாற்றுப் பின்னணி", "subtopics": ["கம்பெனி ஆட்சி"]}],
                    "chunk_count": 0,
                },
            )
            loaded = store.get_document(doc_id)
            self.assertIsNotNone(loaded)
            self.assertEqual(loaded["page_count"], 1073)
            self.assertIn("வரலாற்றுப் பின்னணி", loaded["full_text"])
        finally:
            store.delete_document(doc_id)


class TestTamilWorkflowAndRag(unittest.TestCase):
    TAMIL_DOC_ID = "__test_tamil_rag_doc__"
    SAMPLE_TAMIL_TEXT = (
        "[Page 16]\n"
        "அத்தியாயம் 1 வரலாற்றுப் பின்னணி\n"
        "1773 ஆம் ஆண்டின் ஒழுங்குமுறைச் சட்டம் கிழக்கிந்திய கம்பெனியின் விவகாரங்களைக் கட்டுப்படுத்த "
        "பிரிட்டிஷ் அரசாங்கத்தால் எடுக்கப்பட்ட முதல் முக்கிய படியாகும். இச்சட்டம் வங்காள ஆளுநரை "
        "'வங்காள கவர்னர் ஜெனரல்' என நியமித்தது; அவருக்கு உதவ நான்கு உறுப்பினர்கள் கொண்ட நிர்வாகக் குழு "
        "அமைக்கப்பட்டது. அத்தகைய முதல் கவர்னர் ஜெனரல் லார்ட் வாரன் ஹேஸ்டிங்ஸ் ஆவார். 1774-இல் கல்கத்தாவில் "
        "ஒரு உச்ச நீதிமன்றம் அமைக்கப்பட்டது. இயக்குநர்கள் அவை வருவாய் மற்றும் குடிமை விவகாரங்கள் குறித்து "
        "அறிக்கை சமர்ப்பிக்க வேண்டியிருந்தது. இது இந்தியாவில் மத்திய நிர்வாகத்திற்கான அடித்தளத்தை அமைத்தது. "
        "1784-ஆம் ஆண்டின் பிட் இந்தியச் சட்டம் கம்பெனியின் வணிக மற்றும் அரசியல் செயல்பாடுகளைப் பிரித்தது.\n\n"
        "[Page 115]\n"
        "அத்தியாயம் 6 குடியுரிமை\n"
        "இந்திய அரசியலமைப்பின் பகுதி II (சரத்துகள் 5 முதல் 11 வரை) இந்தியக் குடியுரிமை குறித்து விவரிக்கிறது. "
        "1955 ஆம் ஆண்டின் குடியுரிமைச் சட்டம் குடியுரிமை பெறுவதற்கான ஐந்து வழிகளைக் கூறுகிறது: பிறப்பு, வம்சாவளி, "
        "பதிவு, இயல்புரிமை மற்றும் பிரதேச இணைப்பு. அதேபோல குடியுரிமை இழப்பதற்கான மூன்று வழிகளையும் இது விவரிக்கிறது."
    )

    def test_tamil_topic_extraction_validation(self):
        mock_topics = [
            {
                "title": "இந்திய அரசியலமைப்பின் வரலாற்றுப் பின்னணி",
                "subtopics": ["கம்பெனி ஆட்சி", "1773 ஒழுங்குமுறைச் சட்டம்"],
            },
            {
                "title": "இந்திய அரசியலமைப்பின் வரலாற்றுப் பின்னணி",  # duplicate to test dedup
                "subtopics": ["கம்பெனி ஆட்சி"],
            },
        ]
        with patch("app.services.topic_service.generate_json", return_value=mock_topics):
            topics = extract_topics_from_text(self.SAMPLE_TAMIL_TEXT)
        self.assertEqual(len(topics), 1)
        self.assertEqual(topics[0].title, "இந்திய அரசியலமைப்பின் வரலாற்றுப் பின்னணி")

    def test_tamil_rag_indexing_retrieval_teach_mcq_and_chat(self):
        try:
            chunks = index_document(
                self.TAMIL_DOC_ID,
                self.SAMPLE_TAMIL_TEXT,
                filename="tamil_polity.pdf",
                file_type="pdf",
            )
            self.assertGreaterEqual(chunks, 1)

            # Query citizenship in Tamil -> should hit Page 115
            hits = retrieve_relevant_chunks_with_sources(
                self.TAMIL_DOC_ID,
                "இந்தியக் குடியுரிமை சட்டம் விதிகள்",
                top_k=2,
            )
            self.assertTrue(hits)
            self.assertIn("குடியுரிமை", hits[0]["text"])
            self.assertIn("Page 115", hits[0]["source"])

            doc_dict = {
                "document_id": self.TAMIL_DOC_ID,
                "filename": "tamil_polity.pdf",
                "full_text": self.SAMPLE_TAMIL_TEXT,
                "topics": [],
            }

            # Verify Tamil AI teaching prompt & output
            with patch(
                "app.services.teach_service.generate_text",
                return_value="### 1. எளிய விளக்கம் (Simple Definition)\nஒழுங்குமுறைச் சட்டம் 1773 கம்பெனி ஆட்சியைக் கட்டுப்படுத்தியது.",
            ) as mock_teach:
                teach_res = teach_topic(doc_dict, "வரலாற்றுப் பின்னணி")
            self.assertIn("தமிழ்", mock_teach.call_args[0][0])
            self.assertIn("ஒழுங்குமுறைச் சட்டம்", teach_res.content)

            # Verify Tamil MCQ generation & hidden answers before submit
            mock_mcq = [
                {
                    "question": "1773 ஒழுங்குமுறைச் சட்டத்தின் கீழ் முதல் வங்காள கவர்னர் ஜெனரல் யார்?",
                    "options": ["வாரன் ஹேஸ்டிங்ஸ்", "கார்ன்வாலிஸ்", "வெல்லஸ்லி", "கானிங்"],
                    "correct_index": 0,
                    "explanation": "லார்ட் வாரன் ஹேஸ்டிங்ஸ் முதல் வங்காள கவர்னர் ஜெனரலாக நியமிக்கப்பட்டார்.",
                    "source_reference": "Page 16 (Chunk 1)",
                }
            ]
            with patch("app.services.mcq_service.generate_json", return_value=mock_mcq):
                test_rec = generate_mcqs_for_topic(doc_dict, "வரலாற்றுப் பின்னணி", "Easy", 5)
            public_resp = to_public_mcq_response(test_rec).model_dump()
            self.assertNotIn("correct_index", public_resp["questions"][0])
            self.assertNotIn("explanation", public_resp["questions"][0])
            eval_resp = evaluate_mcq_submission(test_rec, {"q_1": 0})
            self.assertEqual(eval_resp.score, 1)
            self.assertIn("வாரன் ஹேஸ்டிங்ஸ்", eval_resp.details[0].explanation)

            # Verify Tamil document chatbot grounding
            with patch(
                "app.services.chat_service.generate_text",
                return_value="**இந்தியக் குடியுரிமை** பகுதி II-ல் (சரத்துகள் 5–11) விளக்கப்பட்டுள்ளது [Page 115 (Chunk 1)].",
            ) as mock_chat:
                chat_res = answer_document_question(doc_dict, "இந்தியக் குடியுரிமை பற்றி விளக்கவும்?", [])
            self.assertIn("எளிய தமிழ்", mock_chat.call_args[0][0])
            self.assertIn("குடியுரிமை", chat_res.answer)
            self.assertTrue(chat_res.sources)
        finally:
            delete_document_vectors(self.TAMIL_DOC_ID)

    def test_existing_chromadb_collection_preserved(self):
        legacy_col = get_collection(multilingual=False)
        self.assertGreaterEqual(legacy_col.count(), 10530)

    def test_health_and_upload_rollback_on_db_error(self):
        client = TestClient(app)
        resp = client.get("/api/health")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["database_backend"], "postgresql")

        pdf_bytes = _make_text_pdf_bytes(["English study guide for rollback test."])
        with (
            patch("app.api.routes.extract_topics_from_text", return_value=[]),
            patch("app.api.routes.store.save_document", side_effect=SQLAlchemyError("simulated db error")),
        ):
            up_resp = client.post(
                "/api/documents/upload",
                files={"file": ("rollback_test.pdf", pdf_bytes, "application/pdf")},
            )
        self.assertEqual(up_resp.status_code, 500)
        self.assertIn("cleaned up", up_resp.json()["detail"])

    def test_english_chatbot_preserved(self):
        en_doc_id = "__test_en_rag_doc__"
        en_text = (
            "[Page 1]\nThe Regulating Act of 1773 created the office of Governor-General of Bengal "
            "and established the Supreme Court at Calcutta in 1774."
        )
        try:
            chunks = index_document(en_doc_id, en_text, filename="en_polity.pdf", file_type="pdf")
            self.assertEqual(chunks, 1)
            doc_dict = {
                "document_id": en_doc_id,
                "filename": "en_polity.pdf",
                "full_text": en_text,
                "topics": [],
            }
            with patch(
                "app.services.chat_service.generate_text",
                return_value="The Regulating Act of 1773 created the Governor-General of Bengal [Page 1 (Chunk 1)].",
            ) as mock_chat:
                res = answer_document_question(doc_dict, "What did the Regulating Act of 1773 establish?", [])
            self.assertIn("simple, easy-to-understand English", mock_chat.call_args[0][0])
            self.assertIn("Governor-General", res.answer)
        finally:
            delete_document_vectors(en_doc_id)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    unittest.main(verbosity=2)
