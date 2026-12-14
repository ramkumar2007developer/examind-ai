import { useState, useEffect, useMemo } from 'react';
import {
  Newspaper,
  CalendarDays,
  RefreshCw,
  Search,
  ExternalLink,
  FileText,
  Clock,
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  Loader2,
  History,
  AlertCircle,
} from 'lucide-react';
import {
  listExamUpdates,
  syncOfficialUpdates,
  getExamUpdateHistory,
} from '../services/api';

const ORG_FILTERS = ['All', 'TNPSC', 'UPSC', 'SSC', 'TRB'];
const TRB_CATEGORIES = [
  'All',
  'UG TRB',
  'PG TRB',
  'TNTET Paper I',
  'TNTET Paper II',
  'Assistant Professor',
  'Polytechnic Lecturer',
];
const CATEGORY_FILTERS = [
  'All',
  'Notification',
  'Exam Calendar',
  'Syllabus',
  'Admit Card',
  'Answer Key',
  'Result',
  'PYQ',
  'UG TRB',
  'PG TRB',
  'TNTET Paper I',
  'TNTET Paper II',
  'Assistant Professor',
  'Polytechnic Lecturer',
];
const STATUS_FILTERS = ['All', 'Confirmed', 'Tentative', 'Expired', 'Unverified', 'Superseded'];

