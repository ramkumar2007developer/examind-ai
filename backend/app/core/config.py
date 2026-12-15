import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent.parent
ROOT_DIR = BASE_DIR.parent

# Load .env from project root or backend folder if present
load_dotenv(ROOT_DIR / ".env")
load_dotenv(BASE_DIR / ".env")


class Settings:
    PROJECT_NAME: str = "ExamMind AI API"
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "").strip()
    GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip()
    DATABASE_URL: str = os.getenv("DATABASE_URL", "").strip()
    FRONTEND_ORIGIN: str = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173").strip()

    @property
    def ALLOWED_ORIGINS(self) -> list[str]:
        origins = [o.strip().rstrip("/") for o in self.FRONTEND_ORIGIN.split(",") if o.strip()]
        for local in ("http://localhost:5173", "http://127.0.0.1:5173"):
            if local not in origins:
                origins.append(local)
        return origins

    UPLOAD_DIR: Path = Path(os.getenv("UPLOAD_DIR", str(BASE_DIR / "uploads")))
    CHROMA_DIR: Path = Path(os.getenv("CHROMA_DIR", str(BASE_DIR / "chroma_db")))


settings = Settings()
for _storage_dir in (settings.UPLOAD_DIR, settings.CHROMA_DIR):
    try:
        _storage_dir.mkdir(parents=True, exist_ok=True)
    except OSError:
        # During Render preDeployCommand, persistent disk mountPath may not exist yet.
        pass

