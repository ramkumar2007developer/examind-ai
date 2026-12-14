# ExamMind AI – Phase 1 Inspection & PostgreSQL Migration Preparation Report

**Date:** 2026-12-06  
**Project Root:** `examindai_demo/`  
**Phase Status:** Inspection & Preparation **Completed**; Live PostgreSQL Execution **Pending Local PostgreSQL Credentials**

---

## 1. Executive Summary

ExamMind AI is a working competitive-exam learning prototype built with **React 19 + Vite + Tailwind CSS v4** on the frontend and **FastAPI + SQLAlchemy + PyMuPDF + LangChain + Sentence Transformers + ChromaDB + Google Gemini API** on the backend.

During Phase 1:
- All frontend and backend source files, API routes, SQLite records, ChromaDB vectors, uploaded files, and `.env` keys were inspected.
- A safe backup of `backend/examindai.db` was created at `backend/examindai.db.backup` (`729,088` bytes).
- **Alembic** (`1.20.1`) was installed, configured (`backend/alembic.ini`, `backend/alembic/env.py`), and seeded with the baseline migration `0001_initial_tables.py`.
- A safe, idempotent SQLite → PostgreSQL data migration script (`backend/scripts/migrate_sqlite_to_postgres.py`) was created.
- Local **PostgreSQL 17.11** (`postgresql-x64-17`) is running on `localhost:5432`, and requires your local `postgres` password (`fe_sendauth: no password supplied`) in `.env` before running database creation, `alembic upgrade head`, and live data migration.

---

## 2. Existing Folder Structure

```text
examindai_demo/
├── .env                                    # Local runtime secrets (git-ignored)
├── .env.example                            # Environment variable template
├── .gitignore                              # Excludes .env, venv, node_modules, uploads, chroma_db, *.db, *.db.backup*
├── README.md                               # Setup & run guide
├── docs/
│   └── PHASE1_REPORT.md                    # This report
├── backend/
│   ├── examindai.db                        # Active SQLite database (729,088 bytes)
│   ├── examindai.db.backup                 # Verified SQLite backup (729,088 bytes)
│   ├── alembic.ini                         # Alembic configuration
│   ├── alembic/
│   │   ├── env.py                          # Dynamic SQLAlchemy URL + Base.metadata loader
│   │   └── versions/
│   │       └── 0001_initial_tables.py      # Initial documents & mcq_tests migration
│   ├── scripts/
│   │   └── migrate_sqlite_to_postgres.py   # Idempotent SQLite -> PostgreSQL migrator
│   ├── requirements.txt                    # Python dependencies
│   ├── venv/                               # Python 3.12 virtual environment
│   ├── uploads/                            # Stored PDF files on disk
│   ├── chroma_db/                          # Persistent ChromaDB vector store
│   └── app/
│       ├── __init__.py
│       ├── main.py                         # FastAPI app, CORS, lifespan init_db()
│       ├── api/routes.py                   # REST endpoints under /api
│       ├── core/config.py                  # Env settings & directory paths
│       ├── db/
│       │   ├── __init__.py
│       │   ├── database.py                 # SQLAlchemy engine (PostgreSQL / SQLite fallback)
│       │   └── models.py                   # DocumentRecord & TestRecord ORM models
│       ├── models/schemas.py               # Pydantic request/response schemas
│       └── services/
│           ├── pdf_service.py              # PyMuPDF text extraction
│           ├── topic_service.py            # Gemini topic & subtopic extraction
│           ├── rag_service.py              # LangChain chunking + SentenceTransformer + ChromaDB
│           ├── mcq_service.py              # Gemini MCQ generation & evaluation
│           ├── chat_service.py             # RAG-grounded document chatbot
│           ├── gemini_service.py           # Google GenAI client wrapper
│           └── store.py                    # Persistent SQLAlchemy repository
└── frontend/
    ├── index.html
    ├── package.json
    ├── vite.config.js                      # Tailwind v4 plugin + /api proxy to :8000
    └── src/
        ├── main.jsx                        # React 19 entry point
        ├── App.jsx                         # Root view & shared workspace state
        ├── App.css                         # Unused Vite starter CSS
        ├── index.css                       # Tailwind v4 import & base styles
        ├── services/api.js                 # Fetch helpers for backend endpoints
        └── components/
            ├── Navbar.jsx                  # Navy blue header & Home/Workspace toggle
            ├── LandingPage.jsx             # Hero, 4 feature cards, CTA banner
            ├── Dashboard.jsx               # Tab navigation, KPIs, quick-start cards, recent tests
            ├── DocumentUpload.jsx          # PDF upload, document picker, topics, text preview
            ├── McqSection.jsx              # Topic/difficulty/count form, quiz UI, score + explanations
            └── ChatbotSection.jsx          # Document-grounded chat UI + quick prompts
```

