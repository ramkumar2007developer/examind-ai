import { useState, useRef, useEffect } from 'react';
import {
  MessageCircleQuestion,
  Globe,
  Trash2,
  Send,
  Loader2,
  Bot,
  User,
  AlertCircle,
  Sparkles,
  ShieldCheck,
} from 'lucide-react';
import { askFreeDoubtChat } from '../services/api';
import SafeMarkdown from './SafeMarkdown';

const SUGGESTIONS = {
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
    'என் கல்வித் தகுதிக்கு ஏற்ற அரசுத் தேர்வுகளைக் கண்டறியவும்.',
    '12-ஆம் வகுப்புக்குப் பிறகு எழுதக்கூடிய அரசுத் தேர்வுகள்.',
    'பட்டப்படிப்புக்குப் பிறகு எழுதக்கூடிய அரசுத் தேர்வுகள்.',
    'தேர்வுத் தகுதி வரம்பை (Eligibility) சரிபார்க்கவும்.',
    'தேர்வு முறை (Exam Pattern) மற்றும் பாடத்திட்டத்தை விளக்கவும்.',
    'அரசுத் தேர்வுக்கு எப்படி விண்ணப்பிப்பது?',
    'தற்போதைய அரசுத் தேர்வு அறிவிப்புகள்.',
    'எனக்கான தினசரி படிப்புத் திட்டத்தை உருவாக்கவும்.',
  ],
};

const SUBJECT_BADGES = {
  en: ['Exam Finder', 'Eligibility & Pattern', 'Official Portals', 'Maths & Science', 'Reasoning & GK', 'Study Plans'],
  ta: ['தேர்வு வழிகாட்டி', 'தகுதி & முறை', 'அதிகாரப்பூர்வ தளங்கள்', 'கணிதம் & அறிவியல்', 'காரணவியல் & பொது அறிவு', 'படிப்புத் திட்டம்'],
};

export default function FreeDoubtChatSection() {
  const [language, setLanguage] = useState('en');
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  const handleSend = async (customText) => {
    const trimmed = (customText ?? input).trim();
    if (!trimmed || isSending) return;

    const historyPayload = messages.slice(-8);
    const userMsg = { role: 'user', content: trimmed };

    setMessages((prev) => [...prev, userMsg]);
    if (!customText) setInput('');
    setError('');
    setIsSending(true);

    try {
      const data = await askFreeDoubtChat({
        question: trimmed,
        language,
        history: historyPayload,
      });
      setMessages((prev) => [...prev, { role: 'assistant', content: data.answer }]);
    } catch (err) {
      setError(err.message || 'Unable to get a response right now. Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  const handleClear = () => {
    setMessages([]);
    setError('');
  };

  return (
    <div className="flex min-h-[600px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4 dark:border-[#1d3557]">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0a192f] text-white dark:bg-blue-600">
            <MessageCircleQuestion className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#0a192f] sm:text-lg dark:text-white">
              Free AI Exam Doubt Chat
            </h2>
            <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Open-access • No login • Independent of personal documents &amp; test history
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* English / Tamil Language Selector */}
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-[#1d3557] dark:bg-[#0a192f]">
            <Globe className="ml-1.5 h-3.5 w-3.5 text-[#0a192f] dark:text-blue-300" />
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                language === 'en'
                  ? 'bg-[#0a192f] text-white dark:bg-blue-600'
                  : 'text-slate-600 hover:text-[#0a192f] dark:text-slate-300'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLanguage('ta')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                language === 'ta'
                  ? 'bg-[#0a192f] text-white dark:bg-blue-600'
                  : 'text-slate-600 hover:text-[#0a192f] dark:text-slate-300'
              }`}
            >
              தமிழ் (Tamil)
            </button>
          </div>

          <button
            type="button"
            onClick={handleClear}
            disabled={messages.length === 0 && !error}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0a192f] transition hover:bg-slate-50 disabled:opacity-50 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-200 dark:hover:bg-[#1d3557]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Chat
          </button>
        </div>
      </div>

      {/* Chat Area / Welcome Screen */}
      <div className="max-h-[460px] flex-1 space-y-4 overflow-y-auto p-6">
        {messages.length === 0 ? (
          <div className="mx-auto max-w-2xl space-y-5 py-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0a192f] text-white dark:bg-blue-600">
              <Bot className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-[#0a192f] dark:text-white">
                {language === 'ta'
                  ? 'இலவச தேர்வு சந்தேக & அரசுத் தேர்வு வழிகாட்டி'
                  : 'Free AI Exam Doubt Chat & Government Exam Career Guide'}
              </h3>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
                {language === 'ta'
                  ? 'உங்கள் தகுதிக்கு ஏற்ற அரசுத் தேர்வுகள், தகுதி வரம்பு, விண்ணப்ப முறை, அதிகாரப்பூர்வ தளங்கள் மற்றும் கணிதம்/அறிவியல் சந்தேகங்களை கேளுங்கள்.'
                  : 'Find government exams for your qualification, check eligibility & patterns, apply via official portals, or ask Maths, Science, Reasoning & GK doubts.'}
              </p>
            </div>

            <div className="flex flex-wrap justify-center gap-1.5">
              {SUBJECT_BADGES[language].map((tag) => (
                <span
                  key={tag}
                  className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-[#0a192f] dark:bg-[#0a192f] dark:text-blue-200"
                >
                  {tag}
                </span>
              ))}
            </div>

            <div className="grid gap-2.5 pt-2 text-left sm:grid-cols-2">
              {SUGGESTIONS[language].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => handleSend(prompt)}
                  className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs font-medium text-[#0a192f] transition hover:border-[#0a192f] hover:bg-blue-50/50 dark:border-[#1d3557] dark:bg-[#0a192f]/70 dark:text-slate-200 dark:hover:border-blue-400"
                >
                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-300" />
                  <span>{prompt}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg, idx) => (
            <div
              key={idx}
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
            {language === 'ta' ? 'பதில் தயாராகிறது...' : 'Generating explanation...'}
          </div>
        )}

        <div ref={endRef} />
      </div>

      {error && (
        <div className="mx-6 mb-2 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Input */}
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
          placeholder={
            language === 'ta'
              ? 'கணிதம், அறிவியல், Reasoning அல்லது தேர்வு சந்தேகத்தை தமிழில் கேளுங்கள்...'
              : 'Ask a Maths, Science, Reasoning, GK, or exam pattern doubt...'
          }
          className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-800 focus:border-[#0a192f] focus:outline-none dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-blue-400"
        />
        <button
          type="submit"
          disabled={!input.trim() || isSending}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0a192f] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#112240] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
        >
          <Send className="h-4 w-4" />
          <span>{language === 'ta' ? 'அனுப்பு' : 'Ask'}</span>
        </button>
      </form>
    </div>
  );
}
