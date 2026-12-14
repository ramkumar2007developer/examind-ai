import { useState, useEffect, useRef } from 'react';
import {
  Bot,
  Plus,
  Send,
  Loader2,
  Pencil,
  Trash2,
  Check,
  X,
  Download,
  BookOpen,
  User,
  AlertCircle,
  MessageSquare,
  Sparkles,
  FileText,
  Target,
} from 'lucide-react';
import {
  getAssistantContext,
  listAssistantSessions,
  createAssistantSession,
  getAssistantSession,
  renameAssistantSession,
  deleteAssistantSession,
  sendAssistantMessage,
  getAssistantExportUrl,
} from '../services/api';
import SafeMarkdown from './SafeMarkdown';

const QUICK_PROMPTS = [
  'Analyze my weak topics and suggest targeted improvements',
  'Create a personalized daily and weekly study plan',
  'Give me a competitive exam roadmap, syllabus & exam pattern',
  'Recommend standard books, YouTube channels & official PYQ portals',
  'Summarize my uploaded study material with key revision points',
];

export default function PersonalAssistantSection({
  documents = [],
  activeDocument = null,
  refreshToken = 0,
}) {
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [contextSummary, setContextSummary] = useState(null);
  const [selectedDocId, setSelectedDocId] = useState(activeDocument?.document_id || '');
  const [input, setInput] = useState('');
  const [isLoadingSessions, setIsLoadingSessions] = useState(true);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [expandedSourceMsgId, setExpandedSourceMsgId] = useState(null);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);

  const messagesEndRef = useRef(null);

  const loadContext = async () => {
    try {
      const ctx = await getAssistantContext();
      setContextSummary(ctx);
    } catch {
      // Non-blocking context summary fetch
    }
  };

  const openSession = async (sessionId) => {
    if (!sessionId) return;
    setActiveSessionId(sessionId);
    setMobileHistoryOpen(false);
    setIsLoadingMessages(true);
    setError('');
    try {
      const data = await getAssistantSession(sessionId);
      setMessages(data.messages || []);
    } catch (err) {
      setError(err.message || 'Failed to load conversation.');
    } finally {
      setIsLoadingMessages(false);
    }
  };

  const loadSessions = async (selectId = null) => {
    setIsLoadingSessions(true);
    try {
      const res = await listAssistantSessions();
      const list = res.sessions || [];
      setSessions(list);
      const targetId = selectId || (list.length > 0 ? list[0].session_id : null);
      if (targetId) {
        await openSession(targetId);
      } else {
        setActiveSessionId(null);
        setMessages([]);
      }
    } catch (err) {
      setError(err.message || 'Failed to load chat history.');
    } finally {
      setIsLoadingSessions(false);
    }
  };

  useEffect(() => {
    loadSessions();
    loadContext();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadContext();
  }, [refreshToken, documents.length]);

  useEffect(() => {
    if (selectedDocId && !documents.some((d) => d.document_id === selectedDocId)) {
      setSelectedDocId('');
    } else if (activeDocument?.document_id && !selectedDocId) {
      setSelectedDocId(activeDocument.document_id);
    }
  }, [activeDocument?.document_id, documents, selectedDocId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  const handleNewChat = async () => {
    setError('');
    try {
      const created = await createAssistantSession('New Study Chat');
      setSessions((prev) => [created, ...prev]);
      setActiveSessionId(created.session_id);
      setMessages([]);
      setMobileHistoryOpen(false);
      return created.session_id;
    } catch (err) {
      setError(err.message || 'Could not create new chat.');
      return null;
    }
  };

  const handleSaveRename = async (sessionId) => {
    const trimmed = editingTitle.trim();
    if (!trimmed) {
      setEditingId(null);
      return;
    }
    try {
      const updated = await renameAssistantSession(sessionId, trimmed);
      setSessions((prev) =>
        prev.map((s) => (s.session_id === sessionId ? updated : s))
      );
      setEditingId(null);
    } catch (err) {
      setError(err.message || 'Failed to rename conversation.');
    }
  };

  const handleDeleteSession = async (sessionId) => {
    try {
      await deleteAssistantSession(sessionId);
      const remaining = sessions.filter((s) => s.session_id !== sessionId);
      setSessions(remaining);
      if (activeSessionId === sessionId) {
        if (remaining.length > 0) {
          await openSession(remaining[0].session_id);
        } else {
          setActiveSessionId(null);
          setMessages([]);
        }
      }
    } catch (err) {
      setError(err.message || 'Failed to delete conversation.');
    }
  };

  const handleSend = async (customPrompt) => {
    const text = (customPrompt ?? input).trim();
    if (!text || isSending) return;

    setError('');
    setIsSending(true);
    if (!customPrompt) setInput('');

    let targetSessionId = activeSessionId;
    if (!targetSessionId) {
      targetSessionId = await handleNewChat();
      if (!targetSessionId) {
        setIsSending(false);
        return;
      }
    }

    const tempId = `temp-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        message_id: tempId,
        session_id: targetSessionId,
        role: 'user',
        content: text,
        sources: [],
      },
    ]);

    try {
      const res = await sendAssistantMessage({
        sessionId: targetSessionId,
        message: text,
        documentId: selectedDocId || null,
      });

      setMessages((prev) => [
        ...prev.filter((m) => m.message_id !== tempId),
        res.user_message,
        res.assistant_message,
      ]);

      setSessions((prev) => {
        const filtered = prev.filter((s) => s.session_id !== res.session.session_id);
        return [res.session, ...filtered];
      });
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.message_id !== tempId));
      setError(err.message || 'Failed to get response from Personal AI Assistant.');
    } finally {
      setIsSending(false);
    }
  };

  const activeSession = sessions.find((s) => s.session_id === activeSessionId) || null;

  return (
    <div className="grid min-h-[600px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:grid-cols-12 dark:border-[#1d3557] dark:bg-[#112240]">
      {/* Left Sidebar: Saved Chat Sessions */}
      <aside className="flex flex-col border-b border-slate-200 bg-slate-50/70 lg:col-span-4 lg:border-r lg:border-b-0 xl:col-span-3 dark:border-[#1d3557] dark:bg-[#0a192f]/60">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 p-4 dark:border-[#1d3557]">
          <button
            type="button"
            onClick={handleNewChat}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0a192f] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#112240] dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <Plus className="h-4 w-4" />
            New Chat
          </button>
          <button
            type="button"
            onClick={() => setMobileHistoryOpen((prev) => !prev)}
            className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-semibold text-[#0a192f] lg:hidden dark:border-[#1d3557] dark:text-slate-200"
          >
            History ({sessions.length})
          </button>
        </div>

        <div
          className={`max-h-[480px] flex-1 space-y-1.5 overflow-y-auto p-3 ${
            mobileHistoryOpen ? 'block' : 'hidden lg:block'
          }`}
        >
          {isLoadingSessions ? (
            <div className="flex items-center gap-2 p-3 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading conversations...
            </div>
          ) : sessions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-[#1d3557] dark:text-slate-400">
              No saved chats yet. Start a conversation to save your study history.
            </div>
          ) : (
            sessions.map((s) => {
              const isActive = s.session_id === activeSessionId;
              const isEditing = editingId === s.session_id;
              return (
                <div
                  key={s.session_id}
                  className={`group flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs transition ${
                    isActive
                      ? 'border-[#0a192f] bg-[#0a192f] text-white dark:border-blue-500 dark:bg-blue-600'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-blue-400 dark:border-[#1d3557] dark:bg-[#112240] dark:text-slate-200'
                  }`}
                >
                  {isEditing ? (
                    <div className="flex flex-1 items-center gap-1">
                      <input
                        type="text"
                        value={editingTitle}
                        onChange={(e) => setEditingTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveRename(s.session_id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        className="w-full rounded bg-white px-2 py-1 text-xs text-slate-900 focus:outline-none"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveRename(s.session_id)}
                        className="rounded p-1 text-emerald-500 hover:bg-white/20"
                        title="Save title"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded p-1 text-slate-400 hover:bg-white/20"
                        title="Cancel"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => openSession(s.session_id)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-80" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold">{s.title}</p>
                          <p
                            className={`text-[10px] ${
                              isActive ? 'text-blue-100' : 'text-slate-400'
                            }`}
                          >
                            {s.message_count} messages
                          </p>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(s.session_id);
                            setEditingTitle(s.title);
                          }}
                          title="Rename chat"
                          className={`rounded p-1 transition ${
                            isActive
                              ? 'text-blue-100 hover:bg-white/20'
                              : 'text-slate-400 hover:text-[#0a192f] dark:hover:text-white'
                          }`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSession(s.session_id)}
                          title="Delete chat"
                          className={`rounded p-1 transition ${
                            isActive
                              ? 'text-blue-100 hover:bg-red-500/80'
                              : 'text-slate-400 hover:text-red-600'
                          }`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Workspace: Personalized Assistant Chat */}
      <div className="flex flex-col lg:col-span-8 xl:col-span-9">
        {/* Header & Export Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4 dark:border-[#1d3557]">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0a192f] text-white dark:bg-blue-600">
              <Bot className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold text-[#0a192f] sm:text-lg dark:text-white">
                {activeSession?.title || 'Personal AI Learning Assistant'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Personalized mentor grounded in your documents, test history &amp; weak topics
              </p>
            </div>
          </div>

          {activeSessionId && (
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={getAssistantExportUrl(activeSessionId, 'txt')}
                download
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0a192f] transition hover:bg-slate-50 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-200 dark:hover:bg-[#1d3557]"
              >
                <Download className="h-3.5 w-3.5" />
                TXT
              </a>
              <a
                href={getAssistantExportUrl(activeSessionId, 'pdf')}
                download
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0a192f] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#112240] dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <Download className="h-3.5 w-3.5" />
                PDF
              </a>
            </div>
          )}
        </div>

        {/* Live Personalization Summary Bar */}
        {contextSummary && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50/80 px-6 py-2.5 text-xs dark:border-[#1d3557] dark:bg-[#0a192f]/40">
            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 font-semibold text-[#0a192f] ring-1 ring-slate-200 dark:bg-[#112240] dark:text-blue-200 dark:ring-[#1d3557]">
              <FileText className="h-3 w-3" />
              Docs: {contextSummary.documents_count}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 font-semibold text-[#0a192f] ring-1 ring-slate-200 dark:bg-[#112240] dark:text-blue-200 dark:ring-[#1d3557]">
              <Target className="h-3 w-3" />
              Tests: {contextSummary.total_tests} (
              {contextSummary.total_tests > 0 ? `${contextSummary.overall_accuracy}%` : 'No data'})
            </span>
            {contextSummary.weak_topics?.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:ring-amber-800">
                Weak: {contextSummary.weak_topics.slice(0, 3).join(', ')}
              </span>
            )}
          </div>
        )}

        {/* Quick Prompts & Document Focus */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-6 py-2.5 dark:border-[#1d3557]">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={isSending}
                onClick={() => handleSend(q)}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-[#0a192f] transition hover:border-[#0a192f] hover:bg-blue-50 disabled:opacity-50 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-blue-200 dark:hover:border-blue-400"
              >
                <Sparkles className="h-3 w-3 shrink-0" />
                {q}
              </button>
            ))}
          </div>

          {documents.length > 0 && (
            <select
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              aria-label="Focus document for RAG context"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-[#0a192f] dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-200"
            >
              <option value="">All Uploaded Docs ({documents.length})</option>
              {documents.map((doc) => (
                <option key={doc.document_id} value={doc.document_id}>
                  {doc.filename}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Message Feed */}
        <div className="max-h-[400px] flex-1 space-y-4 overflow-y-auto p-6">
          {isLoadingMessages ? (
            <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading conversation...
            </div>
          ) : messages.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600 dark:border-[#1d3557] dark:bg-[#0a192f]/60 dark:text-slate-300">
              <p className="font-semibold text-[#0a192f] dark:text-white">
                Welcome to your Personal AI Learning Assistant
              </p>
              <p className="mt-1 text-xs leading-relaxed">
                Ask for exam roadmaps, daily/weekly study plans, book &amp; YouTube resources, official
                PYQ portals, weak-topic improvement strategies, or subject doubts grounded in your
                uploaded materials. Conversations are saved automatically and can be exported anytime.
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.message_id}
                className={`flex items-start gap-3 ${
                  msg.role === 'user' ? 'justify-end' : 'justify-start'
                }`}
              >
                {msg.role === 'assistant' && (
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0a192f] text-white dark:bg-blue-600">
                    <Bot className="h-4 w-4" />
                  </div>
                )}

                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-[#0a192f] text-white dark:bg-blue-600'
                      : 'border border-slate-200 bg-slate-50 text-slate-800 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-100'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  ) : (
                    <SafeMarkdown content={msg.content} />
                  )}

                  {msg.role === 'assistant' && msg.sources?.length > 0 && (
                    <div className="mt-2 border-t border-slate-200 pt-2 dark:border-[#1d3557]">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSourceMsgId(
                            expandedSourceMsgId === msg.message_id ? null : msg.message_id
                          )
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline dark:text-blue-300"
                      >
                        <BookOpen className="h-3 w-3" />
                        {expandedSourceMsgId === msg.message_id
                          ? 'Hide Sources'
                          : `View ${msg.sources.length} Document Sources`}
                      </button>
                      {expandedSourceMsgId === msg.message_id && (
                        <ul className="mt-1.5 space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                          {msg.sources.map((src, sIdx) => (
                            <li key={sIdx}>{src}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>

                {msg.role === 'user' && (
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-[#0a192f] dark:bg-[#1d3557] dark:text-blue-200">
                    <User className="h-4 w-4" />
                  </div>
                )}
              </div>
            ))
          )}

          {isSending && (
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-[#0a192f] dark:text-blue-300" />
              Preparing personalized guidance from your documents &amp; performance data...
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {error && (
          <div className="mx-6 mb-2 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center gap-2 border-t border-slate-200 p-4 dark:border-[#1d3557]"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask for study plans, roadmaps, book/YouTube/PYQ tips, or document doubts..."
            className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-800 focus:border-[#0a192f] focus:outline-none dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-blue-400"
          />
          <button
            type="submit"
            disabled={!input.trim() || isSending}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0a192f] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#112240] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <Send className="h-4 w-4" />
            <span>Send</span>
          </button>
        </form>
      </div>
    </div>
  );
}
