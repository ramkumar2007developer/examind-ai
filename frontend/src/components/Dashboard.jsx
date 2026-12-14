import { useState } from 'react';
import {
  LayoutGrid,
  BookOpenCheck,
  Bot,
  Newspaper,
  MessageCircleQuestion,
  BarChart3,
  CalendarCheck2,
  BrainCircuit,
  Settings,
  FileText,
  BookOpen,
  Award,
  FileUp,
  CheckSquare,
  MessageSquare,
  GraduationCap,
} from 'lucide-react';
import DocumentUpload from './DocumentUpload';
import TopicTeaching from './TopicTeaching';
import McqSection from './McqSection';
import ChatbotSection from './ChatbotSection';
import PerformanceSection from './PerformanceSection';
import PersonalAssistantSection from './PersonalAssistantSection';
import FreeDoubtChatSection from './FreeDoubtChatSection';
import UpdatesSection from './UpdatesSection';
import RevisionPlannerSection from './RevisionPlannerSection';
import MasterySection from './MasterySection';
import SettingsSection from './SettingsSection';

const NAV_ITEMS = [
  { id: 'overview', label: 'Dashboard', icon: LayoutGrid },
  { id: 'document-learning', label: 'Document Learning', icon: BookOpenCheck },
  { id: 'assistant', label: 'Personal AI Assistant', icon: Bot },
  { id: 'updates', label: "New's & Updates", icon: Newspaper },
  { id: 'free-chat', label: 'Free AI Doubt Chat', icon: MessageCircleQuestion },
  { id: 'performance', label: 'My Performance', icon: BarChart3 },
  { id: 'revision', label: 'Revision Planner', icon: CalendarCheck2 },
  { id: 'mastery', label: 'Knowledge Mastery', icon: BrainCircuit },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const DOC_SUB_TABS = [
  { id: 'upload', label: 'Documents & Topics', icon: FileUp },
  { id: 'teach', label: 'AI Teaching', icon: GraduationCap },
  { id: 'mcq', label: 'MCQ Test', icon: CheckSquare },
  { id: 'chat', label: 'Document Chat', icon: MessageSquare },
];

export default function Dashboard({
  documents,
  activeDocument,
  onSelectDocument,
  onDocumentUploaded,
  onDocumentDeleted,
  lastTestResult,
  testHistory = [],
  onTestCompleted,
  backendStatus,
  theme,
  onChangeTheme,
}) {
  const [activeSection, setActiveSection] = useState('overview');
  const [docSubTab, setDocSubTab] = useState('upload');
  const [selectedMcqTopic, setSelectedMcqTopic] = useState('');

  const openDocumentTool = (subTabId, topicTitle = '', docId = null) => {
    if (docId) {
      const matched = documents.find((d) => d.document_id === docId);
      if (matched) onSelectDocument(matched);
    }
    if (topicTitle) {
      setSelectedMcqTopic(topicTitle);
    }
    setDocSubTab(subTabId);
    setActiveSection('document-learning');
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Top Status Bar */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-[#1d3557]">
        <div>
          <h1 className="text-lg font-bold text-[#0a192f] sm:text-xl dark:text-white">
            {NAV_ITEMS.find((item) => item.id === activeSection)?.label || 'Dashboard'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {activeDocument
              ? `Active document: ${activeDocument.filename}`
              : 'Upload a study PDF to unlock topic extraction, MCQs, and document chat'}
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
            backendStatus === 'connected'
              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800'
              : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              backendStatus === 'connected' ? 'bg-emerald-500' : 'bg-amber-500'
            }`}
          />
          {backendStatus === 'connected' ? 'Backend Connected' : 'Backend Offline'}
        </span>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row">
        {/* Responsive Navigation: Horizontal pills on mobile/tablet, Sidebar on desktop */}
        <aside className="lg:w-64 lg:shrink-0">
          <nav
            aria-label="Workspace Sections"
            className="flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:gap-1.5 lg:overflow-visible lg:rounded-2xl lg:border lg:border-slate-200 lg:bg-white lg:p-3 lg:shadow-sm dark:lg:border-[#1d3557] dark:lg:bg-[#112240]"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`inline-flex shrink-0 items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold transition lg:w-full ${
                    isActive
                      ? 'bg-[#0a192f] text-white shadow-sm dark:bg-blue-600'
                      : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 hover:text-[#0a192f] lg:bg-transparent lg:ring-0 dark:bg-[#112240] dark:text-slate-300 dark:ring-[#1d3557] dark:hover:bg-[#1d3557]/70 dark:hover:text-white dark:lg:bg-transparent'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Content Area */}
        <main className="min-w-0 flex-1">
          {activeSection === 'overview' && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Uploaded PDFs
                    </span>
                    <FileText className="h-5 w-5 text-[#0a192f] dark:text-blue-300" />
                  </div>
                  <p className="mt-3 text-3xl font-bold text-[#0a192f] dark:text-white">
                    {documents.length}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Extracted Topics
                    </span>
                    <BookOpen className="h-5 w-5 text-[#0a192f] dark:text-blue-300" />
                  </div>
                  <p className="mt-3 text-3xl font-bold text-[#0a192f] dark:text-white">
                    {activeDocument?.topics?.length ?? 0}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Latest MCQ Score
                    </span>
                    <Award className="h-5 w-5 text-[#0a192f] dark:text-blue-300" />
                  </div>
                  <p className="mt-3 text-3xl font-bold text-[#0a192f] dark:text-white">
                    {lastTestResult ? `${lastTestResult.percentage}%` : '—'}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
                <h2 className="text-lg font-bold text-[#0a192f] dark:text-white">
                  Quick Start Workflow
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  Follow these three steps to study any competitive exam PDF:
                </p>
                <div className="mt-5 grid gap-4 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => openDocumentTool('upload')}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-left transition hover:border-[#0a192f] hover:bg-blue-50/40 dark:border-[#1d3557] dark:bg-[#0a192f]/70 dark:hover:border-blue-400"
                  >
                    <span className="text-xs font-bold text-blue-700 dark:text-blue-300">
                      STEP 1
                    </span>
                    <p className="mt-1 font-semibold text-[#0a192f] dark:text-white">
                      Upload a PDF
                    </p>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                      Extract text and discover key topics & subtopics.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => openDocumentTool('mcq')}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-left transition hover:border-[#0a192f] hover:bg-blue-50/40 dark:border-[#1d3557] dark:bg-[#0a192f]/70 dark:hover:border-blue-400"
                  >
                    <span className="text-xs font-bold text-blue-700 dark:text-blue-300">
                      STEP 2
                    </span>
                    <p className="mt-1 font-semibold text-[#0a192f] dark:text-white">
                      Take an MCQ Test
                    </p>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                      Pick topic, difficulty, and count to test yourself.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => openDocumentTool('chat')}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-left transition hover:border-[#0a192f] hover:bg-blue-50/40 dark:border-[#1d3557] dark:bg-[#0a192f]/70 dark:hover:border-blue-400"
                  >
                    <span className="text-xs font-bold text-blue-700 dark:text-blue-300">
                      STEP 3
                    </span>
                    <p className="mt-1 font-semibold text-[#0a192f] dark:text-white">
                      Ask the AI Tutor
                    </p>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                      Get simple explanations, summaries, and examples.
                    </p>
                  </button>
                </div>
              </div>

              {testHistory.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
                  <h3 className="text-lg font-bold text-[#0a192f] dark:text-white">
                    Recent Test Attempts
                  </h3>
                  <div className="mt-4 divide-y divide-slate-100 dark:divide-[#1d3557]">
                    {testHistory.slice(0, 5).map((item) => (
                      <div
                        key={item.test_id}
                        className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                      >
                        <div>
                          <p className="font-semibold text-[#0a192f] dark:text-white">
                            {item.topic}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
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
              )}
            </div>
          )}

          {activeSection === 'document-learning' && (
            <div className="space-y-6">
              <div className="flex flex-wrap gap-2">
                {DOC_SUB_TABS.map((sub) => {
                  const Icon = sub.icon;
                  const isSubActive = docSubTab === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setDocSubTab(sub.id)}
                      className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                        isSubActive
                          ? 'bg-[#0a192f] text-white shadow-sm dark:bg-blue-600'
                          : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 hover:text-[#0a192f] dark:bg-[#112240] dark:text-slate-300 dark:ring-[#1d3557] dark:hover:text-white'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {sub.label}
                    </button>
                  );
                })}
              </div>

              {docSubTab === 'upload' && (
                <DocumentUpload
                  documents={documents}
                  activeDocument={activeDocument}
                  onSelectDocument={onSelectDocument}
                  onDocumentUploaded={onDocumentUploaded}
                  onDocumentDeleted={onDocumentDeleted}
                  onNavigateTab={(tab, topicTitle) => openDocumentTool(tab, topicTitle)}
                />
              )}

              {docSubTab === 'teach' && (
                <TopicTeaching
                  activeDocument={activeDocument}
                  topic={selectedMcqTopic || activeDocument?.topics?.[0]?.title || ''}
                  onSkipToMcq={(topic) => openDocumentTool('mcq', topic)}
                />
              )}

              {docSubTab === 'mcq' && (
                <McqSection
                  activeDocument={activeDocument}
                  initialTopic={selectedMcqTopic}
                  onTestCompleted={onTestCompleted}
                />
              )}

              {docSubTab === 'chat' && (
                <ChatbotSection activeDocument={activeDocument} />
              )}
            </div>
          )}

          {activeSection === 'assistant' && (
            <PersonalAssistantSection
              documents={documents}
              activeDocument={activeDocument}
              refreshToken={testHistory.length}
            />
          )}

          {activeSection === 'updates' && <UpdatesSection />}

          {activeSection === 'free-chat' && <FreeDoubtChatSection />}

          {activeSection === 'performance' && (
            <PerformanceSection
              onStartMcq={() => openDocumentTool('mcq')}
              refreshToken={testHistory.length}
            />
          )}

          {activeSection === 'revision' && (
            <RevisionPlannerSection
              refreshToken={testHistory.length}
              onQuickRevisionTest={(docId, topicTitle) =>
                openDocumentTool('mcq', topicTitle, docId)
              }
            />
          )}

          {activeSection === 'mastery' && (
            <MasterySection
              refreshToken={testHistory.length}
              onQuickPractice={(docId, topicTitle) =>
                openDocumentTool('mcq', topicTitle, docId)
              }
            />
          )}

          {activeSection === 'settings' && (
            <SettingsSection theme={theme} onChangeTheme={onChangeTheme} />
          )}
        </main>
      </div>
    </div>
  );
}
