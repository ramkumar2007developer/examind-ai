import { useState, useEffect } from 'react';
import {
  BarChart3,
  CheckCircle2,
  XCircle,
  Target,
  Award,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { getPerformanceAnalytics } from '../services/api';

function StatusBadge({ status }) {
  const styles = {
    Strong:
      'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800',
    Average:
      'bg-blue-50 text-blue-700 ring-1 ring-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:ring-blue-800',
    Weak: 'bg-red-50 text-red-700 ring-1 ring-red-200 dark:bg-red-950/60 dark:text-red-300 dark:ring-red-800',
    'Insufficient Data':
      'bg-slate-100 text-slate-600 ring-1 ring-slate-200 dark:bg-[#0a192f] dark:text-slate-300 dark:ring-[#1d3557]',
  };
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
        styles[status] || styles['Insufficient Data']
      }`}
    >
      {status}
    </span>
  );
}

export default function PerformanceSection({ onStartMcq, refreshToken }) {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    async function load() {
      setIsLoading(true);
      setError('');
      try {
        const res = await getPerformanceAnalytics();
        if (mounted) setData(res);
      } catch (err) {
        if (mounted) setError(err.message || 'Failed to load performance analytics.');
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
      <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600 shadow-sm dark:border-[#1d3557] dark:bg-[#112240] dark:text-slate-300">
        <Loader2 className="h-5 w-5 animate-spin text-[#0a192f] dark:text-blue-300" />
        <span>Loading performance analytics from stored test results...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{error}</span>
      </div>
    );
  }

  if (!data || data.total_tests === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
        <BarChart3 className="mx-auto h-10 w-10 text-[#0a192f] dark:text-blue-300" />
        <h2 className="mt-3 text-lg font-bold text-[#0a192f] dark:text-white">
          No Completed Tests Yet
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Complete at least one MCQ test to view accuracy trends, topic-wise strengths, and analytics.
        </p>
        {onStartMcq && (
          <button
            type="button"
            onClick={onStartMcq}
            className="mt-5 rounded-xl bg-[#0a192f] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#112240] dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            Take an MCQ Test
          </button>
        )}
      </div>
    );
  }

  const pieData = [
    { name: 'Correct', value: data.correct_answers },
    { name: 'Incorrect', value: data.incorrect_answers },
  ];
  const PIE_COLORS = ['#10b981', '#ef4444'];

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase dark:text-slate-400">
            <span>Total Tests</span>
            <Award className="h-4 w-4 text-[#0a192f] dark:text-blue-300" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#0a192f] dark:text-white">
            {data.total_tests}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase dark:text-slate-400">
            <span>Questions</span>
            <Target className="h-4 w-4 text-[#0a192f] dark:text-blue-300" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#0a192f] dark:text-white">
            {data.total_questions_attempted}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase dark:text-slate-400">
            <span>Correct</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-700 dark:text-emerald-300">
            {data.correct_answers}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase dark:text-slate-400">
            <span>Incorrect</span>
            <XCircle className="h-4 w-4 text-red-600 dark:text-red-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-red-700 dark:text-red-300">
            {data.incorrect_answers}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase dark:text-slate-400">
            <span>Accuracy</span>
            <BarChart3 className="h-4 w-4 text-[#0a192f] dark:text-blue-300" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#0a192f] dark:text-white">
            {data.overall_accuracy}%
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-8 dark:border-[#1d3557] dark:bg-[#112240]">
          <h3 className="text-base font-bold text-[#0a192f] dark:text-white">
            Topic-Wise Accuracy (%)
          </h3>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.topic_performance}
                margin={{ top: 8, right: 12, left: 0, bottom: 20 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} />
                <XAxis
                  dataKey="topic"
                  tick={{ fontSize: 11 }}
                  interval={0}
                  angle={-12}
                  textAnchor="end"
                  height={50}
                />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="accuracy" name="Accuracy (%)" fill="#2563eb" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-4 dark:border-[#1d3557] dark:bg-[#112240]">
          <h3 className="text-base font-bold text-[#0a192f] dark:text-white">
            Answer Breakdown
          </h3>
          <div className="mt-4 h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={45}
                  outerRadius={72}
                  paddingAngle={4}
                >
                  {pieData.map((entry, idx) => (
                    <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex justify-center gap-4 text-xs font-semibold">
            <span className="text-emerald-600 dark:text-emerald-300">
              Correct: {data.correct_answers}
            </span>
            <span className="text-red-600 dark:text-red-300">
              Incorrect: {data.incorrect_answers}
            </span>
          </div>
        </div>
      </div>

      {/* Strong / Average / Weak Summary */}
      <div className="grid gap-4 md:grid-cols-3">
        {[
          {
            title: 'Strong Topics',
            items: data.strong_topics,
            empty: `No strong topics yet (>= 80% with ${data.min_questions_for_mastery}+ questions).`,
          },
          {
            title: 'Average Topics',
            items: data.average_topics,
            empty: 'No average topics recorded yet (55%–79%).',
          },
          {
            title: 'Weak Topics',
            items: data.weak_topics,
            empty: 'No weak topics recorded (< 55%).',
          },
        ].map((group) => (
          <div
            key={group.title}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]"
          >
            <h4 className="text-sm font-bold text-[#0a192f] dark:text-white">
              {group.title}
            </h4>
            {group.items.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{group.empty}</p>
            ) : (
              <ul className="mt-2.5 space-y-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                {group.items.map((t) => (
                  <li key={t} className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#0a192f] dark:bg-blue-400" />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>

      {/* Topic Performance Table */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#0a192f] dark:text-white">
            Topic-Wise Performance
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Mastery status requires at least {data.min_questions_for_mastery} questions attempted
          </span>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-[#1d3557] dark:text-slate-400">
                <th className="py-2.5 pr-4">Topic</th>
                <th className="py-2.5 pr-4">Tests</th>
                <th className="py-2.5 pr-4">Score</th>
                <th className="py-2.5 pr-4">Accuracy</th>
                <th className="py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1d3557]">
              {data.topic_performance.map((row) => (
                <tr key={row.topic} className="text-slate-700 dark:text-slate-200">
                  <td className="py-3 pr-4 font-semibold text-[#0a192f] dark:text-white">
                    {row.topic}
                  </td>
                  <td className="py-3 pr-4">{row.tests_count}</td>
                  <td className="py-3 pr-4">
                    {row.correct_answers} / {row.questions_attempted}
                  </td>
                  <td className="py-3 pr-4 font-semibold">{row.accuracy}%</td>
                  <td className="py-3">
                    <StatusBadge status={row.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Test History */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
        <h3 className="text-base font-bold text-[#0a192f] dark:text-white">
          Test History ({data.recent_tests.length})
        </h3>
        <div className="mt-4 divide-y divide-slate-100 dark:divide-[#1d3557]">
          {data.recent_tests.map((item) => (
            <div
              key={item.test_id}
              className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
            >
              <div>
                <p className="font-semibold text-[#0a192f] dark:text-white">{item.topic}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {item.document_filename ? `${item.document_filename} • ` : ''}
                  Difficulty: {item.difficulty}
                </p>
              </div>
              <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-[#0a192f] dark:bg-[#0a192f] dark:text-blue-200">
                {item.score} / {item.total} ({item.percentage}%)
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