---

## 3. Technology Stack & Dependencies

### Frontend (`frontend/package.json`)
- `react` (`^19.3.1`), `react-dom` (`^19.3.1`)
- `vite` (`^8.4.0`), `@vitejs/plugin-react` (`^6.3.0`)
- `tailwindcss` (`^4.3.5`), `@tailwindcss/vite` (`^4.3.5`)
- `lucide-react` (`^1.85.0`)

### Backend (`backend/requirements.txt`)
- Web & Validation: `fastapi>=0.115.0`, `uvicorn[standard]>=0.34.0`, `pydantic>=2.10.0`, `python-dotenv>=1.0.1`, `python-multipart>=0.0.20`
- Document Processing: `pymupdf>=1.25.1`
- AI & RAG: `google-genai>=1.5.0`, `langchain>=0.3.14`, `langchain-text-splitters>=0.3.5`, `chromadb>=1.0.0`, `sentence-transformers>=3.4.0`
- Database & Migrations: `sqlalchemy>=2.0.0`, `psycopg[binary]>=3.2.0`, `alembic>=1.14.0`

### Environment Configuration (`.env`)
- Configured keys: `GEMINI_API_KEY`, `GEMINI_MODEL` (`gemini-3.5-flash-lite`), `BACKEND_HOST`, `BACKEND_PORT`, `FRONTEND_ORIGIN`.
- Pending key: `DATABASE_URL` (currently empty; defaults to local SQLite `backend/examindai.db`).

---

## 4. Existing API Endpoints (`backend/app/api/routes.py`)

| Method & Endpoint | Description | Frontend Caller |
| --- | --- | --- |
| `GET /api/health` | Returns app status, `gemini_configured`, and `database_backend` (`sqlite` / `postgresql`) | `checkHealth()` |
| `GET /api/documents` | Lists all uploaded documents newest first | `listDocuments()` |
| `POST /api/documents/upload` | Validates `.pdf`, extracts text via PyMuPDF, extracts topics via Gemini, saves PDF, indexes chunks in ChromaDB, saves DB record | `uploadPdf()` |
| `POST /api/documents/{document_id}/topics` | Re-runs Gemini topic extraction for an existing document | *(Not yet wired in UI)* |
| `POST /api/mcq/generate` | Retrieves up to 6 ChromaDB chunks (fallback `full_text[:12000]`), generates 5/10/15 MCQs via Gemini, saves test record, returns questions without answers | `generateMcqs()` |
| `POST /api/mcq/submit` | Grades answers against stored answer key, computes `score`, `total`, `percentage`, saves result, returns explanations | `submitMcqTest()` |
| `GET /api/tests` | Lists up to 20 submitted tests ordered by `submitted_at DESC` | `listTestHistory()` |
| `POST /api/chat` | Retrieves top-4 ChromaDB chunks, includes up to 6 recent chat messages, returns Gemini answer and `sources` | `askChatbot()` |

---

## 5. Existing Database Models, Records & Vector Storage

### SQLite Tables (`backend/examindai.db`)
1. `documents` (`DocumentRecord`)
   - Columns: `document_id` (PK), `filename`, `page_count`, `char_count`, `full_text`, `text_preview`, `topics_json`, `chunk_count`, `created_at`
   - Existing row (`1`):
     - `document_id`: `dfc77790-8345-4dba-b59a-48a5b5de88dd`
     - `filename`: `Introduction to Machine Learning with Python ( PDFDrive.com )-min.pdf`
     - `page_count`: `392` | `char_count`: `693,235` | `chunk_count`: `1,161`
     - `topics_json`: 7 topics (`Introduction to Machine Learning with Python`, `Supervised Learning`, `Unsupervised Learning and Preprocessing`, `Representing Data and Engineering Features`, `Model Evaluation and Improvement`, `Algorithm Chains and Pipelines`, `Working with Text Data`)
     - `created_at`: `2026-12-04 19:35:44.313375`

