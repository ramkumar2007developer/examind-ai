const rawOrigin = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
export const API_BASE = rawOrigin ? `${rawOrigin}/api` : '/api';

async function handleResponse(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.detail || data.message || `Request failed (${response.status})`);
  }
  return data;
}

export async function checkHealth() {
  const res = await fetch(`${API_BASE}/health`);
  return handleResponse(res);
}

export async function uploadDocument(file) {
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(`${API_BASE}/documents/upload`, {
    method: 'POST',
    body: formData,
  });
  return handleResponse(res);
}

export const uploadPdf = uploadDocument;

export async function deleteDocument(documentId) {
  const res = await fetch(`${API_BASE}/documents/${documentId}`, {
    method: 'DELETE',
  });
  return handleResponse(res);
}

export async function listDocuments() {
  const res = await fetch(`${API_BASE}/documents`);
  return handleResponse(res);
}

export async function generateMcqs({ documentId, topic, difficulty, count }) {
  const res = await fetch(`${API_BASE}/mcq/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      document_id: documentId,
      topic,
      difficulty,
      count,
    }),
  });
  return handleResponse(res);
}

export async function submitMcqTest({ testId, answers }) {
  const res = await fetch(`${API_BASE}/mcq/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      test_id: testId,
      answers,
    }),
  });
  return handleResponse(res);
}

export async function listTestHistory() {
  const res = await fetch(`${API_BASE}/tests`);
  return handleResponse(res);
}

export async function getPerformanceAnalytics() {
  const res = await fetch(`${API_BASE}/analytics/performance`);
  return handleResponse(res);
}

export async function askChatbot({ documentId, question, history = [] }) {
  const res = await fetch(`${API_BASE}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      document_id: documentId,
      question,
      history,
    }),
  });
  return handleResponse(res);
}

export async function teachTopic({
  documentId,
  topic,
  followUp = '',
  history = [],
  signal,
}) {
  const res = await fetch(`${API_BASE}/documents/${documentId}/teach`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      topic,
      follow_up: followUp,
      history,
    }),
    signal,
  });
  return handleResponse(res);
}

export async function getAssistantContext() {
  const res = await fetch(`${API_BASE}/assistant/context`);
  return handleResponse(res);
}

export async function listAssistantSessions() {
  const res = await fetch(`${API_BASE}/assistant/sessions`);
  return handleResponse(res);
}

export async function createAssistantSession(title = 'New Study Chat') {
  const res = await fetch(`${API_BASE}/assistant/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
  return handleResponse(res);
}

export async function getAssistantSession(sessionId) {
  const res = await fetch(`${API_BASE}/assistant/sessions/${sessionId}`);
  return handleResponse(res);
}

export async function renameAssistantSession(sessionId, title) {
  const res = await fetch(`${API_BASE}/assistant/sessions/${sessionId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
  return handleResponse(res);
}

export async function deleteAssistantSession(sessionId) {
  const res = await fetch(`${API_BASE}/assistant/sessions/${sessionId}`, {
    method: 'DELETE',
  });
  return handleResponse(res);
}

export async function sendAssistantMessage({ sessionId, message, documentId = null }) {
  const res = await fetch(`${API_BASE}/assistant/sessions/${sessionId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message,
      document_id: documentId || null,
    }),
  });
  return handleResponse(res);
}

export function getAssistantExportUrl(sessionId, format = 'txt') {
  return `${API_BASE}/assistant/sessions/${sessionId}/export?format=${encodeURIComponent(format)}`;
}

export async function askFreeDoubtChat({ question, language = 'en', history = [] }) {
  const res = await fetch(`${API_BASE}/free-chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      question,
      language,
      history,
    }),
  });
  return handleResponse(res);
}

export async function listExamUpdates({
  organization = '',
  category = '',
  status = '',
  search = '',
  calendarOnly = false,
} = {}) {
  const params = new URLSearchParams();
  if (organization && organization !== 'All') params.set('organization', organization);
  if (category && category !== 'All') params.set('category', category);
  if (status && status !== 'All') params.set('status', status);
  if (search.trim()) params.set('search', search.trim());
  if (calendarOnly) params.set('calendar_only', 'true');
  const qs = params.toString();
  const res = await fetch(`${API_BASE}/updates${qs ? `?${qs}` : ''}`);
  return handleResponse(res);
}

export async function syncOfficialUpdates(sourceId = null) {
  const params = new URLSearchParams();
  if (sourceId) params.set('source_id', sourceId);
  const qs = params.toString();
  const res = await fetch(`${API_BASE}/updates/sync${qs ? `?${qs}` : ''}`, {
    method: 'POST',
  });
  return handleResponse(res);
}

export async function getExamUpdateHistory(updateId) {
  const res = await fetch(`${API_BASE}/updates/${updateId}/history`);
  return handleResponse(res);
}

export async function getRevisionPlan() {
  const res = await fetch(`${API_BASE}/revision/plan`);
  return handleResponse(res);
}

export async function createRevisionTask({
  topic,
  scheduledDate,
  priority = 'Medium',
  documentId = null,
  reason = '',
}) {
  const res = await fetch(`${API_BASE}/revision/tasks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      topic,
      scheduled_date: scheduledDate,
      priority,
      document_id: documentId || null,
      reason,
    }),
  });
  return handleResponse(res);
}

export async function completeRevisionTask(taskId, notes = '') {
  const res = await fetch(`${API_BASE}/revision/tasks/${taskId}/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ notes }),
  });
  return handleResponse(res);
}

export async function getKnowledgeMastery() {
  const res = await fetch(`${API_BASE}/mastery`);
  return handleResponse(res);
}

