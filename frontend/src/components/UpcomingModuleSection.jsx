import { Clock } from 'lucide-react';

export default function UpcomingModuleSection({
  title,
  description,
  icon: Icon,
  plannedItems = [],
  onOpenDocuments,
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-[#1d3557] dark:bg-[#112240]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0a192f] text-white dark:bg-blue-600">
            <Icon className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-[#0a192f] dark:text-white">{title}</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{description}</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 dark:bg-[#0a192f] dark:text-blue-200">
          <Clock className="h-3.5 w-3.5" />
          Planned Module
        </span>
      </div>

      {plannedItems.length > 0 && (
        <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-[#1d3557] dark:bg-[#0a192f]/60">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-blue-200/80">
            Capabilities Scheduled for Upcoming Phases
          </p>
          <ul className="mt-3 grid gap-2 text-sm text-slate-700 sm:grid-cols-2 dark:text-slate-200">
            {plannedItems.map((item) => (
              <li key={item} className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#0a192f] dark:bg-blue-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {onOpenDocuments && (
        <div className="mt-6">
          <button
            type="button"
            onClick={onOpenDocuments}
            className="rounded-xl bg-[#0a192f] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#112240] dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            Go to Document Learning
          </button>
        </div>
      )}
    </div>
  );
}
