import { useState, useEffect, useRef, useMemo } from 'react';
import {
  GraduationCap,
  Square,
  SkipForward,
  Send,
  Loader2,
  Bot,
  User,
  AlertCircle,
  BookOpen,
  RotateCcw,
  Play,
  Pause,
  Volume2,
  ChevronDown,
  ChevronUp,
  ListOrdered,
} from 'lucide-react';
import { teachTopic } from '../services/api';
import { parseInlineTokens, parseLesson } from '../utils/lessonParser';
import {
  TEACHER_PROFILES,
  detectTamilVoiceMode,
  getAvailableVoices,
  resolveTeacherVoice,
  voiceTutor,
  isSpeechSupported,
} from '../services/voiceService';
import { InlineFormattedText } from './SafeMarkdown';

const SPEED_OPTIONS = [1, 1.5, 2];

function renderDoubtKeyPointsInline(text, isSpokenActive = false) {
  const tokens = parseInlineTokens(text || '');
  return tokens.map((tok, idx) => {
    if (tok.type === 'bold') {
      return (
        <mark
          key={idx}
          className={`rounded border-b-2 border-[#39FF14] bg-[#FDE047] px-1 py-0.5 font-semibold text-slate-950 ${
            isSpokenActive ? 'ring-1 ring-[#39FF14]' : ''
          }`}
        >
          {tok.value}
        </mark>
      );
    }
    if (tok.type === 'code') {
      return (
        <code
          key={idx}
          className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-xs text-[#0a192f] dark:bg-[#1d3557] dark:text-blue-200"
        >
          {tok.value}
        </code>
      );
    }
    return <span key={idx}>{tok.value}</span>;
  });
}

function DoubtAnswerContent({
  answer,
  isPlaying,
  activeSentenceIdx,
  registerSentenceRef,
  onSelectSentence,
}) {
  const { sections } = useMemo(() => parseLesson(answer), [answer]);

  return (
    <div className="space-y-3 text-sm leading-relaxed text-slate-800 dark:text-slate-100">
      {sections.map((sec, sIdx) => (
        <div key={`${sec.id}-${sIdx}`} className="space-y-1.5">
          {sec.title !== 'Overview' && (
            <h5 className="font-bold text-[#0a192f] dark:text-blue-200">
              <mark className="rounded border-b-2 border-[#39FF14] bg-[#FDE047] px-1.5 py-0.5 text-slate-950">
                {sec.title}
              </mark>
            </h5>
          )}
          {sec.blocks.map((blk, bIdx) => (
            <div
              key={bIdx}
              className={blk.kind === 'bullet' || blk.kind === 'ordered' ? 'pl-3' : ''}
            >
              {blk.kind === 'bullet' && (
                <span className="mr-2 font-bold text-[#0a192f] dark:text-blue-300">•</span>
              )}
              {blk.sentences.map((sent) => {
                const isCurrent = isPlaying && sent.index === activeSentenceIdx;
                const isNext =
                  isPlaying &&
                  activeSentenceIdx >= 0 &&
                  sent.index === activeSentenceIdx + 1;

                return (
                  <span
                    key={sent.index}
                    ref={(el) => registerSentenceRef?.(sent.index, el)}
                    onClick={() => onSelectSentence?.(sent.index)}
                    title="Click to play from this sentence"
                    className={`mr-1 inline cursor-pointer rounded px-1 py-0.5 transition-colors ${
                      isCurrent
                        ? 'bg-[#FDE047] font-medium text-slate-950 ring-2 ring-[#39FF14]'
                        : isNext
                        ? 'border-b-2 border-[#39FF14] bg-[#39FF14]/20 text-slate-900 dark:text-white'
                        : 'hover:bg-blue-100/60 dark:hover:bg-[#1d3557]'
                    }`}
                  >
                    {renderDoubtKeyPointsInline(sent.rawText, isCurrent)}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export default function TopicTeaching({ activeDocument, topic, onSkipToMcq }) {
  // Lesson state (reused without regenerating when starting/restarting playback)
  const [lessonText, setLessonText] = useState('');
  const [lessonSources, setLessonSources] = useState([]);
  const [doubts, setDoubts] = useState([]);
  const [followUp, setFollowUp] = useState('');
  const [isLoadingLesson, setIsLoadingLesson] = useState(false);
  const [isLoadingDoubt, setIsLoadingDoubt] = useState(false);
  const [isTeachingStopped, setIsTeachingStopped] = useState(false);
  const [error, setError] = useState('');
  const [showLessonSources, setShowLessonSources] = useState(false);
  const [expandedDoubtSourceIdx, setExpandedDoubtSourceIdx] = useState(null);
  const [mobileOutlineOpen, setMobileOutlineOpen] = useState(false);

  // Voice & Playback state
  const [voices, setVoices] = useState([]);
  const [teacherId, setTeacherId] = useState('RIO');
  const [speed, setSpeed] = useState(1);
  const [playbackState, setPlaybackState] = useState('idle'); // 'idle' | 'playing' | 'paused' | 'completed'
  const [activeSentenceIndex, setActiveSentenceIndex] = useState(-1);
  const [pausedSentenceIndex, setPausedSentenceIndex] = useState(0);
  const [pausedForDoubt, setPausedForDoubt] = useState(false);
  const [playingDoubtIdx, setPlayingDoubtIdx] = useState(null);
  const [activeDoubtSentenceIdx, setActiveDoubtSentenceIdx] = useState(-1);

  const abortRef = useRef(null);
  const sentenceRefs = useRef({});
  const doubtSentenceRefs = useRef({});
  const outlineRefs = useRef({});
  const activeSentenceRef = useRef(-1);

  const { sections, allSentences } = useMemo(() => parseLesson(lessonText), [lessonText]);

  const activeSectionId = useMemo(() => {
    if (activeSentenceIndex >= 0 && allSentences[activeSentenceIndex]) {
      return allSentences[activeSentenceIndex].sectionId;
    }
    return sections[0]?.id || '';
  }, [activeSentenceIndex, allSentences, sections]);

  const lessonLanguage = useMemo(
    () => detectTamilVoiceMode({ activeDocument, topic, text: lessonText }),
    [activeDocument, topic, lessonText]
  );

  const resolvedVoice = useMemo(
    () => resolveTeacherVoice(teacherId, voices, lessonLanguage),
    [teacherId, voices, lessonLanguage]
  );

  // Load browser TTS voices
  useEffect(() => {
    if (!isSpeechSupported()) return undefined;
    const syncVoices = () => setVoices(getAvailableVoices());
    syncVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', syncVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', syncVoices);
    };
  }, []);

  // Auto-scroll to active sentence & active outline item
  useEffect(() => {
    if (activeSentenceIndex >= 0) {
      sentenceRefs.current[activeSentenceIndex]?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    }
  }, [activeSentenceIndex]);

  useEffect(() => {
    if (activeSectionId) {
      outlineRefs.current[activeSectionId]?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    }
  }, [activeSectionId]);

  useEffect(() => {
    if (playingDoubtIdx !== null && activeDoubtSentenceIdx >= 0) {
      doubtSentenceRefs.current[`${playingDoubtIdx}-${activeDoubtSentenceIdx}`]?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    }
  }, [playingDoubtIdx, activeDoubtSentenceIdx]);

  const stopSpeechOnly = () => {
    voiceTutor.cancel();
    setPlaybackState('idle');
    setActiveSentenceIndex(-1);
    activeSentenceRef.current = -1;
    setPlayingDoubtIdx(null);
    setActiveDoubtSentenceIdx(-1);
  };

  const startVoiceFromIndex = (
    startIdx,
    overrideVoice = null,
    overrideSpeed = null,
    overrideTeacherId = null
  ) => {
    if (!allSentences.length) return;
    const clampedIdx = Math.max(0, Math.min(startIdx, allSentences.length - 1));
    const voiceToUse = overrideVoice !== null ? overrideVoice : resolvedVoice.voice;
    const rateToUse = overrideSpeed !== null ? overrideSpeed : speed;
    const teacherToUse = overrideTeacherId !== null ? overrideTeacherId : teacherId;

    setPlayingDoubtIdx(null);
    setActiveDoubtSentenceIdx(-1);
    setPausedForDoubt(false);
    setIsTeachingStopped(false);
    setPlaybackState('playing');
    setPausedSentenceIndex(clampedIdx);

    voiceTutor.speakQueue({
      sentences: allSentences,
      startIndex: clampedIdx,
      voice: voiceToUse,
      teacherId: teacherToUse,
      language: lessonLanguage,
      rate: rateToUse,
      onSentenceStart: (idx) => {
        activeSentenceRef.current = idx;
        setActiveSentenceIndex(idx);
        setPausedSentenceIndex(idx);
      },
      onComplete: () => {
        activeSentenceRef.current = -1;
        setActiveSentenceIndex(-1);
        setPausedSentenceIndex(0);
        setPlaybackState('completed');
      },
      onError: (msg) => {
        setError(msg);
        setPlaybackState('idle');
      },
    });
  };

  const fetchLesson = async () => {
    if (!activeDocument || !topic) return;

    abortRef.current?.abort();
    stopSpeechOnly();
    const controller = new AbortController();
    abortRef.current = controller;

    setLessonText('');
    setLessonSources([]);
    setDoubts([]);
    setFollowUp('');
    setError('');
    setIsTeachingStopped(false);
    setPausedSentenceIndex(0);
    setPausedForDoubt(false);
    setIsLoadingLesson(true);

    try {
      const res = await teachTopic({
        documentId: activeDocument.document_id,
        topic,
        signal: controller.signal,
      });
      setLessonText(res.content);
      setLessonSources(res.sources || []);
    } catch (err) {
      if (err.name === 'AbortError') {
        setIsTeachingStopped(true);
      } else {
        setError(err.message || 'Failed to start AI teaching.');
      }
    } finally {
      setIsLoadingLesson(false);
    }
  };

  useEffect(() => {
    if (activeDocument?.document_id && topic) {
      fetchLesson();
    }
    return () => {
      abortRef.current?.abort();
      voiceTutor.cancel();
    };
  }, [activeDocument?.document_id, topic]);

  const handlePlay = () => {
    if (!allSentences.length) return;
    if (playbackState === 'paused') {
      handleResume();
      return;
    }
    startVoiceFromIndex(0);
  };

  const handlePause = () => {
    if (playbackState !== 'playing') return;
    const savedIdx = Math.max(0, activeSentenceRef.current);
    setPausedSentenceIndex(savedIdx);
    voiceTutor.cancel(); // Deterministic sentence pause so voice/speed/doubt resume never drifts
    setPlaybackState('paused');
  };

  const handleResume = () => {
    if (playbackState !== 'paused' && !pausedForDoubt) return;
    startVoiceFromIndex(pausedSentenceIndex);
  };

  const handleRestart = () => {
    if (lessonText && allSentences.length > 0) {
      startVoiceFromIndex(0);
    } else {
      fetchLesson();
    }
  };

  const handleStopTeaching = () => {
    abortRef.current?.abort();
    setIsLoadingLesson(false);
    setIsLoadingDoubt(false);
    stopSpeechOnly();
    setPausedSentenceIndex(0);
    setPausedForDoubt(false);
    setIsTeachingStopped(true);
  };

  const handleSkip = () => {
    abortRef.current?.abort();
    stopSpeechOnly();
    onSkipToMcq?.(topic);
  };

  const handleSelectTeacher = (nextId) => {
    setTeacherId(nextId);
    const nextResolved = resolveTeacherVoice(nextId, voices, lessonLanguage);
    if (playbackState === 'playing') {
      const resumeIdx = Math.max(0, activeSentenceRef.current);
      startVoiceFromIndex(resumeIdx, nextResolved.voice, speed, nextId);
    }
  };

  const handleSelectSpeed = (nextSpeed) => {
    setSpeed(nextSpeed);
    if (playbackState === 'playing') {
      const resumeIdx = Math.max(0, activeSentenceRef.current);
      startVoiceFromIndex(resumeIdx, resolvedVoice.voice, nextSpeed);
    }
  };

  const handleJumpToSection = (sec) => {
    const startIdx = sec.startSentenceIndex ?? 0;
    setMobileOutlineOpen(false);
    startVoiceFromIndex(startIdx);
  };

  const handlePlayDoubtAnswer = (idx, answerText, startSentenceIdx = 0) => {
    if (playingDoubtIdx === idx && startSentenceIdx === 0) {
      voiceTutor.cancel();
      setPlayingDoubtIdx(null);
      setActiveDoubtSentenceIdx(-1);
      return;
    }
    if (playbackState === 'playing') {
      const savedIdx = Math.max(0, activeSentenceRef.current);
      setPausedSentenceIndex(savedIdx);
      setPausedForDoubt(true);
      setPlaybackState('paused');
    }
    const { allSentences: doubtSentences } = parseLesson(answerText);
    if (!doubtSentences.length) return;

    const doubtLang = detectTamilVoiceMode({ activeDocument, topic, text: answerText });
    const doubtResolved = resolveTeacherVoice(teacherId, voices, doubtLang);

    const clampedStart = Math.max(0, Math.min(startSentenceIdx, doubtSentences.length - 1));
    setPlayingDoubtIdx(idx);
    setActiveDoubtSentenceIdx(clampedStart);
    voiceTutor.speakQueue({
      sentences: doubtSentences,
      startIndex: clampedStart,
      voice: doubtResolved.voice,
      teacherId,
      language: doubtLang,
      rate: speed,
      onSentenceStart: (sIdx) => setActiveDoubtSentenceIdx(sIdx),
      onComplete: () => {
        setPlayingDoubtIdx(null);
        setActiveDoubtSentenceIdx(-1);
      },
      onError: () => {
        setPlayingDoubtIdx(null);
        setActiveDoubtSentenceIdx(-1);
      },
    });
  };

  const handleFollowUp = async (e) => {
    e.preventDefault();
    const trimmed = followUp.trim();
    if (!trimmed || isLoadingDoubt || !activeDocument || !topic) return;

    // Pause active lesson at exact current sentence when student asks a doubt
    if (playbackState === 'playing') {
      const savedIdx = Math.max(0, activeSentenceRef.current);
      setPausedSentenceIndex(savedIdx);
      setPausedForDoubt(true);
      voiceTutor.cancel();
      setPlaybackState('paused');
    }

    const controller = new AbortController();
    abortRef.current = controller;

    const historyPayload = [
      ...(lessonText ? [{ role: 'assistant', content: lessonText.slice(0, 1200) }] : []),
      ...doubts.flatMap((d) => [
        { role: 'user', content: d.question },
        { role: 'assistant', content: d.answer },
      ]),
    ];

    const pendingDoubtIdx = doubts.length;
    setDoubts((prev) => [
      ...prev,
      { question: trimmed, answer: '', sources: [], loading: true },
    ]);
    setFollowUp('');
    setError('');
    setIsLoadingDoubt(true);

    try {
      const res = await teachTopic({
        documentId: activeDocument.document_id,
        topic,
        followUp: trimmed,
        history: historyPayload,
        signal: controller.signal,
      });
      setDoubts((prev) =>
        prev.map((d, idx) =>
          idx === pendingDoubtIdx
            ? { question: trimmed, answer: res.content, sources: res.sources || [], loading: false }
            : d
        )
      );
    } catch (err) {
      if (err.name === 'AbortError') {
        setDoubts((prev) => prev.filter((_, idx) => idx !== pendingDoubtIdx));
        setIsTeachingStopped(true);
      } else {
        setDoubts((prev) => prev.filter((_, idx) => idx !== pendingDoubtIdx));
        setError(err.message || 'Failed to answer follow-up.');
      }
    } finally {
      setIsLoadingDoubt(false);
    }
  };

  if (!activeDocument || !topic) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
        <h2 className="text-lg font-bold text-[#0a192f] dark:text-white">
          Select a Topic to Learn
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          Choose any extracted topic from Documents & Topics and click Start Learning, or skip directly to MCQs.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
      {/* Top Header */}
      <div className="flex flex-col gap-3 border-b border-slate-200 px-6 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#1d3557]">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0a192f] text-white dark:bg-blue-600">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-[#0a192f] sm:text-lg dark:text-white">
              AI Topic Tutor — {topic}
            </h2>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              Voice AI lesson from <span className="font-semibold">{activeDocument.filename}</span>
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 sm:ml-auto">
          <button
            type="button"
            onClick={handleStopTeaching}
            disabled={!isLoadingLesson && playbackState !== 'playing' && playbackState !== 'paused'}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300"
          >
            <Square className="h-3.5 w-3.5" />
            Stop Teaching
          </button>

          <button
            type="button"
            onClick={handleRestart}
            disabled={isLoadingLesson}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0a192f] transition hover:bg-slate-50 disabled:opacity-50 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-100 dark:hover:bg-[#1d3557]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restart Lesson
          </button>

          <button
            type="button"
            onClick={handleSkip}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0a192f] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#112240] dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <SkipForward className="h-3.5 w-3.5" />
            Skip to MCQ
          </button>
        </div>
      </div>

      {/* Voice Teacher & Playback Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-6 py-3 dark:border-[#1d3557] dark:bg-[#0a192f]/70">
        {/* Playback Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {playbackState === 'playing' ? (
            <button
              type="button"
              onClick={handlePause}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0a192f] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#112240] dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <Pause className="h-3.5 w-3.5" />
              Pause
            </button>
          ) : playbackState === 'paused' ? (
            <button
              type="button"
              onClick={handleResume}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0a192f] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#112240] dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <Play className="h-3.5 w-3.5" />
              Resume
            </button>
          ) : (
            <button
              type="button"
              disabled={!allSentences.length || isLoadingLesson}
              onClick={handlePlay}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0a192f] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#112240] disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <Play className="h-3.5 w-3.5" />
              Play Lesson
            </button>
          )}

          {/* Voice Teacher Selector (RIO / SRI) */}
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5 dark:border-[#1d3557] dark:bg-[#112240]">
            {Object.values(TEACHER_PROFILES).map((prof) => {
              const active = teacherId === prof.id;
              return (
                <button
                  key={prof.id}
                  type="button"
                  onClick={() => handleSelectTeacher(prof.id)}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                    active
                      ? 'bg-[#0a192f] text-white dark:bg-blue-600'
                      : 'text-slate-600 hover:text-[#0a192f] dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <Volume2 className="h-3 w-3" />
                  {prof.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Speed Selector & Active Voice Status */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5 dark:border-[#1d3557] dark:bg-[#112240]">
            <span className="px-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Speed
            </span>
            {SPEED_OPTIONS.map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => handleSelectSpeed(rate)}
                className={`rounded-md px-2 py-1 text-xs font-semibold transition ${
                  speed === rate
                    ? 'bg-[#0a192f] text-white dark:bg-blue-600'
                    : 'text-slate-600 hover:text-[#0a192f] dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {rate}x
              </button>
            ))}
          </div>

          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Voice: <strong className="text-[#0a192f] dark:text-blue-200">{resolvedVoice.voiceLabel}</strong>
          </span>
        </div>
      </div>

      {resolvedVoice.notice && (
        <div className="border-b border-amber-200 bg-amber-50 px-6 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
          {resolvedVoice.notice}
        </div>
      )}

      {/* Two-Column Body */}
      <div className="grid min-h-[430px] lg:grid-cols-12">
        {/* LEFT SIDE – Lesson Outline (Collapsible on Mobile) */}
        <aside className="border-b border-slate-200 bg-slate-50/60 lg:col-span-4 lg:border-r lg:border-b-0 dark:border-[#1d3557] dark:bg-[#0a192f]/40">
          <div className="flex items-center justify-between px-5 py-3 lg:border-b lg:border-slate-200 dark:lg:border-[#1d3557]">
            <div className="flex items-center gap-2">
              <ListOrdered className="h-4 w-4 text-[#0a192f] dark:text-blue-300" />
              <span className="text-xs font-bold uppercase tracking-wide text-[#0a192f] dark:text-white">
                Lesson Outline
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileOutlineOpen((prev) => !prev)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0a192f] lg:hidden dark:text-blue-300"
            >
              {mobileOutlineOpen ? (
                <>
                  Hide <ChevronUp className="h-4 w-4" />
                </>
              ) : (
                <>
                  Show ({sections.length}) <ChevronDown className="h-4 w-4" />
                </>
              )}
            </button>
          </div>

          <div
            className={`max-h-[420px] space-y-1.5 overflow-y-auto p-4 ${
              mobileOutlineOpen ? 'block' : 'hidden lg:block'
            }`}
          >
            <p className="mb-2 truncate text-xs font-semibold text-slate-500 dark:text-slate-400">
              Topic: {topic}
            </p>
            {sections.length === 0 && !isLoadingLesson && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Outline will appear once the lesson loads.
              </p>
            )}
            {sections.map((sec, sIdx) => {
              const isCurrent = activeSectionId === sec.id;
              return (
                <button
                  key={`${sec.id}-${sIdx}`}
                  ref={(el) => {
                    outlineRefs.current[sec.id] = el;
                  }}
                  type="button"
                  onClick={() => handleJumpToSection(sec)}
                  className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                    isCurrent
                      ? 'border-[#0a192f] bg-[#0a192f] text-white shadow-sm dark:border-blue-500 dark:bg-blue-600'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-blue-400 dark:border-[#1d3557] dark:bg-[#112240] dark:text-slate-200 dark:hover:border-blue-400'
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[10px] font-bold ${
                      isCurrent
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-[#0a192f] dark:bg-[#0a192f] dark:text-blue-200'
                    }`}
                  >
                    {sIdx + 1}
                  </span>
                  <span className="truncate">{sec.title}</span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* RIGHT SIDE – Voice AI Teacher Explanation + Doubts */}
        <div className="flex max-h-[540px] flex-col overflow-y-auto p-6 lg:col-span-8">
          {isLoadingLesson && (
            <div className="flex items-center gap-2 py-8 text-sm text-slate-500 dark:text-slate-400">
              <Loader2 className="h-5 w-5 animate-spin text-[#0a192f] dark:text-blue-300" />
              <span>Preparing structured topic lesson from your document...</span>
            </div>
          )}

          {!isLoadingLesson && sections.length > 0 && (
            <div className="space-y-6">
              {sections.map((sec, sIdx) => (
                <div
                  key={`${sec.id}-${sIdx}`}
                  className={`rounded-xl border p-4 transition ${
                    activeSectionId === sec.id && playbackState === 'playing'
                      ? 'border-blue-300 bg-blue-50/30 dark:border-blue-500/60 dark:bg-[#0a192f]/60'
                      : 'border-slate-200 bg-slate-50/50 dark:border-[#1d3557] dark:bg-[#0a192f]/40'
                  }`}
                >
                  <h3 className="mb-3 text-base font-bold text-[#0a192f] dark:text-blue-200">
                    {sIdx + 1}. {sec.title}
                  </h3>

                  <div className="space-y-2.5 text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                    {sec.blocks.map((blk, bIdx) => (
                      <div
                        key={bIdx}
                        className={
                          blk.kind === 'bullet' || blk.kind === 'ordered' ? 'pl-3' : ''
                        }
                      >
                        {blk.kind === 'bullet' && (
                          <span className="mr-2 font-bold text-[#0a192f] dark:text-blue-300">
                            •
                          </span>
                        )}
                        {blk.sentences.map((sent) => {
                          const isCurrent = sent.index === activeSentenceIndex;
                          const isNext =
                            activeSentenceIndex >= 0 &&
                            sent.index === activeSentenceIndex + 1;

                          return (
                            <span
                              key={sent.index}
                              ref={(el) => {
                                sentenceRefs.current[sent.index] = el;
                              }}
                              onClick={() => startVoiceFromIndex(sent.index)}
                              title="Click to speak from this sentence"
                              className={`mr-1 inline cursor-pointer rounded px-1 py-0.5 transition-colors ${
                                isCurrent
                                  ? 'bg-[#FDE047] font-medium text-slate-950 shadow-xs'
                                  : isNext
                                  ? 'border-b-2 border-[#39FF14] bg-[#39FF14]/20 text-slate-900 dark:text-white'
                                  : 'hover:bg-blue-100/60 dark:hover:bg-[#1d3557]'
                              }`}
                            >
                              <InlineFormattedText text={sent.rawText} />
                            </span>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              {/* Document Source References */}
              {lessonSources.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowLessonSources((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline dark:text-blue-300"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    {showLessonSources
                      ? 'Hide Document Sources'
                      : `View ${lessonSources.length} Document Sources`}
                  </button>
                  {showLessonSources && (
                    <ul className="mt-2 space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-300">
                      {lessonSources.map((src, idx) => (
                        <li key={idx}>{src}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {isTeachingStopped && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
              Teaching stopped. The lesson remains visible—you can click <strong>Play Lesson</strong>,{' '}
              <strong>Restart Lesson</strong>, ask a doubt below, or click <strong>Skip to MCQ</strong>.
            </div>
          )}

          {pausedForDoubt && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-[#0a192f] dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-blue-200">
              <span>Lesson paused at your doubt. Resume whenever you are ready.</span>
              <button
                type="button"
                onClick={handleResume}
                className="inline-flex items-center gap-1 rounded-lg bg-[#0a192f] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#112240] dark:bg-blue-600"
              >
                <Play className="h-3 w-3" />
                Resume Lesson
              </button>
            </div>
          )}

          {/* Follow-up Doubt Responses */}
          {doubts.length > 0 && (
            <div className="mt-6 space-y-4 border-t border-slate-200 pt-5 dark:border-[#1d3557]">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Doubt Q&amp;A
              </h4>
              {doubts.map((d, idx) => (
                <div key={idx} className="space-y-2.5">
                  <div className="flex justify-end gap-2">
                    <div className="max-w-[85%] rounded-2xl bg-[#0a192f] px-4 py-2.5 text-sm text-white dark:bg-blue-600">
                      {d.question}
                    </div>
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-[#0a192f] dark:bg-[#1d3557] dark:text-blue-200">
                      <User className="h-4 w-4" />
                    </div>
                  </div>

                  {d.loading ? (
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Answering your doubt...</span>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0a192f] text-white dark:bg-blue-600">
                        <Bot className="h-4 w-4" />
                      </div>
                      <div className="max-w-[88%] space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-slate-800 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-100">
                        <DoubtAnswerContent
                          answer={d.answer}
                          isPlaying={playingDoubtIdx === idx}
                          activeSentenceIdx={activeDoubtSentenceIdx}
                          registerSentenceRef={(sIdx, el) => {
                            doubtSentenceRefs.current[`${idx}-${sIdx}`] = el;
                          }}
                          onSelectSentence={(sIdx) => handlePlayDoubtAnswer(idx, d.answer, sIdx)}
                        />
                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          <button
                            type="button"
                            onClick={() => handlePlayDoubtAnswer(idx, d.answer)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#0a192f] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#112240] dark:bg-blue-600"
                          >
                            {playingDoubtIdx === idx ? (
                              <>
                                <Square className="h-3 w-3" /> Stop Answer
                              </>
                            ) : (
                              <>
                                <Volume2 className="h-3 w-3" /> Play Answer
                              </>
                            )}
                          </button>

                          {pausedForDoubt && (
                            <button
                              type="button"
                              onClick={handleResume}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0a192f] hover:bg-slate-100 dark:border-[#1d3557] dark:bg-[#112240] dark:text-blue-200"
                            >
                              <Play className="h-3 w-3" /> Resume Lesson
                            </button>
                          )}

                          {d.sources && d.sources.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedDoubtSourceIdx(
                                  expandedDoubtSourceIdx === idx ? null : idx
                                )
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline dark:text-blue-300"
                            >
                              <BookOpen className="h-3 w-3" />
                              {expandedDoubtSourceIdx === idx
                                ? 'Hide Sources'
                                : `View ${d.sources.length} Sources`}
                            </button>
                          )}
                        </div>
                        {expandedDoubtSourceIdx === idx && d.sources?.length > 0 && (
                          <ul className="mt-1 space-y-1 rounded-lg border border-slate-200 bg-white p-2 text-[11px] text-slate-600 dark:border-[#1d3557] dark:bg-[#112240] dark:text-slate-300">
                            {d.sources.map((src, sIdx) => (
                              <li key={sIdx}>{src}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="mx-6 my-2 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Always-Available Bottom Doubt Chat */}
      <form
        onSubmit={handleFollowUp}
        className="flex items-center gap-2 border-t border-slate-200 p-4 dark:border-[#1d3557]"
      >
        <input
          type="text"
          value={followUp}
          onChange={(e) => setFollowUp(e.target.value)}
          placeholder="Answer the check question or ask a follow-up doubt..."
          className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-800 focus:border-[#0a192f] focus:outline-none dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-blue-400"
        />
        <button
          type="submit"
          disabled={!followUp.trim() || isLoadingDoubt}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0a192f] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#112240] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
        >
          <Send className="h-4 w-4" />
          <span>Ask</span>
        </button>
      </form>
    </div>
  );
}
