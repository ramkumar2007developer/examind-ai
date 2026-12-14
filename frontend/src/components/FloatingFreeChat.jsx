import { useState } from 'react';
import {
  MessageCircleQuestion,
  X,
  Send,
  Trash2,
  Bot,
  User,
  Globe,
  AlertCircle,
} from 'lucide-react';
import { askFreeDoubtChat } from '../services/api';
import SafeMarkdown from './SafeMarkdown';

const SAMPLE_PROMPTS = {
  en: [
    'Find exams for my qualification.',
    'Government exams after 12th.',
    'Government exams after graduation.',
    'Check exam eligibility.',
    'Explain exam pattern.',
    'How to apply?',
    'Current exam notifications.',
    'Create my study plan.',
  ],
  ta: [
    'என் தகுதிக்கு ஏற்ற அரசுத் தேர்வுகளைக் கண்டறியவும்.',
    '12-ஆம் வகுப்புக்குப் பிறகு அரசுத் தேர்வுகள்.',
    'பட்டப்படிப்புக்குப் பிறகு அரசுத் தேர்வுகள்.',
    'தேர்வுத் தகுதி வரம்பை சரிபார்க்கவும்.',
    'தேர்வு முறையை விளக்கவும்.',
    'எப்படி விண்ணப்பிப்பது?',
    'தற்போதைய தேர்வு அறிவிப்புகள்.',
    'என் படிப்புத் திட்டத்தை உருவாக்கவும்.',
  ],
};