function StatusBadge({ status }) {
  const styles = {
    Confirmed:
      'bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:ring-emerald-800',
    Tentative:
      'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:ring-amber-800',
    Expired:
      'bg-slate-100 text-slate-600 ring-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
    Unverified:
      'bg-red-50 text-red-700 ring-red-200 dark:bg-red-950/60 dark:text-red-200 dark:ring-red-800',
    Superseded:
      'bg-purple-50 text-purple-800 ring-purple-200 dark:bg-purple-950/60 dark:text-purple-200 dark:ring-purple-800',
  };

  const Icon =
    status === 'Confirmed'
      ? CheckCircle2
      : status === 'Tentative'
      ? AlertTriangle
      : status === 'Unverified'
      ? HelpCircle
      : Clock;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${
        styles[status] || styles.Unverified
      }`}
    >
      <Icon className="h-3 w-3" />
      {status}
    </span>
  );
}

function formatIsoTime(iso) {
  if (!iso) return 'Not checked yet';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export default function UpdatesSection() {
  const [activeTab, setActiveTab] = useState('notifications'); // 'notifications' | 'calendar'
  const [organization, setOrganization] = useState('All');
  const [category, setCategory] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');

  const [updates, setUpdates] = useState([]);
  const [sources, setSources] = useState([]);
  const [syncIntervalHours, setSyncIntervalHours] = useState(6);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [error, setError] = useState('');
  const [historyMap, setHistoryMap] = useState({});
  const [openHistoryId, setOpenHistoryId] = useState(null);

  const fetchUpdates = async (autoSyncIfEmpty = false) => {
    setIsLoading(true);
    setError('');
    try {
      const data = await listExamUpdates();
      const rows = data.updates || [];
      setUpdates(rows);
      setSources(data.sources || []);
      setSyncIntervalHours(data.sync_interval_hours || 6);

      if (autoSyncIfEmpty && rows.length === 0) {
        setIsSyncing(true);
        await syncOfficialUpdates();
        const refreshed = await listExamUpdates();
        setUpdates(refreshed.updates || []);
        setSources(refreshed.sources || []);
      }
    } catch (err) {
      setError(err.message || 'Failed to load official exam updates.');
    } finally {
      setIsLoading(false);
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    fetchUpdates(true);
  }, []);

  const handleManualSync = async (sourceId = null) => {
    if (isSyncing) return;
    setIsSyncing(true);
    setError('');
    try {
      await syncOfficialUpdates(sourceId);
      const data = await listExamUpdates();
      setUpdates(data.updates || []);
      setSources(data.sources || []);
    } catch (err) {
      setError(err.message || 'Failed to sync official exam sources.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleToggleHistory = async (updateId) => {
    if (openHistoryId === updateId) {
      setOpenHistoryId(null);
      return;
    }
    setOpenHistoryId(updateId);
    if (!historyMap[updateId]) {
      try {
        const hist = await getExamUpdateHistory(updateId);
        setHistoryMap((prev) => ({ ...prev, [updateId]: hist || [] }));
      } catch {
        setHistoryMap((prev) => ({ ...prev, [updateId]: [] }));
      }
    }
  };

  const filteredUpdates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return updates.filter((u) => {
      if (organization !== 'All' && u.organization !== organization) return false;
      if (category !== 'All' && u.category !== category) return false;
      if (statusFilter !== 'All' && u.verification_status !== statusFilter) return false;
      if (
        activeTab === 'calendar' &&
        u.category !== 'Exam Calendar' &&
        !u.exam_date &&
        !u.application_end_date
      ) {
        return false;
      }
      if (q) {
        const hay = `${u.exam_name} ${u.update_title} ${u.important_details}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [updates, organization, category, statusFilter, search, activeTab]);

  return (
    <div className="space-y-6">
      {/* Header & Sub-Tabs */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0a192f] text-white dark:bg-blue-600">
              <Newspaper className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#0a192f] dark:text-white">
                New&apos;s &amp; Updates
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Verified TNPSC, UPSC, SSC &amp; TRB notifications, schedules &amp; official links •
                Auto-checks every {syncIntervalHours}h
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleManualSync()}
            disabled={isSyncing}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0a192f] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#112240] disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            {isSyncing ? 'Checking Official Portals...' : 'Refresh Official Sources'}
          </button>
        </div>

        {/* Page Tabs: Notifications vs Upcoming Exam Calendar */}
        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('notifications')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === 'notifications'
                ? 'bg-[#0a192f] text-white shadow-sm dark:bg-blue-600'
                : 'bg-slate-50 text-slate-600 ring-1 ring-slate-200 hover:text-[#0a192f] dark:bg-[#0a192f] dark:text-slate-300 dark:ring-[#1d3557]'
            }`}
          >
            <Newspaper className="h-4 w-4" />
            Notifications &amp; Resources
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('calendar')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              activeTab === 'calendar'
                ? 'bg-[#0a192f] text-white shadow-sm dark:bg-blue-600'
                : 'bg-slate-50 text-slate-600 ring-1 ring-slate-200 hover:text-[#0a192f] dark:bg-[#0a192f] dark:text-slate-300 dark:ring-[#1d3557]'
            }`}
          >
            <CalendarDays className="h-4 w-4" />
            Upcoming Exam Calendar
          </button>
        </div>
      </div>

      {/* Official Source Registry Status Cards (TNPSC, UPSC, SSC, TRB) */}
      {sources.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {sources.map((src) => (
            <div
              key={src.source_id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="rounded-md bg-[#0a192f] px-2 py-0.5 text-[11px] font-bold text-white dark:bg-blue-600">
                    {src.organization}
                  </span>
                  <h3 className="mt-1.5 text-sm font-bold text-[#0a192f] dark:text-white">
                    {src.name}
                  </h3>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    src.last_status === 'success'
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : src.last_status === 'error'
                      ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {src.last_status === 'success'
                    ? `${src.items_found} verified`
                    : src.last_status}
                </span>
              </div>

              <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                Last checked: {formatIsoTime(src.last_checked_at)}
              </p>

              <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-semibold">
                <a
                  href={src.base_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-700 hover:underline dark:text-blue-300"
                >
                  Official Site <ExternalLink className="h-3 w-3" />
                </a>
                {src.syllabus_url && (
                  <a
                    href={src.syllabus_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-700 hover:underline dark:text-blue-300"
                  >
                    Syllabus <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {src.pyq_url && (
                  <a
                    href={src.pyq_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-700 hover:underline dark:text-blue-300"
                  >
                    PYQs <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Search & Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by exam name, notification, or keyword..."
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-800 focus:border-[#0a192f] focus:outline-none dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-100"
            />
          </div>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filter by category"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-100"
          >
            {CATEGORY_FILTERS.map((cat) => (
              <option key={cat} value={cat}>
                Category: {cat}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by verification status"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-100"
          >
            {STATUS_FILTERS.map((st) => (
              <option key={st} value={st}>
                Status: {st}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {ORG_FILTERS.map((org) => (
            <button
              key={org}
              type="button"
              onClick={() => {
                setOrganization(org);
                setCategory('All');
              }}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                organization === org
                  ? 'bg-[#0a192f] text-white dark:bg-blue-600'
                  : 'bg-slate-100 text-slate-600 hover:text-[#0a192f] dark:bg-[#0a192f] dark:text-slate-300'
              }`}
            >
              {org}
            </button>
          ))}
          <span className="ml-auto text-xs text-slate-500 dark:text-slate-400">
            Showing {filteredUpdates.length} items
          </span>
        </div>

        {organization === 'TRB' && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3 dark:border-[#1d3557]">
            <span className="mr-1 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              TRB Categories:
            </span>
            {TRB_CATEGORIES.map((trbCat) => (
              <button
                key={trbCat}
                type="button"
                onClick={() => setCategory(trbCat)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  category === trbCat
                    ? 'bg-[#0a192f] text-white dark:bg-blue-600'
                    : 'bg-slate-50 text-slate-600 ring-1 ring-slate-200 hover:text-[#0a192f] dark:bg-[#0a192f] dark:text-slate-300 dark:ring-[#1d3557]'
                }`}
              >
                {trbCat}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500 dark:border-[#1d3557] dark:bg-[#112240] dark:text-slate-300">
          <Loader2 className="h-5 w-5 animate-spin text-[#0a192f] dark:text-blue-300" />
          Fetching verified exam updates from TNPSC, UPSC, and SSC...
        </div>
      ) : filteredUpdates.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 dark:border-[#1d3557] dark:bg-[#112240] dark:text-slate-300">
          {organization === 'TRB' ? (
            <>No current official notification available for the selected TRB category.</>
          ) : (
            <>
              No exam updates match the selected filters. Try clearing your filters or clicking{' '}
              <strong>Refresh Official Sources</strong>.
            </>
          )}
        </div>
      ) : activeTab === 'calendar' ? (
        /* Exam Calendar Table View */
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[#0a192f] dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-blue-200">
              <tr>
                <th className="px-4 py-3 font-bold">Exam Name</th>
                <th className="px-4 py-3 font-bold">Authority</th>
                <th className="px-4 py-3 font-bold">Application Deadline</th>
                <th className="px-4 py-3 font-bold">Examination Date</th>
                <th className="px-4 py-3 font-bold">Status</th>
                <th className="px-4 py-3 font-bold">Official Links</th>
                <th className="px-4 py-3 font-bold">Last Verified</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1d3557]">
              {filteredUpdates.map((item) => (
                <tr key={item.update_id} className="hover:bg-slate-50/60 dark:hover:bg-[#0a192f]/40">
                  <td className="px-4 py-3 font-semibold text-[#0a192f] dark:text-white">
                    {item.exam_name}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-600 dark:text-slate-300">
                    {item.organization}
                  </td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-200">
                    {item.application_end_date || 'Not announced'}
                  </td>
                  <td className="px-4 py-3 font-semibold text-[#0a192f] dark:text-blue-200">
                    {item.exam_date || 'Not announced'}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={item.verification_status} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={item.official_website_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline dark:text-blue-300"
                      >
                        Portal <ExternalLink className="h-3 w-3" />
                      </a>
                      {item.pdf_url && (
                        <a
                          href={item.pdf_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline dark:text-blue-300"
                        >
                          PDF <FileText className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                    {formatIsoTime(item.last_checked_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        /* Notification & Resource Cards */
        <div className="grid gap-4 lg:grid-cols-2">
          {filteredUpdates.map((item) => (
            <div
              key={item.update_id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[#0a192f] px-2 py-0.5 text-[11px] font-bold text-white dark:bg-blue-600">
                      {item.organization}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-[#0a192f] dark:bg-[#0a192f] dark:text-blue-200">
                      {item.category}
                    </span>
                  </div>
                  <StatusBadge status={item.verification_status} />
                </div>

                <h3 className="mt-3 text-base font-bold text-[#0a192f] dark:text-white">
                  {item.exam_name}
                </h3>
                <p className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                  {item.update_title}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {item.important_details}
                </p>

                <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-[11px] dark:bg-[#0a192f]/60">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Published:</span>{' '}
                    <strong className="text-[#0a192f] dark:text-white">
                      {item.published_date || 'Not announced'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Exam Date:</span>{' '}
                    <strong className="text-[#0a192f] dark:text-white">
                      {item.exam_date || 'Not announced'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Apply Start:</span>{' '}
                    <strong className="text-[#0a192f] dark:text-white">
                      {item.application_start_date || 'Not announced'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Apply End:</span>{' '}
                    <strong className="text-[#0a192f] dark:text-white">
                      {item.application_end_date || 'Not announced'}
                    </strong>
                  </div>
                </div>
              </div>

              <div className="mt-4 border-t border-slate-100 pt-3 dark:border-[#1d3557]">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    <a
                      href={item.official_website_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline dark:text-blue-300"
                    >
                      Official Website <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    {item.pdf_url && (
                      <a
                        href={item.pdf_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline dark:text-blue-300"
                      >
                        Official PDF <FileText className="h-3.5 w-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => handleToggleHistory(item.update_id)}
                      className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-[#0a192f] dark:text-slate-300 dark:hover:text-white"
                    >
                      <History className="h-3.5 w-3.5" />
                      History
                    </button>
                  </div>

                  <span className="text-[11px] text-slate-400">
                    Checked: {formatIsoTime(item.last_checked_at)}
                  </span>
                </div>

                {openHistoryId === item.update_id && (
                  <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-600 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-300">
                    {(historyMap[item.update_id] || []).length === 0 ? (
                      <span>No prior revisions recorded for this notification.</span>
                    ) : (
                      <ul className="space-y-1">
                        {historyMap[item.update_id].map((h) => (
                          <li key={h.history_id}>
                            [{formatIsoTime(h.recorded_at)}] {h.change_note}: {h.previous_title} (
                            {h.previous_status})
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
