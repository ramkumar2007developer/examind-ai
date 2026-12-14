import { useState, useEffect } from 'react';
import Navbar from './components/Navbar';
import LandingPage from './components/LandingPage';
import Dashboard from './components/Dashboard';
import FloatingFreeChat from './components/FloatingFreeChat';
import { checkHealth, listDocuments, listTestHistory } from './services/api';

function getInitialTheme() {
  try {
    return localStorage.getItem('examind_theme') === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export default function App() {
  const [view, setView] = useState('landing');
  const [theme, setTheme] = useState(getInitialTheme);
  const [documents, setDocuments] = useState([]);
  const [activeDocument, setActiveDocument] = useState(null);
  const [testHistory, setTestHistory] = useState([]);
  const [lastTestResult, setLastTestResult] = useState(null);
  const [backendStatus, setBackendStatus] = useState('offline');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('examind_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const refreshHistory = async () => {
    try {
      const historyData = await listTestHistory();
      const tests = historyData.tests || [];
      setTestHistory(tests);
      if (tests.length > 0) {
        setLastTestResult(tests[0]);
      }
    } catch {
      // ignore if backend is unavailable
    }
  };

  useEffect(() => {
    let mounted = true;
    async function init() {
      try {
        await checkHealth();
        if (!mounted) return;
        setBackendStatus('connected');

        const [docsData, historyData] = await Promise.all([
          listDocuments(),
          listTestHistory(),
        ]);
        if (!mounted) return;

        const docsList = docsData.documents || [];
        setDocuments(docsList);
        if (docsList.length > 0) {
          setActiveDocument(docsList[0]);
        }

        const tests = historyData.tests || [];
        setTestHistory(tests);
        if (tests.length > 0) {
          setLastTestResult(tests[0]);
        }
      } catch {
        if (mounted) setBackendStatus('offline');
      }
    }
    init();
    return () => {
      mounted = false;
    };
  }, []);

  const handleDocumentUploaded = (newDoc) => {
    setDocuments((prev) => [newDoc, ...prev.filter((d) => d.document_id !== newDoc.document_id)]);
    setActiveDocument(newDoc);
  };

  const handleDocumentDeleted = (deletedId) => {
    setDocuments((prev) => {
      const remaining = prev.filter((d) => d.document_id !== deletedId);
      setActiveDocument((curr) =>
        curr?.document_id === deletedId ? remaining[0] || null : curr
      );
      return remaining;
    });
    refreshHistory();
  };

  const handleTestCompleted = (result) => {
    setLastTestResult(result);
    refreshHistory();
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 transition-colors duration-200 dark:bg-[#071121] dark:text-slate-100">
      <Navbar
        view={view}
        setView={setView}
        activeDocument={activeDocument}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      {view === 'landing' ? (
        <LandingPage onGetStarted={() => setView('dashboard')} />
      ) : (
        <Dashboard
          documents={documents}
          activeDocument={activeDocument}
          onSelectDocument={setActiveDocument}
          onDocumentUploaded={handleDocumentUploaded}
          onDocumentDeleted={handleDocumentDeleted}
          lastTestResult={lastTestResult}
          testHistory={testHistory}
          onTestCompleted={handleTestCompleted}
          backendStatus={backendStatus}
          theme={theme}
          onChangeTheme={setTheme}
        />
      )}

      <FloatingFreeChat />
    </div>
  );
}
