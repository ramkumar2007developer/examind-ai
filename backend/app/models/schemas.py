from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: str
    app: str
    gemini_configured: bool
    database_backend: str = "sqlite"


class TopicItem(BaseModel):
    title: str
    subtopics: List[str] = Field(default_factory=list)


class DocumentSummary(BaseModel):
    document_id: str
    filename: str
    file_type: str = "pdf"
    page_count: int
    char_count: int
    topics: List[TopicItem] = Field(default_factory=list)
    text_preview: str = ""
    chunk_count: int = 0


class DocumentListResponse(BaseModel):
    documents: List[DocumentSummary]


class DeleteDocumentResponse(BaseModel):
    document_id: str
    deleted: bool


class McqGenerateRequest(BaseModel):
    document_id: str
    topic: str
    difficulty: Literal["Easy", "Medium", "Hard"] = "Medium"
    count: Literal[5, 10, 15] = 5


class McqQuestionPublic(BaseModel):
    id: str
    question: str
    options: List[str]
    topic: str = ""
    difficulty: str = ""


class McqGenerateResponse(BaseModel):
    test_id: str
    document_id: str
    topic: str
    difficulty: str
    questions: List[McqQuestionPublic]


class McqSubmitRequest(BaseModel):
    test_id: str
    answers: Dict[str, int]


class McqEvaluationDetail(BaseModel):
    question_id: str
    selected_index: Optional[int]
    correct_index: int
    is_correct: bool
    explanation: str
    source_reference: str = ""


class McqSubmitResponse(BaseModel):
    test_id: str
    topic: str = ""
    difficulty: str = ""
    score: int
    total: int
    percentage: float
    details: List[McqEvaluationDetail]


class TestHistoryItem(BaseModel):
    test_id: str
    document_id: str
    document_filename: str = ""
    topic: str
    difficulty: str
    score: int
    total: int
    percentage: float
    submitted_at: Optional[str] = None


class TestHistoryResponse(BaseModel):
    tests: List[TestHistoryItem]


class TopicPerformanceItem(BaseModel):
    topic: str
    tests_count: int
    questions_attempted: int
    correct_answers: int
    accuracy: float
    status: Literal["Strong", "Average", "Weak", "Insufficient Data"]
    last_tested_at: Optional[str] = None


class PerformanceAnalyticsResponse(BaseModel):
    total_tests: int
    total_questions_attempted: int
    correct_answers: int
    incorrect_answers: int
    overall_accuracy: float
    min_questions_for_mastery: int = 5
    topic_performance: List[TopicPerformanceItem] = Field(default_factory=list)
    strong_topics: List[str] = Field(default_factory=list)
    average_topics: List[str] = Field(default_factory=list)
    weak_topics: List[str] = Field(default_factory=list)
    insufficient_data_topics: List[str] = Field(default_factory=list)
    recent_tests: List[TestHistoryItem] = Field(default_factory=list)


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    document_id: str
    question: str = Field(..., min_length=1)
    history: List[ChatMessage] = Field(default_factory=list)


class ChatResponse(BaseModel):
    answer: str
    sources: List[str] = Field(default_factory=list)


class TeachRequest(BaseModel):
    topic: str = Field(..., min_length=1)
    follow_up: str = ""
    history: List[ChatMessage] = Field(default_factory=list)


class TeachResponse(BaseModel):
    topic: str
    content: str
    sources: List[str] = Field(default_factory=list)


class TeachTtsRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2500)
    teacher: Literal["RIO", "SRI"] = "RIO"
    language: Literal["auto", "tamil", "english"] = "auto"


class ChatSessionCreateRequest(BaseModel):
    title: str = Field(default="New Study Chat", max_length=255)


class ChatSessionRenameRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)


class ChatSessionSummary(BaseModel):
    session_id: str
    title: str
    message_count: int = 0
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class ChatSessionListResponse(BaseModel):
    sessions: List[ChatSessionSummary]


class ChatMessageItem(BaseModel):
    message_id: str
    session_id: str
    role: Literal["user", "assistant"]
    content: str
    sources: List[str] = Field(default_factory=list)
    created_at: Optional[str] = None


class ChatSessionDetailResponse(BaseModel):
    session: ChatSessionSummary
    messages: List[ChatMessageItem]


class DeleteChatSessionResponse(BaseModel):
    session_id: str
    deleted: bool


class AssistantMessageRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    document_id: Optional[str] = None


class AssistantMessageResponse(BaseModel):
    session: ChatSessionSummary
    user_message: ChatMessageItem
    assistant_message: ChatMessageItem


