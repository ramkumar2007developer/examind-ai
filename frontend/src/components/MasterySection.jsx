import { useState, useEffect } from 'react';
import {
  BrainCircuit,
  Gauge,
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  Loader2,
  AlertCircle,
  Play,
  Info,
} from 'lucide-react';
import { getKnowledgeMastery } from '../services/api';

function MasteryBadge({ level }) {
  const styles = {
    Strong:
      'bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:ring-emerald-800',
    Average:
      'bg-blue-50 text-blue-800 ring-blue-200 dark:bg-blue-950/60 dark:text-blue-200 dark:ring-blue-800',
    'Needs Improvement':
      'bg-red-50 text-red-700 ring-red-200 dark:bg-red-950/60 dark:text-red-200 dark:ring-red-800',
    'Insufficient Data':
      'bg-slate-100 text-slate-600 ring-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
  };

  return (
    <span
      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${
        styles[level] || styles['Insufficient Data']
      }`}
    >
      {level}
    </span>
  );
}

export default function MasterySection({
  onQuickPractice,
  refreshToken = 0,
}) {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    async function load() {
      setIsLoading(true);
      setError('');
      try {
        const res = await getKnowledgeMastery();
        if (mounted) setData(res);
      } catch (err) {
        if (mounted) setError(err.message || 'Failed to load Knowledge Mastery Map.');
      } finally {
        if (mounted) setIsLoading(false);
      }
    }
    load();
    return () => {
      mounted = false;
    };
  }, [refreshToken]);

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500 dark:border-[#1d3557] dark:bg-[#112240]">
        <Loader2 className="h-5 w-5 animate-spin text-[#0a192f] dark:text-blue-300" />
        Loading Knowledge Mastery &amp; Exam Readiness Estimate...
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
        <span>{error}</span>
      </div>
    );
  }

  const readiness = data?.readiness;
  const summary = data?.summary || { strong: 0, average: 0, needs_improvement: 0, insufficient_data: 0 };
  const topics = data?.topics || [];

  return (
    <div className="space-y-6">
      {/* Exam Readiness Estimate Card */}
      {readiness && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0a192f] text-white dark:bg-blue-600">
                <Gauge className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-[#0a192f] dark:text-white">
                  Educational Exam Readiness Estimate
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {readiness.band}
                </p>
              </div>
            </div>

            <div className="text-right">
              <p className="text-3xl font-extrabold text-[#0a192f] dark:text-white">
                {readiness.score}%
              </p>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Practice Readiness Index
              </p>
            </div>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {readiness.components.map((comp) => (
              <div
                key={comp.name}
                className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#1d3557] dark:bg-[#0a192f]/60"
              >
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {comp.name} ({comp.weight_pct}%)
                </p>
                <p className="mt-1 text-lg font-bold text-[#0a192f] dark:text-white">
                  {comp.value_pct}%
                </p>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                  <div
                    className="h-full rounded-full bg-[#0a192f] dark:bg-blue-500"
                    style={{ width: `${Math.min(100, comp.value_pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 space-y-1.5 rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs text-[#0a192f] dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-blue-200">
            <p className="flex items-start gap-1.5">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                <strong>Calculation:</strong> {readiness.formula_explanation}
              </span>
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              <strong>Note:</strong> {readiness.disclaimer}
            </p>
          </div>
        </div>
      )}

      {/* Mastery Summary Counts */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <span>Strong (&ge;80%)</span>
            <CheckCircle2 className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#0a192f] dark:text-white">{summary.strong}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
          <div className="flex items-center justify-between text-xs font-semibold text-blue-700 dark:text-blue-300">
            <span>Average (55–79%)</span>
            <BrainCircuit className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#0a192f] dark:text-white">{summary.average}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
          <div className="flex items-center justify-between text-xs font-semibold text-red-700 dark:text-red-300">
            <span>Needs Improvement</span>
            <AlertTriangle className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#0a192f] dark:text-white">
            {summary.needs_improvement}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-300">
            <span>Insufficient Data (&lt;{data?.min_attempts_for_mastery ?? 5} Qs)</span>
            <HelpCircle className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#0a192f] dark:text-white">
            {summary.insufficient_data}
          </p>
        </div>
      </div>

      {/* Topic-wise Knowledge Mastery Map */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#0a192f] dark:text-white">
              Topic-Wise Knowledge Mastery Map
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Mastery is only classified once at least {data?.min_attempts_for_mastery ?? 5} questions have been attempted on a topic.
            </p>
          </div>
        </div>

        {topics.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Upload a document and take MCQ tests to populate your Knowledge Mastery Map.
          </p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {topics.map((t) => (
              <div
                key={t.topic}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-[#1d3557] dark:bg-[#0a192f]/50"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-sm font-bold text-[#0a192f] dark:text-white">
                      {t.topic}
                    </h4>
                    <MasteryBadge level={t.mastery_level} />
                  </div>
                  {t.document_filename && (
                    <p className="mt-1 truncate text-[11px] text-slate-500 dark:text-slate-400">
                      Source: {t.document_filename}
                    </p>
                  )}

                  <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">Accuracy:</span>{' '}
                      <strong className="text-[#0a192f] dark:text-white">{t.accuracy}%</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">Attempts:</span>{' '}
                      <strong className="text-[#0a192f] dark:text-white">{t.attempts} Qs</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">Last Studied:</span>{' '}
                      <strong className="text-[#0a192f] dark:text-white">
                        {t.last_studied_at
                          ? new Date(t.last_studied_at).toLocaleDateString()
                          : 'Not yet'}
                      </strong>
                    </div>
                  </div>

                  <div className="mt-3">
                    <div className="mb-1 flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Mastery Progress</span>
                      <span>{t.progress_percent}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                      <div
                        className="h-full rounded-full bg-[#0a192f] transition-all dark:bg-blue-500"
                        style={{ width: `${Math.min(100, t.progress_percent)}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => onQuickPractice?.(t.document_id, t.topic)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0a192f] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#112240] dark:bg-blue-600"
                  >
                    <Play className="h-3 w-3" />
                    Quick Practice
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
