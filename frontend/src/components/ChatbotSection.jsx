import { useState, useEffect } from 'react';
import { Send, Loader2, Bot, User, AlertCircle, Sparkles, BookOpen } from 'lucide-react';
import { askChatbot } from '../services/api';

const QUICK_PROMPTS = [
  'Summarize the main topics in this document',
  'Explain the most difficult concept in simple English',
  'Give practical examples for the key concepts',
];

function renderHighlightedInline(text) {
  const parts = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIdx = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(<span key={`t-${lastIdx}`}>{text.slice(lastIdx, match.index)}</span>);
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <mark
          key={`b-${match.index}`}
          className="rounded bg-[#FDE047] px-1 py-0.5 font-semibold text-slate-950"
        >
          {token.slice(2, -2)}
        </mark>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <span
          key={`i-${match.index}`}
          className="font-medium italic text-[#0a192f] dark:text-blue-200"
        >
          {token.slice(1, -1)}
        </span>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`c-${match.index}`}
          className="rounded bg-slate-200/80 px-1 py-0.5 font-mono text-xs text-[#0a192f] dark:bg-[#1d3557] dark:text-blue-200"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < text.length) {
    parts.push(<span key={`e-${lastIdx}`}>{text.slice(lastIdx)}</span>);
  }
  return parts;
}

function FormattedTutorReply({ content }) {
  const lines = (content || '').split(/\r?\n/);

  return (
    <div className="space-y-2 text-sm leading-relaxed">
      {lines.map((rawLine, idx) => {
        const trimmed = rawLine.trim();
        if (!trimmed) return null;
        if (/^[-*_]{3,}$/.test(trimmed)) {
          return <hr key={idx} className="my-2 border-slate-200 dark:border-[#1d3557]" />;
        }

        const heading = trimmed.match(/^#{1,6}\s+(.+)$/);
        if (heading) {
          return (
            <h4 key={idx} className="pt-1 font-bold text-[#0a192f] dark:text-blue-200">
              {renderHighlightedInline(heading[1])}
            </h4>
          );
        }

        const indent = rawLine.search(/\S/);
        const bullet = trimmed.match(/^[-*•]\s+(.+)$/);
        if (bullet) {
          return (
            <div
              key={idx}
              className={`flex items-start gap-2 ${indent >= 2 ? 'pl-5' : 'pl-1'}`}
            >
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0a192f] dark:bg-blue-400" />
              <span>{renderHighlightedInline(bullet[1])}</span>
            </div>
          );
        }

        // Plain paragraph: if it contains a leading "Key Term:" before colon without bold, highlight the key phrase
        if (!trimmed.includes('**')) {
          const colonMatch = trimmed.match(/^([A-Z][^.:]{2,45}:)\s+(.+)$/);
          if (colonMatch) {
            return (
              <p key={idx}>
                <mark className="rounded bg-[#FDE047] px-1 py-0.5 font-semibold text-slate-950">
                  {colonMatch[1]}
                </mark>{' '}
                {renderHighlightedInline(colonMatch[2])}
              </p>
            );
          }
        }

        return <p key={idx}>{renderHighlightedInline(trimmed)}</p>;
      })}
    </div>
  );
}

export default function ChatbotSection({ activeDocument }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [expandedSourcesIdx, setExpandedSourcesIdx] = useState(null);

  useEffect(() => {
    setMessages([]);
    setInput('');
    setError('');
  }, [activeDocument?.document_id]);

  if (!activeDocument) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
        <h2 className="text-lg font-bold text-[#0a192f] dark:text-white">
          No Active Document
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          Please upload or select a PDF document first to chat with your AI Tutor.
        </p>
      </div>
    );
  }

  const sendMessage = async (questionText) => {
    const trimmed = questionText.trim();
    if (!trimmed || isLoading) return;

    const userMsg = { role: 'user', content: trimmed };
    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    setInput('');
    setError('');
    setIsLoading(true);

    try {
      const response = await askChatbot({
        documentId: activeDocument.document_id,
        question: trimmed,
        history: messages,
      });

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: response.answer,
          sources: response.sources || [],
        },
      ]);
    } catch (err) {
      setError(err.message || 'Failed to get an answer from the AI Tutor.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendMessage(input);
  };

  return (
    <div className="flex h-[640px] flex-col rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
      {/* Header */}
      <div className="border-b border-slate-200 px-6 py-4 dark:border-[#1d3557]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-[#0a192f] dark:text-white">
              AI Study Tutor
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Grounded in <span className="font-semibold">{activeDocument.filename}</span> via ChromaDB RAG
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-[#0a192f] dark:bg-[#0a192f] dark:text-blue-200">
            <Sparkles className="h-3.5 w-3.5 text-blue-700 dark:text-blue-300" />
            Gemini + RAG
          </span>
        </div>

        {/* Quick Prompts */}
        <div className="mt-3 flex flex-wrap gap-2">
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={isLoading}
              onClick={() => sendMessage(prompt)}
              className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 transition hover:border-[#0a192f] hover:bg-blue-50 hover:text-[#0a192f] disabled:opacity-50 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-300 dark:hover:border-blue-400 dark:hover:text-white"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>

      {/* Chat Messages */}
      <div className="flex-1 space-y-4 overflow-y-auto p-6">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-slate-500 dark:text-slate-400">
            <Bot className="h-10 w-10 text-slate-300 dark:text-slate-600" />
            <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
              Ask anything about {activeDocument.filename}
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
              Request summaries, simple English explanations, real-world examples, or follow-up clarifications.
            </p>
          </div>
        ) : (
          messages.map((msg, idx) => (
            <div
              key={idx}
              className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {msg.role === 'assistant' && (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0a192f] text-white dark:bg-blue-600">
                  <Bot className="h-4 w-4" />
                </div>
              )}

              <div className="max-w-[80%] space-y-2">
                <div
                  className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'whitespace-pre-wrap bg-[#0a192f] text-white dark:bg-blue-600'
                      : 'border border-slate-200 bg-slate-50 text-slate-800 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-100'
                  }`}
                >
                  {msg.role === 'assistant' ? (
                    <FormattedTutorReply content={msg.content} />
                  ) : (
                    msg.content
                  )}
                </div>

                {msg.role === 'assistant' && msg.sources && msg.sources.length > 0 && (
                  <div>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedSourcesIdx(expandedSourcesIdx === idx ? null : idx)
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline dark:text-blue-300"
                    >
                      <BookOpen className="h-3 w-3" />
                      {expandedSourcesIdx === idx
                        ? 'Hide Sources'
                        : `View ${msg.sources.length} Sources`}
                    </button>
                    {expandedSourcesIdx === idx && (
                      <ul className="mt-1.5 space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-600 dark:border-[#1d3557] dark:bg-[#0a192f]/80 dark:text-slate-300">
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

        {isLoading && (
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-[#0a192f] dark:text-blue-300" />
            <span>Retrieving relevant context and generating answer...</span>
          </div>
        )}
      </div>

      {error && (
        <div className="mx-6 mb-2 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Input Bar */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-slate-200 p-4 dark:border-[#1d3557]"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask a question about your uploaded PDF..."
          className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-800 focus:border-[#0a192f] focus:outline-none dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-blue-400"
        />
        <button
          type="submit"
          disabled={!input.trim() || isLoading}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0a192f] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#112240] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
        >
          <Send className="h-4 w-4" />
          <span>Send</span>
        </button>
      </form>
    </div>
  );
}