2. `mcq_tests` (`TestRecord`)
   - Columns: `test_id` (PK), `document_id` (FK → `documents.document_id`, `ON DELETE CASCADE`), `topic`, `difficulty`, `questions_json`, `score`, `total`, `percentage`, `submitted_at`, `created_at`
   - Existing row (`1`):
     - `test_id`: `d405f879-cb90-4673-a55f-d89790eef5db`
     - `document_id`: `dfc77790-8345-4dba-b59a-48a5b5de88dd`
     - `topic`: `Unsupervised Learning and Preprocessing` | `difficulty`: `Easy`
     - `score`: `5` / `10` (`50.0%`), `submitted_at`: `2026-12-04 19:39:41.405812`

### ChromaDB (`backend/chroma_db/chroma.sqlite3`)
- Collection: `examind_documents`
- Embeddings: `1,161` vectors (384-dimensional, `SentenceTransformer("all-MiniLM-L6-v2")`)
- IDs: `dfc77790-8345-4dba-b59a-48a5b5de88dd_chunk_0` … `_chunk_1160`
- Metadata link: `document_id` + `chunk_index`

### Uploaded File Storage (`backend/uploads/`)
- `dfc77790-8345-4dba-b59a-48a5b5de88dd.pdf` (`7,054,258` bytes)

---

## 6. Feature Checklists

### Existing Working Features
- [x] Landing Page & Navy Blue / White Workspace UI
- [x] PDF Upload, Validation & PyMuPDF Text Extraction
- [x] Gemini Topic & Subtopic Extraction
- [x] LangChain Chunking + Sentence Transformers + Persistent ChromaDB RAG
- [x] Topic / Difficulty / Quantity MCQ Generation & Evaluation with Explanations
- [x] Document-Based RAG Chatbot with Quick Prompts & Follow-up History
- [x] SQLite Persistence (`documents`, `mcq_tests`) & Dashboard Test History

### Missing Features (To Build Across Phases 2–10)
- [ ] Live PostgreSQL `examindai` cutover + SQLite record migration
- [ ] **Module 1 Upgrades:** `PPTX`, `DOCX`, `TXT` extraction; optional AI teaching (with skip/stop); topic-wise performance tracking
- [ ] **Module 2 (Personal AI Assistant):** `chat_sessions`, `chat_messages`, new/rename/delete/download chats, study plans, roadmaps, weak-topic & resource recommendations using documents + test history
- [ ] **Module 3 (Free AI Exam Doubt Chat):** English & Tamil language selector, session-only history, clear chat, floating icon, isolated from personal docs & tests
- [ ] **Module 4 (New & Updates):** `exam_updates`, `exam_resources`, official links, verified status tags (`confirmed`, `tentative`, `expired`, `unverified`), no fabricated dates
- [ ] **Module 5 (My Performance):** KPIs, accuracy, strong/average/weak topics, performance charts from actual DB test results
- [ ] **Module 6 (Smart Revision Planner):** `revision_tasks`, `revision_history`, daily/weekly plans, calendar, weak-topic recommendations, quick revision tests
- [ ] **Module 7 (Knowledge Mastery):** `topic_performance`, `learning_progress`, mastery thresholds gated by actual attempts
- [ ] **Module 8 (Settings):** Dark / Light theme switch preserving existing Navy Blue & White light mode

---

## 7. Identified Bugs & Technical Limitations

1. **PostgreSQL Not Active Yet:** `DATABASE_URL` is blank in `.env`, so the app still writes to `examindai.db`.
2. **Selected Answers Not Saved in `TestRecord`:** `mcq_tests` saves `score`, `total`, `percentage`, and `questions_json`, but omits per-question user selections (`selected_answers_json`), limiting historical mistake analysis.
3. **Topic Extraction Window (`topic_service.py`):** Truncates text to `full_text[:15000]`, skipping later chapters on large textbooks.
4. **Blocking Sync Calls in Async Upload Route (`routes.py`):** `async def upload_document` runs synchronous Gemini + embedding work directly on the event loop, and discards the PDF if topic extraction fails.
5. **Chat UI Resets & Sources Hidden (`Dashboard.jsx`, `ChatbotSection.jsx`):** Tab switching unmounts `ChatbotSection` (clearing messages), and `response.sources` is stored in state without being displayed.
6. **Limited File Types (`pdf_service.py`):** Only `.pdf` files are accepted (`PPTX`, `DOCX`, `TXT` not yet supported).
7. **Unused Endpoint & Template CSS:** `POST /api/documents/{id}/topics` has no UI button, and `frontend/src/App.css` is unused starter CSS.

