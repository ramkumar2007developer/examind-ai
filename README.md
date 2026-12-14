# 🧠 ExamMind AI – Intelligent Competitive Learning Assistant

![Python](https://img.shields.io/badge/Python-3.12-3776AB?style=flat&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688?style=flat&logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-19.3-61DAFB?style=flat&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8.4-646CFF?style=flat&logo=vite&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?style=flat&logo=postgresql&logoColor=white)
![Google Gemini](https://img.shields.io/badge/AI-Google%20Gemini-8E75B2?style=flat&logo=googlegemini&logoColor=white)

An intelligent, full-stack competitive exam learning assistant powered by **Google Gemini AI**, **FastAPI**, **React**, **ChromaDB**, and **PostgreSQL**. The platform transforms study materials into structured topics, interactive voice lessons, adaptive MCQs, personalized study mentorship, and verified government exam updates — all without requiring login or registration.

---

## ✨ Key Features

- 🧠 **Multi-Format Document Learning:** Upload **PDF**, **PPTX**, **DOCX**, and **TXT** files with automatic text extraction, NUL-byte sanitization, Tamil Unicode recovery, and AI topic/subtopic extraction.
- 🎙️ **AI Voice Topic Tutor:** Interactive two-column lesson player featuring **RIO (Male)** and **SRI (Female)** voices, Play/Pause/Resume/Restart/Stop controls, `1x`/`1.5x`/`2x` playback speed, live sentence highlighting, and automatic English/Tamil voice adaptation.
- 📈 **Adaptive MCQ Engine & Analytics:** Generate `Easy`, `Medium`, or `Hard` quizzes (`5`, `10`, or `15` questions) with hidden answer keys before submission, detailed explanations, source references, and Recharts performance analytics.
- 💬 **Document RAG & Personal AI Assistant:** Query uploaded materials with ChromaDB-backed citations or chat with a personalized mentor grounded in your real test scores, weak topics, and revision priorities (with TXT/PDF export).
- 🌐 **Free AI Exam Doubt Chat (English & Tamil):** Open-access guest chatbot with a floating widget, rate limiting, and Government Exam Career Guidance, strictly isolated from personal documents and test data.
- 📰 **New's & Updates + Exam Calendar:** Automated 6-hour official portal sync for **TNPSC**, **UPSC**, **SSC**, and **TRB** (`UG TRB`, `PG TRB`, `TNTET Paper I/II`, `Assistant Professor`, `Polytechnic Lecturer`) with `Confirmed`, `Tentative`, and `Expired` verification badges.
- 🗓️ **Smart Revision Planner & Knowledge Mastery:** Explainable daily/weekly revision schedules, 7-day calendar, task completion history, topic mastery levels (`Strong`, `Average`, `Needs Improvement`), and Exam Readiness Estimates.
- 🎨 **Modern UI/UX:** Responsive desktop and mobile interface built with React, Vite, and Tailwind CSS, featuring a persistent Dark/Light theme switcher.

---

## 🛠️ Technology Stack

### Backend

- **Framework:** Python 3.12, FastAPI, Uvicorn
- **Database & Migrations:** PostgreSQL 17, SQLAlchemy, Alembic (`0001`–`0006`)
- **Document Processing:** PyMuPDF (`pymupdf`), `python-pptx`, `python-docx`
- **Voice & Sync:** `edge-tts`, `httpx`

### Frontend

- **Framework:** React 19, Vite, JavaScript
- **Styling & Charts:** Tailwind CSS v4, Lucide React, Recharts
- **Linting:** `oxlint`

### AI & Vector Search

- **LLM:** Google Gemini API
- **RAG & Embeddings:** LangChain, Sentence Transformers (`all-MiniLM-L6-v2`, `paraphrase-multilingual-MiniLM-L12-v2`), ChromaDB

---

## 📦 Prerequisites

- **Python 3.10+** (tested on Python 3.12)
- **Node.js 18+** & **npm**
- **PostgreSQL 14+** (tested on PostgreSQL 17.11)
- **Google Gemini API Key** (`AIza...`)

---

## 🚀 Local Installation & Setup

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

## ▶️ Running Locally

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

## 🌐 Production Build & Deployment Guide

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
> **Note:** Use `--workers 1` (or configure an external scheduler) so the 6-hour official exam sync loop and in-memory guest rate limiter run in a single process.

### Persistent Storage & Hosting Requirements
Do **not** deploy the backend to ephemeral free-tier containers without persistent disk/volumes:
- **PostgreSQL:** Use a managed PostgreSQL instance (`DATABASE_URL=postgresql://...`).
- **Uploaded Documents (`UPLOAD_DIR`):** Mount a persistent volume (e.g., `UPLOAD_DIR=/data/uploads`).
- **ChromaDB Vectors (`CHROMA_DIR`):** Mount a persistent volume (e.g., `CHROMA_DIR=/data/chroma_db`).
- **CORS & Secrets:** Set `FRONTEND_ORIGIN=https://your-frontend-domain.com` in backend environment variables. Never commit `.env` or expose `GEMINI_API_KEY` / `DATABASE_URL` in frontend code.
