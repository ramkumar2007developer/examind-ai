import logging
import uuid
from fastapi import APIRouter, File, HTTPException, Request, Response, UploadFile
from sqlalchemy.exc import SQLAlchemyError
from app.core.config import settings
from app.db.database import get_db_backend_name
from app.models.schemas import (
    AssistantContextSummary,
    AssistantMessageRequest,
    AssistantMessageResponse,
    ChatRequest,
    ChatResponse,
    ChatSessionCreateRequest,
    ChatSessionDetailResponse,
    ChatSessionListResponse,
    ChatSessionRenameRequest,
    ChatSessionSummary,
    CompleteRevisionTaskRequest,
    CreateRevisionTaskRequest,
    DeleteChatSessionResponse,
    DeleteDocumentResponse,
    DocumentListResponse,
    DocumentSummary,
    ExamUpdateHistoryItem,
    ExamUpdatesResponse,
    FreeChatRequest,
    FreeChatResponse,
    HealthResponse,
    KnowledgeMasteryResponse,
    McqGenerateRequest,
    McqGenerateResponse,
    McqSubmitRequest,
    McqSubmitResponse,
    PerformanceAnalyticsResponse,
    RevisionPlanResponse,
    RevisionTaskItem,
    TeachRequest,
    TeachResponse,
    TeachTtsRequest,
    TestHistoryItem,
    TestHistoryResponse,
    TopicItem,
)
from app.services.analytics_service import compute_performance_analytics
from app.services.assistant_service import (
    export_chat_session,
    get_assistant_context_summary,
    send_personal_assistant_message,
)
from app.services.chat_service import answer_document_question
from app.services.exam_updates_service import (
    get_update_history,
    list_exam_updates,
    sync_official_sources,
)
from app.services.free_chat_service import answer_free_exam_doubt
from app.services.teach_service import teach_topic
from app.services.mcq_service import (
    evaluate_mcq_submission,
    generate_mcqs_for_topic,
    to_public_mcq_response,
)
from app.services.pdf_service import (
    delete_uploaded_file,
    extract_text_from_file,
    save_uploaded_file,
)
from app.services.rag_service import delete_document_vectors, index_document
from app.services.revision_service import (
    complete_revision_task,
    compute_knowledge_mastery_and_readiness,
    create_manual_revision_task,
    sync_and_get_revision_plan,
)
from app.services.store import store
from app.services.text_cleaner import sanitize_extracted_text
from app.services.topic_service import extract_topics_from_text
from app.services.tts_service import synthesize_teacher_speech

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    gemini_ready = bool(
        settings.GEMINI_API_KEY and settings.GEMINI_API_KEY != "your_gemini_api_key_here"
    )
    return HealthResponse(
        status="ok",
        app=settings.PROJECT_NAME,
        gemini_configured=gemini_ready,
        database_backend=get_db_backend_name(),
    )


@router.get("/documents", response_model=DocumentListResponse)
def get_documents() -> DocumentListResponse:
    docs = [
        DocumentSummary(
            document_id=doc["document_id"],
            filename=doc["filename"],
            file_type=doc.get("file_type", "pdf"),
            page_count=doc["page_count"],
            char_count=doc["char_count"],
            topics=doc.get("topics", []),
            text_preview=doc.get("text_preview", ""),
            chunk_count=doc.get("chunk_count", 0),
        )
        for doc in store.list_documents()
    ]
    return DocumentListResponse(documents=docs)


@router.post("/documents/upload", response_model=DocumentSummary)
async def upload_document(file: UploadFile = File(...)) -> DocumentSummary:
    filename = sanitize_extracted_text(file.filename or "document.pdf", stage="upload_filename")
    content = await file.read()
    full_text, page_count, file_type = extract_text_from_file(filename, content)
    full_text = sanitize_extracted_text(full_text, stage="upload_full_text")

    topics = extract_topics_from_text(full_text)

    document_id = str(uuid.uuid4())
    save_uploaded_file(settings.UPLOAD_DIR, document_id, file_type, content)
    try:
        chunk_count = index_document(
            document_id=document_id,
            full_text=full_text,
            filename=filename,
            file_type=file_type,
        )

        text_preview = sanitize_extracted_text(
            full_text[:1500] + ("..." if len(full_text) > 1500 else ""),
            stage="upload_preview",
        )
        doc_record = {
            "document_id": document_id,
            "filename": filename,
            "file_type": file_type,
            "page_count": page_count,
            "char_count": len(full_text),
            "full_text": full_text,
            "text_preview": text_preview,
            "topics": topics,
            "chunk_count": chunk_count,
        }
        store.save_document(document_id, doc_record)
    except HTTPException:
        delete_document_vectors(document_id)
        delete_uploaded_file(settings.UPLOAD_DIR, document_id)
        raise
    except SQLAlchemyError as exc:
        logger.exception("Database failure saving uploaded document '%s'.", filename)
        delete_document_vectors(document_id)
        delete_uploaded_file(settings.UPLOAD_DIR, document_id)
        raise HTTPException(
            status_code=500,
            detail="Failed to save document metadata to the database. Any partial upload artifacts were cleaned up.",
        ) from exc
    except Exception as exc:
        logger.exception("Unexpected error during upload processing for '%s'.", filename)
        delete_document_vectors(document_id)
        delete_uploaded_file(settings.UPLOAD_DIR, document_id)
        raise HTTPException(
            status_code=500,
            detail=f"Document processing failed cleanly: {str(exc)}",
        ) from exc

    return DocumentSummary(
        document_id=document_id,
        filename=filename,
        file_type=file_type,
        page_count=page_count,
        char_count=len(full_text),
        topics=topics,
        text_preview=text_preview,
        chunk_count=chunk_count,
    )


