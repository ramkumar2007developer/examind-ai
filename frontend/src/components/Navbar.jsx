import { BookOpenCheck, LayoutDashboard, Home, Sun, Moon } from 'lucide-react';

const NAV_LINKS = [
  { id: 'home', label: 'Home' },
  { id: 'workflow', label: 'Workflow' },
  { id: 'features', label: 'Features' },
  { id: 'about', label: 'About' },
];

export default function Navbar({ view, setView, activeDocument, theme, onToggleTheme }) {
  const handleSectionClick = (sectionId) => {
    if (view !== 'landing') {
      setView('landing');
      setTimeout(() => {
        if (sectionId === 'home') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
        }
      }, 60);
      return;
    }

    if (sectionId === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-transparent bg-[#0a192f] text-white shadow-md dark:border-[#1d3557]">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={() => handleSectionClick('home')}
          className="flex items-center gap-2.5 text-left transition hover:opacity-90"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-500/20 text-blue-300 ring-1 ring-blue-400/30">
            <BookOpenCheck className="h-5 w-5" />
          </div>
          <div>
            <span className="block text-lg font-bold tracking-tight text-white">
              ExamMind AI
            </span>
            <span className="hidden text-[11px] text-blue-200/80 sm:block">
              Intelligent Competitive Learning Assistant
            </span>
          </div>
        </button>

        <nav className="flex items-center gap-1.5 sm:gap-2.5">
          {activeDocument && (
            <span className="hidden max-w-[180px] truncate rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-blue-100 xl:inline-block">
              Active: {activeDocument.filename}
            </span>
          )}

          <div className="hidden items-center gap-1 md:flex">
            {NAV_LINKS.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => handleSectionClick(link.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  view === 'landing' && link.id === 'home'
                    ? 'bg-white text-[#0a192f]'
                    : 'text-blue-100 hover:bg-white/10'
                }`}
              >
                {link.id === 'home' && <Home className="h-4 w-4" />}
                <span>{link.label}</span>
              </button>
            ))}
          </div>

          {/* Mobile compact Home button */}
          <button
            type="button"
            onClick={() => handleSectionClick('home')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition md:hidden ${
              view === 'landing'
                ? 'bg-white text-[#0a192f]'
                : 'text-blue-100 hover:bg-white/10'
            }`}
          >
            <Home className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-blue-100 transition hover:bg-white/20"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => setView('dashboard')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${
              view === 'dashboard'
                ? 'bg-white text-[#0a192f]'
                : 'bg-blue-600 text-white hover:bg-blue-500'
            }`}
          >
            <LayoutDashboard className="h-4 w-4" />
            <span>Workspace</span>
          </button>
        </nav>
      </div>
    </header>
  );
}