export default function FloatingFreeChat() {
  const [isOpen, setIsOpen] = useState(false);
  const [language, setLanguage] = useState('en');
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [notice, setNotice] = useState('');
  const [isSending, setIsSending] = useState(false);

  const handleSend = async (text) => {
    const trimmed = text.trim();
    if (!trimmed || isSending) return;

    const userMsg = { role: 'user', content: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setNotice('');
    setIsSending(true);

    try {
      const data = await askFreeDoubtChat({
        question: trimmed,
        language,
        history: messages.slice(-8),
      });

      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: data.answer },
      ]);
    } catch (err) {
      setNotice(
        err.message || 'Unable to answer right now. Please try again.'
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    handleSend(input);
  };

  const handleClear = () => {
    setMessages([]);
    setNotice('');
  };

  return (
    <div className="fixed right-5 bottom-5 z-40">
      {isOpen && (
        <div className="mb-3 flex h-[470px] w-[calc(100vw-2.5rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:w-96 dark:border-[#1d3557] dark:bg-[#112240]">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 bg-[#0a192f] px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/20 text-blue-300">
                <MessageCircleQuestion className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-bold leading-tight">Free AI Doubt Chat</p>
                <p className="text-[11px] text-blue-200/80">
                  Session-only • English & Tamil
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <div className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-xs">
                <Globe className="h-3.5 w-3.5 text-blue-200" />
                <select
                  aria-label="Chat Language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-white focus:outline-none"
                >
                  <option value="en" className="text-slate-900">
                    EN
                  </option>
                  <option value="ta" className="text-slate-900">
                    தமிழ்
                  </option>
                </select>
              </div>

              <button
                type="button"
                onClick={handleClear}
                title="Clear chat"
                aria-label="Clear chat"
                className="rounded-lg p-1.5 text-blue-100 transition hover:bg-white/10"
              >
                <Trash2 className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                title="Close chat"
                aria-label="Close chat"
                className="rounded-lg p-1.5 text-blue-100 transition hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/70 p-4 dark:bg-[#071121]/70">
            {messages.length === 0 ? (
              <div className="space-y-3 text-center">
                <div className="mx-auto mt-2 flex h-10 w-10 items-center justify-center rounded-xl bg-[#0a192f] text-white dark:bg-blue-600">
                  <Bot className="h-5 w-5" />
                </div>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {language === 'ta'
                    ? 'கணிதம், அறிவியல், Reasoning மற்றும் போட்டித் தேர்வு சந்தேகங்களை கேளுங்கள்.'
                    : 'Ask quick Maths, Science, Reasoning, GK, or exam pattern doubts without login.'}
                </p>
                <div className="flex flex-col gap-1.5 pt-1 text-left">
                  {SAMPLE_PROMPTS[language].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleSend(prompt)}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 transition hover:border-blue-400 hover:bg-blue-50/60 dark:border-[#1d3557] dark:bg-[#112240] dark:text-slate-200 dark:hover:border-blue-400"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => (
                <div
                  key={idx}
                  className={`flex gap-2 ${
                    msg.role === 'user' ? 'justify-end' : 'justify-start'
                  }`}
                >
                  {msg.role === 'assistant' && (
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0a192f] text-white dark:bg-blue-600">
                      <Bot className="h-3.5 w-3.5" />
                    </div>
                  )}
                  <div
                    className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'whitespace-pre-wrap bg-[#0a192f] text-white dark:bg-blue-600'
                        : 'border border-slate-200 bg-white text-slate-800 dark:border-[#1d3557] dark:bg-[#112240] dark:text-slate-100'
                    }`}
                  >
                    {msg.role === 'user' ? msg.content : <SafeMarkdown content={msg.content} />}
                  </div>
                  {msg.role === 'user' && (
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-[#0a192f] dark:bg-[#1d3557] dark:text-blue-200">
                      <User className="h-3.5 w-3.5" />
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {notice && (
            <div className="mx-3 mb-2 flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {/* Input */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-slate-200 bg-white p-3 dark:border-[#1d3557] dark:bg-[#112240]"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                language === 'ta'
                  ? 'உங்கள் சந்தேகத்தை கேளுங்கள்...'
                  : 'Ask an exam doubt...'
              }
              className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#0a192f] focus:outline-none dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-100 dark:placeholder:text-slate-400"
            />
            <button
              type="submit"
              disabled={!input.trim() || isSending}
              aria-label="Send doubt"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0a192f] text-white transition hover:bg-[#112240] disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Floating Toggle Button (Robot Avatar + "Need any help?" pill) */}
      <div className="flex items-center justify-end">
        {!isOpen && (
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className="mr-[-8px] rounded-l-xl border border-r-0 border-blue-400/50 bg-[#0a192f] py-2 pr-4 pl-3.5 text-xs font-semibold text-white shadow-[0_0_18px_rgba(59,130,246,0.28)] transition hover:border-cyan-400/70 hover:bg-[#112240] dark:bg-[#112240]"
          >
            Need any help?
          </button>
        )}

        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-label={isOpen ? 'Close Free AI Doubt Chat' : 'Open Free AI Doubt Chat'}
          className="group relative flex h-16 w-16 items-center justify-center rounded-2xl border border-blue-400/60 bg-gradient-to-br from-[#0a192f] via-[#112240] to-[#1d3557] text-white shadow-[0_0_24px_rgba(59,130,246,0.35)] transition-all duration-200 hover:-translate-y-0.5 hover:border-cyan-300/80 hover:shadow-[0_0_28px_rgba(56,189,248,0.55)] active:scale-95"
        >
          {isOpen ? (
            <X className="h-6 w-6" />
          ) : (
            <svg
              viewBox="0 0 64 64"
              className="h-12 w-12 drop-shadow-[0_4px_8px_rgba(0,0,0,0.45)] transition-transform duration-200 group-hover:scale-105"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="botHeadGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#60a5fa" />
                  <stop offset="55%" stopColor="#3b82f6" />
                  <stop offset="100%" stopColor="#1d4ed8" />
                </linearGradient>
              </defs>
              {/* Shadow */}
              <ellipse cx="32" cy="57" rx="13" ry="2.5" fill="#020617" opacity="0.45" />
              {/* Antenna */}
              <line x1="32" y1="10" x2="32" y2="18" stroke="#93c5fd" strokeWidth="2.5" strokeLinecap="round" />
              <circle cx="32" cy="8.5" r="3.2" fill="#38bdf8" />
              {/* Side Ears */}
              <rect x="7.5" y="29" width="6.5" height="12" rx="3.2" fill="#1e40af" />
              <rect x="50" y="29" width="6.5" height="12" rx="3.2" fill="#1e40af" />
              {/* Robot Head */}
              <rect x="13" y="18" width="38" height="31" rx="12" fill="url(#botHeadGrad)" stroke="#bfdbfe" strokeWidth="1.2" />
              {/* Top Gloss */}
              <path d="M21 21.5 H43" stroke="#e0f2fe" strokeWidth="2" strokeLinecap="round" opacity="0.65" />
              {/* Dark Visor */}
              <rect x="19" y="25" width="26" height="17" rx="7.5" fill="#061124" />
              {/* Glowing Eyes */}
              <ellipse cx="26.5" cy="32.5" rx="3" ry="3.2" fill="#e0f2fe" />
              <ellipse cx="37.5" cy="32.5" rx="3" ry="3.2" fill="#e0f2fe" />
              {/* Smile */}
              <path d="M27.5 37.5 Q32 40.5 36.5 37.5" fill="none" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
            </svg>
          )}
        </button>
      </div>
    </div>
  );
}