@router.delete("/documents/{document_id}", response_model=DeleteDocumentResponse)
def delete_document(document_id: str) -> DeleteDocumentResponse:
    if not store.get_document(document_id):
        raise HTTPException(status_code=404, detail="Document not found.")

    delete_document_vectors(document_id)
    delete_uploaded_file(settings.UPLOAD_DIR, document_id)
    deleted = store.delete_document(document_id)
    return DeleteDocumentResponse(document_id=document_id, deleted=deleted)


@router.post("/documents/{document_id}/topics", response_model=list[TopicItem])
def reextract_topics(document_id: str) -> list[TopicItem]:
    doc = store.get_document(document_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")

    topics = extract_topics_from_text(doc["full_text"])
    doc["topics"] = topics
    store.save_document(document_id, doc)
    return topics


@router.post("/mcq/generate", response_model=McqGenerateResponse)
def generate_mcq_test(payload: McqGenerateRequest) -> McqGenerateResponse:
    doc = store.get_document(payload.document_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")

    test_record = generate_mcqs_for_topic(
        document=doc,
        topic=payload.topic,
        difficulty=payload.difficulty,
        count=payload.count,
    )
    store.save_test(test_record["test_id"], test_record)
    return to_public_mcq_response(test_record)


@router.post("/mcq/submit", response_model=McqSubmitResponse)
def submit_mcq_test(payload: McqSubmitRequest) -> McqSubmitResponse:
    test_record = store.get_test(payload.test_id)
    if not test_record:
        raise HTTPException(status_code=404, detail="Test session not found.")

    result = evaluate_mcq_submission(test_record, payload.answers)
    store.update_test_result(
        test_id=payload.test_id,
        score=result.score,
        total=result.total,
        percentage=result.percentage,
        answers=payload.answers,
    )
    return result


@router.get("/tests", response_model=TestHistoryResponse)
def get_test_history() -> TestHistoryResponse:
    tests = [
        TestHistoryItem(
            test_id=t["test_id"],
            document_id=t["document_id"],
            document_filename=t.get("document_filename", ""),
            topic=t["topic"],
            difficulty=t["difficulty"],
            score=t["score"],
            total=t["total"],
            percentage=t["percentage"],
            submitted_at=t.get("submitted_at"),
        )
        for t in store.list_test_history()
    ]
    return TestHistoryResponse(tests=tests)


@router.get("/analytics/performance", response_model=PerformanceAnalyticsResponse)
def get_performance_analytics() -> PerformanceAnalyticsResponse:
    return compute_performance_analytics()


@router.post("/chat", response_model=ChatResponse)
def chat_with_document(payload: ChatRequest) -> ChatResponse:
    doc = store.get_document(payload.document_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")

    return answer_document_question(
        document=doc,
        question=payload.question,
        history=payload.history,
    )


@router.post("/documents/{document_id}/teach", response_model=TeachResponse)
def teach_document_topic(document_id: str, payload: TeachRequest) -> TeachResponse:
    doc = store.get_document(document_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")

    return teach_topic(
        document=doc,
        topic=payload.topic,
        follow_up=payload.follow_up,
        history=payload.history,
    )


@router.post("/teach/tts")
async def synthesize_teach_voice(payload: TeachTtsRequest) -> Response:
    audio_bytes, voice_name = await synthesize_teacher_speech(
        text=payload.text,
        teacher=payload.teacher,
        language=payload.language,
    )
    return Response(
        content=audio_bytes,
        media_type="audio/mpeg",
        headers={"X-TTS-Voice": voice_name},
    )


@router.get("/assistant/context", response_model=AssistantContextSummary)
def get_personal_assistant_context() -> AssistantContextSummary:
    return get_assistant_context_summary()


@router.get("/assistant/sessions", response_model=ChatSessionListResponse)
def list_personal_assistant_sessions() -> ChatSessionListResponse:
    sessions = [ChatSessionSummary(**s) for s in store.list_chat_sessions()]
    return ChatSessionListResponse(sessions=sessions)


@router.post("/assistant/sessions", response_model=ChatSessionSummary)
def create_personal_assistant_session(
    payload: ChatSessionCreateRequest | None = None,
) -> ChatSessionSummary:
    title = payload.title if payload else "New Study Chat"
    created = store.create_chat_session(session_id=str(uuid.uuid4()), title=title)
    return ChatSessionSummary(**created)


@router.get("/assistant/sessions/{session_id}", response_model=ChatSessionDetailResponse)
def get_personal_assistant_session(session_id: str) -> ChatSessionDetailResponse:
    data = store.get_chat_session(session_id)
    if not data:
        raise HTTPException(status_code=404, detail="Chat session not found.")
    return ChatSessionDetailResponse(
        session=ChatSessionSummary(**data["session"]),
        messages=data["messages"],
    )


@router.patch("/assistant/sessions/{session_id}", response_model=ChatSessionSummary)
def rename_personal_assistant_session(
    session_id: str,
    payload: ChatSessionRenameRequest,
) -> ChatSessionSummary:
    updated = store.rename_chat_session(session_id, payload.title)
    if not updated:
        raise HTTPException(status_code=404, detail="Chat session not found or title invalid.")
    return ChatSessionSummary(**updated)


@router.delete("/assistant/sessions/{session_id}", response_model=DeleteChatSessionResponse)
def delete_personal_assistant_session(session_id: str) -> DeleteChatSessionResponse:
    deleted = store.delete_chat_session(session_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Chat session not found.")
    return DeleteChatSessionResponse(session_id=session_id, deleted=True)


@router.post("/assistant/sessions/{session_id}/messages", response_model=AssistantMessageResponse)
def post_personal_assistant_message(
    session_id: str,
    payload: AssistantMessageRequest,
) -> AssistantMessageResponse:
    return send_personal_assistant_message(
        session_id=session_id,
        message=payload.message,
        document_id=payload.document_id,
    )


@router.get("/assistant/sessions/{session_id}/export")
def export_personal_assistant_session(
    session_id: str,
    format: str = "txt",
) -> Response:
    content_bytes, media_type, filename = export_chat_session(session_id, fmt=format.lower())
    return Response(
        content=content_bytes,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/free-chat", response_model=FreeChatResponse)
def free_exam_doubt_chat(payload: FreeChatRequest, request: Request) -> FreeChatResponse:
    forwarded = request.headers.get("x-forwarded-for", "")
    client_ip = (
        forwarded.split(",")[0].strip()
        if forwarded
        else (request.client.host if request.client else "guest")
    )
    return answer_free_exam_doubt(
        question=payload.question,
        language=payload.language,
        history=payload.history,
        client_key=client_ip,
    )


@router.get("/updates", response_model=ExamUpdatesResponse)
def get_official_exam_updates(
    organization: str | None = None,
    category: str | None = None,
    status: str | None = None,
    search: str | None = None,
    calendar_only: bool = False,
) -> ExamUpdatesResponse:
    return ExamUpdatesResponse(
        **list_exam_updates(
            organization=organization,
            category=category,
            status=status,
            search=search,
            calendar_only=calendar_only,
        )
    )


@router.post("/updates/sync")
def trigger_official_sources_sync(
    source_id: str | None = None,
    use_gemini: bool = False,
):
    return sync_official_sources(source_filter=source_id, use_gemini=use_gemini)


@router.get("/updates/{update_id}/history", response_model=list[ExamUpdateHistoryItem])
def get_exam_update_history(update_id: str) -> list[ExamUpdateHistoryItem]:
    return [ExamUpdateHistoryItem(**h) for h in get_update_history(update_id)]


@router.get("/revision/plan", response_model=RevisionPlanResponse)
def get_smart_revision_plan() -> RevisionPlanResponse:
    return RevisionPlanResponse(**sync_and_get_revision_plan())


@router.post("/revision/tasks", response_model=RevisionTaskItem)
def add_revision_task(payload: CreateRevisionTaskRequest) -> RevisionTaskItem:
    return RevisionTaskItem(
        **create_manual_revision_task(
            topic=payload.topic,
            scheduled_date=payload.scheduled_date,
            priority=payload.priority,
            document_id=payload.document_id,
            reason=payload.reason,
        )
    )


@router.post("/revision/tasks/{task_id}/complete", response_model=RevisionTaskItem)
def mark_revision_task_completed(
    task_id: str,
    payload: CompleteRevisionTaskRequest | None = None,
) -> RevisionTaskItem:
    notes = payload.notes if payload else ""
    return RevisionTaskItem(**complete_revision_task(task_id, notes=notes))


@router.get("/mastery", response_model=KnowledgeMasteryResponse)
def get_knowledge_mastery() -> KnowledgeMasteryResponse:
    return KnowledgeMasteryResponse(**compute_knowledge_mastery_and_readiness())