class AssistantContextSummary(BaseModel):
    documents_count: int
    total_tests: int
    overall_accuracy: float
    weak_topics: List[str] = Field(default_factory=list)
    average_topics: List[str] = Field(default_factory=list)
    strong_topics: List[str] = Field(default_factory=list)
    insufficient_data_topics: List[str] = Field(default_factory=list)


class FreeChatRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=1500)
    language: Literal["en", "ta"] = "en"
    history: List[ChatMessage] = Field(default_factory=list)


class FreeChatResponse(BaseModel):
    answer: str
    language: Literal["en", "ta"]


class ExamSourceSummary(BaseModel):
    source_id: str
    organization: str
    name: str
    base_url: str
    notifications_url: str
    calendar_url: str
    syllabus_url: Optional[str] = None
    pyq_url: Optional[str] = None
    last_checked_at: Optional[str] = None
    last_status: str = "never"
    last_error: Optional[str] = None
    items_found: int = 0


class ExamUpdateItem(BaseModel):
    update_id: str
    source_id: str
    organization: str
    exam_name: str
    update_title: str
    category: str
    important_details: str
    published_date: Optional[str] = None
    application_start_date: Optional[str] = None
    application_end_date: Optional[str] = None
    exam_date: Optional[str] = None
    verification_status: Literal["Confirmed", "Tentative", "Unverified", "Expired", "Superseded"]
    official_website_url: str
    pdf_url: Optional[str] = None
    last_checked_at: Optional[str] = None
    updated_at: Optional[str] = None


class SourceCheckLogItem(BaseModel):
    log_id: str
    source_id: str
    status: str
    items_fetched: int
    new_items: int
    updated_items: int
    message: str
    checked_at: Optional[str] = None


class ExamUpdatesResponse(BaseModel):
    updates: List[ExamUpdateItem]
    sources: List[ExamSourceSummary]
    recent_logs: List[SourceCheckLogItem]
    sync_interval_hours: int = 6


class ExamUpdateHistoryItem(BaseModel):
    history_id: str
    previous_title: str
    previous_details: str
    previous_status: str
    previous_exam_date: Optional[str] = None
    change_note: str
    recorded_at: Optional[str] = None


class RevisionTaskItem(BaseModel):
    task_id: str
    document_id: Optional[str] = None
    topic: str
    priority: Literal["High", "Medium", "Low"]
    scheduled_date: str
    status: Literal["pending", "completed"]
    reason: str
    source_type: str = "auto"
    completed_at: Optional[str] = None


class RevisionCalendarDay(BaseModel):
    date: str
    label: str
    pending_count: int
    completed_count: int
    tasks: List[RevisionTaskItem]


class RevisionHistoryItem(BaseModel):
    history_id: str
    task_id: Optional[str] = None
    topic: str
    action: str
    notes: str
    completed_at: Optional[str] = None


class RevisionPlanResponse(BaseModel):
    daily_tasks: List[RevisionTaskItem]
    weekly_tasks: List[RevisionTaskItem]
    pending_tasks: List[RevisionTaskItem]
    completed_tasks: List[RevisionTaskItem]
    calendar_days: List[RevisionCalendarDay]
    revision_history: List[RevisionHistoryItem]
    algorithm_summary: str


class CreateRevisionTaskRequest(BaseModel):
    topic: str = Field(..., min_length=1, max_length=255)
    scheduled_date: str = Field(..., min_length=8, max_length=16)
    priority: Literal["High", "Medium", "Low"] = "Medium"
    document_id: Optional[str] = None
    reason: str = ""


class CompleteRevisionTaskRequest(BaseModel):
    notes: str = ""


class MasteryTopicItem(BaseModel):
    topic: str
    document_id: Optional[str] = None
    document_filename: str = ""
    accuracy: float
    attempts: int
    tests_count: int
    mastery_level: Literal["Strong", "Average", "Needs Improvement", "Insufficient Data"]
    last_studied_at: Optional[str] = None
    progress_percent: float


class ReadinessComponent(BaseModel):
    name: str
    weight_pct: int
    value_pct: float


class ExamReadinessEstimate(BaseModel):
    score: float
    band: str
    components: List[ReadinessComponent]
    formula_explanation: str
    disclaimer: str


class MasterySummaryCounts(BaseModel):
    strong: int
    average: int
    needs_improvement: int
    insufficient_data: int


class KnowledgeMasteryResponse(BaseModel):
    min_attempts_for_mastery: int
    summary: MasterySummaryCounts
    topics: List[MasteryTopicItem]
    readiness: ExamReadinessEstimate

