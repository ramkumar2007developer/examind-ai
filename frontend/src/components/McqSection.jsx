import { useState, useEffect } from 'react';
import {
  CheckCircle2,
  XCircle,
  Loader2,
  AlertCircle,
  Trophy,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  BookOpen,
} from 'lucide-react';
import { generateMcqs, submitMcqTest } from '../services/api';

const DIFFICULTIES = ['Easy', 'Medium', 'Hard'];
const QUESTION_COUNTS = [5, 10, 15];

export default function McqSection({ activeDocument, initialTopic = '', onTestCompleted }) {
  const topics = activeDocument?.topics || [];

  const [selectedTopic, setSelectedTopic] = useState('');
  const [difficulty, setDifficulty] = useState('Medium');
  const [count, setCount] = useState(5);

  const [testData, setTestData] = useState(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (topics.length > 0) {
      const hasInitial = initialTopic && topics.some((t) => t.title === initialTopic);
      setSelectedTopic(hasInitial ? initialTopic : topics[0].title);
    } else {
      setSelectedTopic('');
    }
    setTestData(null);
    setCurrentIdx(0);
    setAnswers({});
    setResult(null);
    setError('');
  }, [activeDocument?.document_id, initialTopic]);

  if (!activeDocument) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
        <h2 className="text-lg font-bold text-[#0a192f] dark:text-white">
          No Active Document
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          Please upload or select a document first to generate topic-based MCQs.
        </p>
      </div>
    );
  }

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (!selectedTopic) {
      setError('Please select a topic first.');
      return;
    }

    setIsGenerating(true);
    setError('');
    setResult(null);
    setAnswers({});
    setCurrentIdx(0);

    try {
      const data = await generateMcqs({
        documentId: activeDocument.document_id,
        topic: selectedTopic,
        difficulty,
        count,
      });
      setTestData(data);
    } catch (err) {
      setError(err.message || 'Failed to generate MCQs.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSelectOption = (questionId, optionIndex) => {
    if (result) return;
    setAnswers((prev) => ({
      ...prev,
      [questionId]: optionIndex,
    }));
  };

  const handleSubmit = async () => {
    if (!testData) return;
    setIsSubmitting(true);
    setError('');
    try {
      const res = await submitMcqTest({
        testId: testData.test_id,
        answers,
      });
      setResult(res);
      onTestCompleted?.(res);
    } catch (err) {
      setError(err.message || 'Failed to submit test.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setTestData(null);
    setCurrentIdx(0);
    setAnswers({});
    setResult(null);
    setError('');
  };

  const questions = testData?.questions || [];
  const totalQuestions = questions.length;
  const answeredCount = Object.keys(answers).length;
  const currentQuestion = questions[currentIdx];
  const progressPct =
    totalQuestions > 0 ? Math.round(((currentIdx + 1) / totalQuestions) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Configuration Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
        <h2 className="text-xl font-bold text-[#0a192f] dark:text-white">
          MCQ Practice Generator
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Generate Gemini-powered multiple-choice questions from{' '}
          <span className="font-semibold text-[#0a192f] dark:text-blue-300">
            {activeDocument.filename}
          </span>
          .
        </p>

        <form onSubmit={handleGenerate} className="mt-5 grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              Topic
            </label>
            <select
              value={selectedTopic}
              onChange={(e) => setSelectedTopic(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 focus:border-[#0a192f] focus:outline-none dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-100 dark:focus:border-blue-400"
            >
              {topics.length === 0 ? (
                <option value="">No topics extracted</option>
              ) : (
                topics.map((t, idx) => (
                  <option key={idx} value={t.title}>
                    {t.title}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              Difficulty
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {DIFFICULTIES.map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setDifficulty(level)}
                  className={`rounded-xl border py-2 text-xs font-semibold transition ${
                    difficulty === level
                      ? 'border-[#0a192f] bg-[#0a192f] text-white dark:border-blue-500 dark:bg-blue-600'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-300 dark:hover:bg-[#1d3557]'
                  }`}
                >
                  {level}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              Questions
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {QUESTION_COUNTS.map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => setCount(num)}
                  className={`rounded-xl border py-2 text-xs font-semibold transition ${
                    count === num
                      ? 'border-[#0a192f] bg-[#0a192f] text-white dark:border-blue-500 dark:bg-blue-600'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-300 dark:hover:bg-[#1d3557]'
                  }`}
                >
                  {num}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end pt-2 sm:col-span-3">
            <button
              type="submit"
              disabled={isGenerating || topics.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0a192f] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#112240] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating MCQs...
                </>
              ) : (
                'Generate Test'
              )}
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Active Test Runner (Before Submission) */}
      {testData && !result && currentQuestion && (
        <div className="space-y-4">
          {/* Progress Bar + Question Navigation Pills */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <span>
                Question {currentIdx + 1} of {totalQuestions}
              </span>
              <span>
                Answered {answeredCount} / {totalQuestions}
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#0a192f]">
              <div
                className="h-full rounded-full bg-[#0a192f] transition-all duration-300 dark:bg-blue-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="mt-4 flex flex-wrap gap-1.5">
              {questions.map((q, idx) => {
                const isCurrent = idx === currentIdx;
                const isAnswered = answers[q.id] !== undefined;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIdx(idx)}
                    className={`flex h-8 w-8 items-center justify-center rounded-lg border text-xs font-bold transition ${
                      isCurrent
                        ? 'border-[#0a192f] bg-[#0a192f] text-white ring-2 ring-blue-400/50 dark:border-blue-400 dark:bg-blue-600'
                        : isAnswered
                        ? 'border-blue-300 bg-blue-50 text-[#0a192f] dark:border-blue-500/60 dark:bg-[#1d3557] dark:text-blue-200'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-300 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-300'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Current Question Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
            <div className="mb-3 flex flex-wrap items-center gap-2 text-[11px] font-semibold">
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[#0a192f] dark:bg-[#0a192f] dark:text-blue-200">
                {currentQuestion.topic || testData.topic}
              </span>
              <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-blue-700 dark:bg-[#1d3557] dark:text-blue-200">
                {currentQuestion.difficulty || testData.difficulty}
              </span>
            </div>

            <p className="text-base font-semibold text-[#0a192f] dark:text-white">
              {currentIdx + 1}. {currentQuestion.question}
            </p>

            <div className="mt-4 space-y-2.5">
              {currentQuestion.options.map((opt, oIdx) => {
                const isSelected = answers[currentQuestion.id] === oIdx;
                return (
                  <button
                    key={oIdx}
                    type="button"
                    onClick={() => handleSelectOption(currentQuestion.id, oIdx)}
                    className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left text-sm transition ${
                      isSelected
                        ? 'border-[#0a192f] bg-blue-50 text-[#0a192f] ring-1 ring-[#0a192f] dark:border-blue-400 dark:bg-[#1d3557] dark:text-white dark:ring-blue-400'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 dark:border-[#1d3557] dark:bg-[#0a192f]/60 dark:text-slate-200 dark:hover:border-blue-400'
                    }`}
                  >
                    <span>
                      <span className="mr-2 font-semibold">
                        {String.fromCharCode(65 + oIdx)}.
                      </span>
                      {opt}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Previous / Next / Submit Controls */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-[#1d3557]">
              <button
                type="button"
                disabled={currentIdx === 0}
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#0a192f] transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-100"
              >
                <ChevronLeft className="h-4 w-4" />
                Previous
              </button>

              <div className="flex items-center gap-2">
                {currentIdx < totalQuestions - 1 && (
                  <button
                    type="button"
                    onClick={() => setCurrentIdx((i) => Math.min(totalQuestions - 1, i + 1))}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#0a192f] transition hover:bg-slate-50 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-100"
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </button>
                )}

                <button
                  type="button"
                  disabled={isSubmitting || answeredCount === 0}
                  onClick={handleSubmit}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#0a192f] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#112240] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    `Submit Test (${answeredCount}/${totalQuestions})`
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Results Screen & Answer Review */}
      {result && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-blue-200 bg-[#0a192f] p-6 text-white shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-500/20 text-blue-300">
                <Trophy className="h-6 w-6" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-200">
                  {result.topic || testData.topic} • {result.difficulty || testData.difficulty}
                </p>
                <h3 className="text-2xl font-bold">
                  Score: {result.score} / {result.total} ({result.percentage}%)
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-semibold text-[#0a192f] hover:bg-blue-50"
            >
              <RotateCcw className="h-4 w-4" />
              New Test
            </button>
          </div>

          <h3 className="text-base font-bold text-[#0a192f] dark:text-white">
            Answer Review
          </h3>

          {questions.map((q, qIdx) => {
            const evalItem = result.details?.find((d) => d.question_id === q.id);
            const selectedOpt = evalItem?.selected_index;

            return (
              <div
                key={q.id}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[#0a192f] dark:text-white">
                    {qIdx + 1}. {q.question}
                  </p>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      evalItem?.is_correct
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                    }`}
                  >
                    {evalItem?.is_correct ? 'Correct' : 'Incorrect'}
                  </span>
                </div>

                <div className="mt-4 space-y-2">
                  {q.options.map((opt, oIdx) => {
                    const isSelected = selectedOpt === oIdx;
                    const isCorrect = evalItem && evalItem.correct_index === oIdx;
                    const isWrongSelected =
                      evalItem && isSelected && evalItem.correct_index !== oIdx;

                    let optionStyle =
                      'border-slate-200 bg-white text-slate-700 dark:border-[#1d3557] dark:bg-[#0a192f]/60 dark:text-slate-200';
                    if (isCorrect) {
                      optionStyle =
                        'border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-200';
                    } else if (isWrongSelected) {
                      optionStyle =
                        'border-red-400 bg-red-50 text-red-900 dark:border-red-500 dark:bg-red-950/60 dark:text-red-200';
                    }

                    return (
                      <div
                        key={oIdx}
                        className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-sm ${optionStyle}`}
                      >
                        <span>
                          <span className="mr-2 font-semibold">
                            {String.fromCharCode(65 + oIdx)}.
                          </span>
                          {opt}
                        </span>
                        {isCorrect && (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        )}
                        {isWrongSelected && (
                          <XCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                        )}
                      </div>
                    );
                  })}
                </div>

                {evalItem && (
                  <div className="mt-4 space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-700 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-300">
                    <p>
                      <span className="font-semibold text-[#0a192f] dark:text-blue-300">
                        Explanation:{' '}
                      </span>
                      {evalItem.explanation}
                    </p>
                    {evalItem.source_reference && (
                      <p className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 dark:text-blue-300">
                        <BookOpen className="h-3 w-3" />
                        Source: {evalItem.source_reference}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
