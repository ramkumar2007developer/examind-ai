import { useState, useEffect } from 'react';
import {
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Play,
  Plus,
  Loader2,
  History,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import {
  getRevisionPlan,
  createRevisionTask,
  completeRevisionTask,
} from '../services/api';

function PriorityBadge({ priority }) {
  const styles = {
    High: 'bg-red-50 text-red-700 ring-red-200 dark:bg-red-950/60 dark:text-red-200 dark:ring-red-800',
    Medium:
      'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:ring-amber-800',
    Low: 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:ring-emerald-800',
  };
  return (
    <span
      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${
        styles[priority] || styles.Medium
      }`}
    >
      {priority} Priority
    </span>
  );
}

export default function RevisionPlannerSection({
  onQuickRevisionTest,
  refreshToken = 0,
}) {
  const [plan, setPlan] = useState(null);
  const [activeTab, setActiveTab] = useState('daily'); // 'daily' | 'weekly' | 'all' | 'history'
  const [isLoading, setIsLoading] = useState(true);
  const [completingId, setCompletingId] = useState(null);
  const [error, setError] = useState('');

  // Manual task form
  const [newTopic, setNewTopic] = useState('');
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newPriority, setNewPriority] = useState('Medium');
  const [isAdding, setIsAdding] = useState(false);

  const loadPlan = async () => {
    setIsLoading(true);
    setError('');
    try {
      const data = await getRevisionPlan();
      setPlan(data);
    } catch (err) {
      setError(err.message || 'Failed to load Smart Revision Planner.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadPlan();
  }, [refreshToken]);

  const handleComplete = async (taskId) => {
    if (completingId) return;
    setCompletingId(taskId);
    setError('');
    try {
      await completeRevisionTask(taskId);
      await loadPlan();
    } catch (err) {
      setError(err.message || 'Could not mark task completed.');
    } finally {
      setCompletingId(null);
    }
  };

  const handleAddTask = async (e) => {
    e.preventDefault();
    if (!newTopic.trim() || isAdding) return;
    setIsAdding(true);
    setError('');
    try {
      await createRevisionTask({
        topic: newTopic.trim(),
        scheduledDate: newDate,
        priority: newPriority,
      });
      setNewTopic('');
      await loadPlan();
    } catch (err) {
      setError(err.message || 'Failed to add revision task.');
    } finally {
      setIsAdding(false);
    }
  };

  const renderTaskCard = (task) => (
    <div
      key={task.task_id}
      className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center dark:border-[#1d3557] dark:bg-[#112240]"
    >
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <PriorityBadge priority={task.priority} />
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-[#0a192f] dark:text-slate-300">
            <Clock className="h-3 w-3" />
            {task.scheduled_date}
          </span>
          {task.status === 'completed' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              <CheckCircle2 className="h-3 w-3" />
              Completed
            </span>
          )}
        </div>

        <h4 className="text-sm font-bold text-[#0a192f] dark:text-white">
          {task.topic}
        </h4>
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          {task.reason}
        </p>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {task.status === 'pending' && (
          <button
            type="button"
            disabled={completingId === task.task_id}
            onClick={() => handleComplete(task.task_id)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {completingId === task.task_id ? 'Saving...' : 'Mark Completed'}
          </button>
        )}

        <button
          type="button"
          onClick={() => onQuickRevisionTest?.(task.document_id, task.topic)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0a192f] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#112240] dark:bg-blue-600 dark:hover:bg-blue-500"
        >
          <Play className="h-3.5 w-3.5" />
          Quick Revision Test
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0a192f] text-white dark:bg-blue-600">
              <CalendarCheck2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#0a192f] dark:text-white">
                Smart Revision Planner
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Prioritized daily &amp; weekly revision schedule built from your real test scores and documents
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadPlan}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0a192f] transition hover:bg-slate-50 disabled:opacity-50 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Sync Plan
          </button>
        </div>

        {plan?.algorithm_summary && (
          <p className="mt-3 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:bg-[#0a192f]/60 dark:text-slate-300">
            <strong>How tasks are prioritized:</strong> {plan.algorithm_summary}
          </p>
        )}

        {/* Sub-Tabs */}
        <div className="mt-4 flex flex-wrap gap-2">
          {[
            { id: 'daily', label: `Daily Tasks (${plan?.daily_tasks?.length ?? 0})` },
            { id: 'weekly', label: 'Weekly Calendar (7 Days)' },
            {
              id: 'all',
              label: `Pending (${plan?.pending_tasks?.length ?? 0}) & Completed (${plan?.completed_tasks?.length ?? 0})`,
            },
            { id: 'history', label: `Revision History (${plan?.revision_history?.length ?? 0})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === tab.id
                  ? 'bg-[#0a192f] text-white dark:bg-blue-600'
                  : 'bg-slate-50 text-slate-600 ring-1 ring-slate-200 hover:text-[#0a192f] dark:bg-[#0a192f] dark:text-slate-300 dark:ring-[#1d3557]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Add Manual Revision Task */}
      <form
        onSubmit={handleAddTask}
        className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]"
      >
        <input
          type="text"
          value={newTopic}
          onChange={(e) => setNewTopic(e.target.value)}
          placeholder="Add a custom revision topic..."
          className="min-w-[200px] flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-800 focus:border-[#0a192f] focus:outline-none dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-100"
        />
        <input
          type="date"
          value={newDate}
          onChange={(e) => setNewDate(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-100"
        />
        <select
          value={newPriority}
          onChange={(e) => setNewPriority(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-100"
        >
          <option value="High">High Priority</option>
          <option value="Medium">Medium Priority</option>
          <option value="Low">Low Priority</option>
        </select>
        <button
          type="submit"
          disabled={!newTopic.trim() || isAdding}
          className="inline-flex items-center gap-1 rounded-xl bg-[#0a192f] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#112240] disabled:opacity-50 dark:bg-blue-600"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Task
        </button>
      </form>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500 dark:border-[#1d3557] dark:bg-[#112240]">
          <Loader2 className="h-5 w-5 animate-spin text-[#0a192f] dark:text-blue-300" />
          Generating smart revision schedule...
        </div>
      ) : activeTab === 'daily' ? (
        <div className="space-y-3">
          {(plan?.daily_tasks || []).length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 dark:border-[#1d3557] dark:bg-[#112240] dark:text-slate-300">
              No pending revision tasks scheduled for today. Upload a document or complete an MCQ test to generate personalized tasks!
            </div>
          ) : (
            plan.daily_tasks.map(renderTaskCard)
          )}
        </div>
      ) : activeTab === 'weekly' ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {(plan?.calendar_days || []).map((day) => (
            <div
              key={day.date}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-[#1d3557]">
                <h4 className="text-sm font-bold text-[#0a192f] dark:text-white">{day.label}</h4>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {day.pending_count} pending • {day.completed_count} done
                </span>
              </div>
              <div className="mt-3 space-y-2">
                {day.tasks.length === 0 ? (
                  <p className="text-xs text-slate-400">No tasks scheduled.</p>
                ) : (
                  day.tasks.map((t) => (
                    <div
                      key={t.task_id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 p-2.5 text-xs dark:bg-[#0a192f]/60"
                    >
                      <span
                        className={`truncate font-semibold ${
                          t.status === 'completed'
                            ? 'text-slate-400 line-through'
                            : 'text-[#0a192f] dark:text-white'
                        }`}
                      >
                        {t.topic}
                      </span>
                      <PriorityBadge priority={t.priority} />
                    </div>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      ) : activeTab === 'all' ? (
        <div className="space-y-6">
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-[#0a192f] dark:text-white">
              Pending Topics ({plan?.pending_tasks?.length ?? 0})
            </h3>
            {(plan?.pending_tasks || []).length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">All revision tasks completed.</p>
            ) : (
              plan.pending_tasks.map(renderTaskCard)
            )}
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-bold text-[#0a192f] dark:text-white">
              Completed Topics ({plan?.completed_tasks?.length ?? 0})
            </h3>
            {(plan?.completed_tasks || []).length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No completed revisions yet.</p>
            ) : (
              plan.completed_tasks.map(renderTaskCard)
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#0a192f] dark:text-white">
            <History className="h-4 w-4" />
            Revision History
          </h3>
          {(plan?.revision_history || []).length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No completed revisions recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#1d3557]">
              {plan.revision_history.map((h) => (
                <div key={h.history_id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-[#0a192f] dark:text-white">{h.topic}</p>
                    <p className="text-slate-500 dark:text-slate-400">{h.notes}</p>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {h.completed_at ? new Date(h.completed_at).toLocaleString() : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
