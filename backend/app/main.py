import asyncio
from contextlib import asynccontextmanager
import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api.routes import router as api_router
from app.core.config import settings
from app.db.database import init_db
from app.services.exam_updates_service import (
    SYNC_INTERVAL_HOURS,
    ensure_official_sources,
    sync_official_sources,
)

logger = logging.getLogger(__name__)


async def _scheduled_exam_sync_loop() -> None:
    """Periodic 6-hour official source checker (TNPSC, UPSC, SSC)."""
    interval_seconds = SYNC_INTERVAL_HOURS * 3600
    while True:
        await asyncio.sleep(interval_seconds)
        try:
            await asyncio.to_thread(sync_official_sources, None, False)
        except Exception as exc:
            logger.warning("Scheduled official exam sync failed: %s", exc)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    ensure_official_sources()
    sync_task = asyncio.create_task(_scheduled_exam_sync_loop())
    try:
        yield
    finally:
        sync_task.cancel()
        try:
            await sync_task
        except asyncio.CancelledError:
            pass


app = FastAPI(title=settings.PROJECT_NAME, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix="/api")
