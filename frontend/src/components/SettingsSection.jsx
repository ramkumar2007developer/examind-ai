import { Sun, Moon, CheckCircle2 } from 'lucide-react';

export default function SettingsSection({ theme, onChangeTheme }) {
  const options = [
    {
      id: 'light',
      label: 'Light Mode',
      description: 'Clean white & slate surfaces with deep navy accents (Default).',
      icon: Sun,
    },
    {
      id: 'dark',
      label: 'Dark Mode',
      description: 'Deep navy surfaces with high-contrast text for comfortable night study.',
      icon: Moon,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
        <h2 className="text-xl font-bold text-[#0a192f] dark:text-white">
          Appearance & Settings
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Choose your preferred theme. Your selection is saved locally in your browser.
        </p>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {options.map((opt) => {
            const Icon = opt.icon;
            const isSelected = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeTheme(opt.id)}
                className={`flex items-start gap-3.5 rounded-xl border p-4 text-left transition ${
                  isSelected
                    ? 'border-[#0a192f] bg-blue-50/70 ring-1 ring-[#0a192f] dark:border-blue-400 dark:bg-[#1d3557] dark:ring-blue-400'
                    : 'border-slate-200 bg-slate-50/60 hover:border-blue-300 dark:border-[#1d3557] dark:bg-[#0a192f]/60 dark:hover:border-blue-400/60'
                }`}
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#0a192f] text-white dark:bg-blue-600">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#0a192f] dark:text-white">
                      {opt.label}
                    </span>
                    {isSelected && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-700 dark:text-blue-300" />
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {opt.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