---

## 8. Reusable Components & Services

- **Backend:** `gemini_service.py`, `rag_service.py`, `pdf_service.py` (extend for DOCX/PPTX/TXT), `mcq_service.py`, `store.py`, `schemas.py`, `database.py`.
- **Frontend:** `api.js`, `Navbar.jsx`, `LandingPage.jsx`, `DocumentUpload.jsx`, `McqSection.jsx`, `ChatbotSection.jsx`, and the existing Navy Blue & White design system (extendable with Dark/Light CSS theme variables).

---

## 9. Safe Backup & PostgreSQL Migration Status

### Completed Steps
- [x] SQLite backup verified: `backend/examindai.db.backup` (`729,088` bytes)
- [x] `alembic>=1.14.0` added to `backend/requirements.txt` and installed in `backend/venv`
- [x] Alembic initialized (`backend/alembic.ini`, `backend/alembic/env.py`, `0001_initial_tables.py`) and verified against an isolated temporary database (`['alembic_version', 'documents', 'mcq_tests']`)
- [x] Migration script created (`backend/scripts/migrate_sqlite_to_postgres.py`)
- [x] Existing API endpoints verified via `TestClient` (`200 OK` on `/api/health`, `/api/documents`, `/api/tests` with preserved records)
- [x] `.gitignore`, `.env.example`, and `README.md` updated

### Remaining Steps (Blocked on PostgreSQL Password)
- [ ] Set `DATABASE_URL=postgresql://postgres:<password>@localhost:5432/examindai` in `.env`
- [ ] Create `examindai` database in PostgreSQL 17.11
- [ ] Run `.\venv\Scripts\alembic.exe upgrade head`
- [ ] Run `.\venv\Scripts\python.exe scripts/migrate_sqlite_to_postgres.py`
- [ ] Verify PostgreSQL CRUD + all API endpoints (keeping `examindai.db` and `examindai.db.backup` intact)

---

## 10. Potential Risks & Mitigations

| Risk | Mitigation |
| --- | --- |
| PostgreSQL credentials mismatch | Configure `DATABASE_URL` in `.env` and verify with `SELECT 1` before migrating. |
| ChromaDB / SQL ID mismatch | Keep `backend/chroma_db/` untouched and preserve exact UUIDs (`document_id`, `test_id`) during migration. |
| Timezone conversion on timestamps | Explicitly attach UTC timezone in `migrate_sqlite_to_postgres.py` (`_parse_dt`) for PostgreSQL `TIMESTAMPTZ` columns. |
| Data loss during migration | Retain original `backend/examindai.db` and `backend/examindai.db.backup` until all endpoints pass on PostgreSQL. |
| Breaking existing UI while expanding nav | Preserve existing Navy/White light mode tokens and keep existing tab components intact while introducing Dark/Light settings. |

---

## 11. 10-Phase Development Checklist

- [x] **Phase 1A:** Complete Project Inspection & Preparation Report
- [ ] **Phase 1B:** Live PostgreSQL Migration (`examindai`) + Alembic Cutover + CRUD Verification
- [ ] **Phase 2:** 9-Section Navigation & Module 8 (Settings: Dark/Light Theme Persistence)
- [ ] **Phase 3:** Module 1 Upgrades (`PDF`/`PPTX`/`DOCX`/`TXT`, optional AI teaching with skip/stop, `topic_performance`)
- [ ] **Phase 4:** Module 2 — Personal AI Learning Assistant (`chat_sessions`, `chat_messages`, rename/delete/download, context-aware coaching)
- [ ] **Phase 5:** Module 3 — Free AI Exam Doubt Chat (English & Tamil, floating widget, session-only isolated chat)
- [ ] **Phase 6:** Module 4 — New & Updates (`exam_updates`, `exam_resources`, verified status labels)
- [ ] **Phase 7:** Module 5 — My Performance Dashboard (charts & topic analytics from real DB results)
- [ ] **Phase 8:** Module 6 — Smart Revision Planner (`revision_tasks`, `revision_history`, calendar, weak-topic plan, quick tests)
- [ ] **Phase 9:** Module 7 — Knowledge Mastery (`learning_progress`, attempt-gated mastery)
- [ ] **Phase 10:** Final E2E Testing, CORS/HTTPS Security Hardening & Deployment Readiness
