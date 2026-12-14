# ExamMind AI – Intelligent Competitive Learning Assistant

An AI-powered competitive exam learning platform built with **React 19 + Vite + Tailwind CSS + Recharts**, **FastAPI**, **PyMuPDF / python-docx / python-pptx**, **Sentence Transformers + ChromaDB**, **PostgreSQL + Alembic + SQLAlchemy**, and the **Google Gemini API**.

No login or registration is required — the application runs as an open-access single-user / demo learning workspace with strict privacy isolation for the guest **Free AI Doubt Chat**.

---

## Implemented Modules

1. **Landing Page & Dark/Light Theme** (`Navbar.jsx`, `LandingPage.jsx`) — responsive navigation, animated hero, and persistent Dark/Light theme switching (`Settings` + navbar toggle).
2. **Dashboard** (`Dashboard.jsx`) — quick-start workflow, uploaded document summary, and recent MCQ attempts.
3. **Document Learning** (`DocumentUpload.jsx`, `TopicTeaching.jsx`, `McqSection.jsx`, `ChatbotSection.jsx`):
   - Multi-format upload (**PDF**, **PPTX**, **DOCX**, **TXT**) with NUL-byte sanitization and Tamil PDF `ToUnicode` `'post'`-table recovery.
   - AI topic & subtopic extraction (English, Tamil, Mixed).
   - **Optional AI Voice Topic Tutor** (`RIO – Male Teacher` / `SRI – Female Teacher`, Play/Pause/Resume/Restart/Stop, `1x/1.5x/2x` speed, sentence highlighting, auto-scrolling, doubt Q&A, automatic English & Tamil neural/browser TTS).
   - **MCQ Practice & Evaluation** (`Easy`/`Medium`/`Hard`, `5`/`10`/`15` questions, answer keys hidden before submission, step-by-step quiz navigation, explanations & source references).
   - **Document RAG Chatbot** (multilingual ChromaDB retrieval with page/slide/chunk citations).
4. **Personal AI Learning Assistant** (`PersonalAssistantSection.jsx`) — persistent PostgreSQL chat history (new chat, reopen, rename, delete, TXT/PDF export), personalized using real test scores, mastery, revision priorities, and uploaded documents (or scoped strictly to a selected document).
5. **New's & Updates & Exam Calendar** (`UpdatesSection.jsx`) — live official portal sync for **TNPSC**, **UPSC**, **SSC**, and **TRB** (including `UG TRB`, `PG TRB`, `TNTET Paper I/II`, `Assistant Professor`, `Polytechnic Lecturer`), `Confirmed`/`Tentative`/`Expired` verification badges, update history, clickable official PDFs, and 6-hour scheduled background checking.
6. **Free AI Exam Doubt Chat & Government Exam Career Guide** (`FreeDoubtChatSection.jsx`, `FloatingFreeChat.jsx`) — open-access English & Tamil chatbot + bottom-right floating widget, rate-limited (`20 req/min/IP`), and completely isolated from personal documents and test scores.
7. **My Performance** (`PerformanceSection.jsx`) — real PostgreSQL analytics, Recharts accuracy/distribution charts, Strong/Average/Weak classifications (`>= 5` attempts rule), and test history.
8. **Smart Revision Planner** (`RevisionPlannerSection.jsx`) — explainable daily/weekly revision tasks, 7-day calendar, priority badges, Mark Completed, revision history, and Quick Revision Test links.
9. **Knowledge Mastery & Exam Readiness Estimate** (`MasterySection.jsx`) — topic-wise mastery (`Strong`, `Average`, `Needs Improvement`, `Insufficient Data`) and transparent educational readiness breakdown.

---

## Prerequisites

- **Python 3.10+** (tested on Python 3.12)
- **Node.js 18+** & **npm**
- **PostgreSQL 14+** (tested on PostgreSQL 17.11)
- **Google Gemini API Key** (`AIza...`)

---

## Local Installation & Setup

### 1. Environment Variables
Copy `.env.example` to `.env` in the project root:
```powershell
Copy-Item .env.example .env
```
Set your `GEMINI_API_KEY`, `DATABASE_URL`, and `FRONTEND_ORIGIN` inside `.env`.

### 2. Backend & PostgreSQL Migrations
```powershell
python -m venv backend/venv
.\backend\venv\Scripts\pip.exe install -r backend/requirements.txt

# Create PostgreSQL database (run once)
psql -U postgres -c "CREATE DATABASE examindai;"

# Apply all Alembic migrations (0001 through 0006)
cd backend
.\venv\Scripts\alembic.exe upgrade head
cd ..
```

### 3. Frontend Setup
```powershell
cd frontend
npm install
cd ..
```

---

## Running Locally

**Terminal 1 — FastAPI Backend (`http://127.0.0.1:8000`):**
```powershell
cd backend
.\venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

**Terminal 2 — React Vite Frontend (`http://127.0.0.1:5173`):**
```powershell
cd frontend
npm run dev -- --port 5173
```

---

## Production Build & Deployment Guide

### Frontend Production Build
```powershell
cd frontend
# Optional if backend is hosted on a separate domain:
# Copy-Item .env.example .env.production  (and set VITE_API_BASE_URL=https://api.yourdomain.com)
npm run lint
npm run build
```
Serve `frontend/dist/` over **HTTPS** via Vercel, Netlify, Cloudflare Pages, or Nginx.

### Backend Production Server
Run Uvicorn/Gunicorn behind an HTTPS reverse proxy (Nginx, Caddy, Render, Railway, or Fly.io):
```bash
cd backend
alembic upgrade head
uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1
```
> Note: Use `--workers 1` (or configure an external scheduler) so the 6-hour official exam sync loop and in-memory guest rate limiter run in a single process.

### Persistent Storage & Hosting Requirements
**Important:** Do **not** deploy the backend to ephemeral free-tier containers without persistent disk/volumes:
- **PostgreSQL:** Use a managed PostgreSQL instance (`DATABASE_URL=postgresql://...`).
- **Uploaded Documents (`UPLOAD_DIR`):** Mount a persistent volume (e.g. `UPLOAD_DIR=/data/uploads`).
- **ChromaDB Vectors (`CHROMA_DIR`):** Mount a persistent volume (e.g. `CHROMA_DIR=/data/chroma_db`).
- **CORS & Secrets:** Set `FRONTEND_ORIGIN=https://your-frontend-domain.com` in backend environment variables. Never commit `.env` or expose `GEMINI_API_KEY` / `DATABASE_URL` in frontend code.
