import { useState } from 'react';
import {
  FileUp,
  Sparkles,
  CheckCircle2,
  MessageSquareText,
  ArrowRight,
  Layers,
  BookOpenCheck,
  Database,
  Cpu,
} from 'lucide-react';
import heroCoachImg from '../assets/hero-coach.jpg';

const features = [
  {
    icon: FileUp,
    title: 'Smart PDF Extraction',
    description:
      'Upload textbooks, notes, or syllabus PDFs. Extract clean text and automatically map out key topics and subtopics.',
  },
  {
    icon: CheckCircle2,
    title: 'Adaptive MCQ Tests',
    description:
      'Generate 5, 10, or 15 exam-style MCQs by topic and difficulty (Easy, Medium, Hard) with instant scoring and explanations.',
  },
  {
    icon: MessageSquareText,
    title: 'Document-Grounded AI Tutor',
    description:
      'Ask questions, request simple English explanations, summarize chapters, or get real examples powered by RAG and Gemini.',
  },
  {
    icon: Layers,
    title: 'Vector Search with ChromaDB',
    description:
      'Your study material is chunked and embedded locally with Sentence Transformers so answers stay accurate to your PDF.',
  },
];

const workflowSteps = [
  {
    step: '01',
    title: 'Upload Study PDF',
    description:
      'Select your competitive exam book, lecture notes, or syllabus PDF for instant PyMuPDF text extraction.',
  },
  {
    step: '02',
    title: 'Extract Topics & Index RAG',
    description:
      'Gemini structures key topics and subtopics while Sentence Transformers + ChromaDB index every chunk.',
  },
  {
    step: '03',
    title: 'Practice Custom MCQs',
    description:
      'Choose a topic, difficulty level, and question count (5, 10, or 15) with automatic grading and explanations.',
  },
  {
    step: '04',
    title: 'Learn with AI Tutor',
    description:
      'Ask follow-up doubts, request summaries in simple English, and get examples grounded in your PDF.',
  },
];

export default function LandingPage({ onGetStarted }) {
  const [tilt, setTilt] = useState({ rotateX: 0, rotateY: 0, hovered: false });
  const [heroSpot, setHeroSpot] = useState({ x: 50, y: 50, active: false });

  const handleHeroSectionMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setHeroSpot({ x, y, active: true });
  };

  const handleHeroMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rotateX: Number((-y * 14).toFixed(2)),
      rotateY: Number((x * 16).toFixed(2)),
      hovered: true,
    });
  };

  const handleHeroMouseLeave = () => {
    setTilt({ rotateX: 0, rotateY: 0, hovered: false });
  };

  return (
    <div className="bg-white transition-colors duration-200 dark:bg-[#071121]">
      <style>{`
        @keyframes hero-float {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-6px); }
        }
        @keyframes robot-blink {
          0%, 44%, 50%, 92%, 100% { transform: scaleY(0); }
          46%, 48% { transform: scaleY(1); }
        }
        @keyframes neon-pulse {
          0%, 100% { box-shadow: 0 0 14px rgba(56, 189, 248, 0.22); }
          50% { box-shadow: 0 0 24px rgba(56, 189, 248, 0.48); }
        }
        @keyframes light-drift-a {
          0%, 100% { transform: translate(0px, 0px) scale(1); }
          50% { transform: translate(35px, -25px) scale(1.08); }
        }
        @keyframes light-drift-b {
          0%, 100% { transform: translate(0px, 0px) scale(1); }
          50% { transform: translate(-30px, 28px) scale(1.06); }
        }
        @keyframes orbit-fly-black {
          0% { transform: translate(0px, 0px) rotate(0deg); }
          50% { transform: translate(60px, -40px) rotate(180deg); }
          100% { transform: translate(0px, 0px) rotate(360deg); }
        }
        @keyframes orbit-fly-blue {
          0% { transform: translate(0px, 0px) rotate(0deg); }
          50% { transform: translate(-70px, 50px) rotate(-180deg); }
          100% { transform: translate(0px, 0px) rotate(-360deg); }
        }
        @keyframes orbit-fly-purple {
          0% { transform: translate(0px, 0px) rotate(0deg); }
          50% { transform: translate(55px, 45px) rotate(180deg); }
          100% { transform: translate(0px, 0px) rotate(360deg); }
        }
      `}</style>

      {/* Hero Section */}
      <section
        id="home"
        onMouseMove={handleHeroSectionMove}
        onMouseLeave={() => setHeroSpot((prev) => ({ ...prev, active: false }))}
        className="relative overflow-hidden border-b-2 border-[#0a192f]/60 bg-gradient-to-br from-[#0a192f] via-[#112240] to-[#1d3557] text-white dark:border-slate-500/60"
      >
        {/* Interactive cursor spotlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: heroSpot.active ? 1 : 0,
            background: `radial-gradient(520px circle at ${heroSpot.x}% ${heroSpot.y}%, rgba(56, 189, 248, 0.14), transparent 70%)`,
          }}
        />

        <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-12 lg:px-8 lg:py-24">
          <div className="lg:col-span-7">
            <div
              className="mb-5 inline-flex items-center gap-2 rounded-full border border-cyan-400/40 bg-blue-500/15 px-3.5 py-1 text-xs font-semibold tracking-wide text-cyan-200 uppercase"
              style={{ animation: 'neon-pulse 3.5s ease-in-out infinite' }}
            >
              <Sparkles className="h-3.5 w-3.5" />
              AI-Powered Exam Preparation
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl">
              Turn Any Study PDF Into Your Personal Exam Coach.
            </h1>
            <p className="mt-6 text-base leading-relaxed text-blue-100/90 sm:text-xl">
              Upload your competitive exam notes or textbooks to extract key topics,
              practice custom AI - generated MCQs, and chat with a personalized AI tutor
              that knows your material inside out.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onGetStarted}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3.5 text-base font-semibold text-[#0a192f] shadow-lg transition duration-200 hover:-translate-y-0.5 hover:bg-blue-50 hover:shadow-[0_0_26px_rgba(56,189,248,0.45)] active:scale-95"
              >
                Open Learning Workspace
                <ArrowRight className="h-4 w-4" />
              </button>
              <a
                href="#features"
                className="inline-flex items-center rounded-xl border border-white/25 px-6 py-3.5 text-base font-medium text-white transition duration-200 hover:-translate-y-0.5 hover:border-cyan-300/60 hover:bg-white/10 hover:shadow-[0_0_20px_rgba(56,189,248,0.28)] active:scale-95"
              >
                Explore Features
              </a>
            </div>
          </div>

          {/* Right Hero Illustration */}
          <div className="relative lg:col-span-5">
            <div className="pointer-events-none absolute -inset-6 rounded-full bg-cyan-400/15 blur-3xl" />
            <div
              onMouseMove={handleHeroMouseMove}
              onMouseLeave={handleHeroMouseLeave}
              onTouchStart={() => setTilt((prev) => ({ ...prev, hovered: true }))}
              onTouchEnd={handleHeroMouseLeave}
              className="relative cursor-pointer"
              style={{
                perspective: '1000px',
                animation: tilt.hovered ? 'none' : 'hero-float 5s ease-in-out infinite',
              }}
            >
              <div
                className="relative overflow-hidden rounded-3xl transition-transform duration-200 ease-out"
                style={{
                  transform: `rotateX(${tilt.rotateX}deg) rotateY(${tilt.rotateY}deg) scale(${
                    tilt.hovered ? 1.03 : 1
                  })`,
                  transformStyle: 'preserve-3d',
                  maskImage:
                    'radial-gradient(ellipse 78% 76% at 50% 50%, black 42%, transparent 92%)',
                  WebkitMaskImage:
                    'radial-gradient(ellipse 78% 76% at 50% 50%, black 42%, transparent 92%)',
                }}
              >
                <img
                  src={heroCoachImg}
                  alt="ExamMind AI Study Assistant"
                  className="h-auto w-full rounded-3xl object-cover brightness-105 contrast-105"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#0a192f]/20 via-transparent to-[#1d3557]/30 mix-blend-screen" />

                {/* Robot Eye-Blink Overlays */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute rounded-full bg-[#0a1026]"
                  style={{
                    left: '37.3%',
                    top: '39.2%',
                    width: '5.4%',
                    height: '5.6%',
                    transformOrigin: 'center',
                    animation: 'robot-blink 3.4s ease-in-out infinite',
                  }}
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute rounded-full bg-[#0a1026]"
                  style={{
                    left: '45.4%',
                    top: '40.5%',
                    width: '5.0%',
                    height: '4.8%',
                    transformOrigin: 'center',
                    animation: 'robot-blink 3.4s ease-in-out infinite',
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Light Off-White & Soft Gray Sections Below Hero */}
      <div className="relative overflow-hidden bg-gradient-to-b from-slate-100 via-gray-100 to-slate-200/70 dark:bg-none dark:bg-[#071121]">
        {/* Subtle animated background orbs on light surface */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-white/85 blur-3xl dark:hidden"
          style={{ animation: 'light-drift-a 12s ease-in-out infinite' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/3 -right-24 h-96 w-96 rounded-full bg-blue-100/60 blur-3xl dark:hidden"
          style={{ animation: 'light-drift-b 14s ease-in-out infinite' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-10 left-1/3 h-80 w-80 rounded-full bg-white/75 blur-3xl dark:hidden"
          style={{ animation: 'light-drift-a 16s ease-in-out infinite reverse' }}
        />

        {/* Flying dotted-line circles (black, blue, purple) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-16 left-10 h-56 w-56 rounded-full border-2 border-dotted border-black/35 dark:border-slate-300/30"
          style={{ animation: 'orbit-fly-black 18s linear infinite' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-12 h-72 w-72 rounded-full border-2 border-dotted border-blue-600/40 dark:border-blue-400/40"
          style={{ animation: 'orbit-fly-blue 22s linear infinite' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-16 left-1/4 h-64 w-64 rounded-full border-2 border-dotted border-purple-600/40 dark:border-purple-400/40"
          style={{ animation: 'orbit-fly-purple 20s linear infinite' }}
        />

      {/* Workflow Section */}
      <section
        id="workflow"
        className="relative border-b-2 border-[#0a192f]/40 bg-transparent py-16 dark:border-slate-500/60 dark:bg-[#0a192f]/60"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <h2 className="text-3xl font-bold tracking-tight text-[#0a192f] sm:text-4xl dark:text-white">
              How ExamMind AI Works
            </h2>
            <p className="mx-auto mt-3 max-w-2xl text-base text-slate-600 dark:text-slate-300">
              A focused four-step learning workflow from raw study material to exam readiness.
            </p>
          </div>

          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {workflowSteps.map((item) => (
              <div
                key={item.step}
                className="group relative overflow-hidden rounded-2xl border border-slate-200/90 bg-slate-50/90 p-6 shadow-sm backdrop-blur-sm transition-all duration-300 hover:-translate-y-1.5 hover:border-blue-400/70 hover:bg-white/95 hover:shadow-[0_0_26px_rgba(59,130,246,0.22)] active:scale-[0.98] dark:border-[#1d3557] dark:bg-[#112240] dark:hover:border-cyan-400/60 dark:hover:shadow-[0_0_28px_rgba(56,189,248,0.22)]"
              >
                <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-blue-500 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
                <span className="inline-flex rounded-lg bg-[#0a192f] px-3 py-1 text-xs font-bold text-white transition-all duration-300 group-hover:bg-blue-600 group-hover:shadow-[0_0_16px_rgba(59,130,246,0.5)] dark:bg-blue-600">
                  STEP {item.step}
                </span>
                <h3 className="mt-4 text-lg font-semibold text-[#0a192f] dark:text-white">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section id="features" className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="text-center">
          <h2 className="text-3xl font-bold tracking-tight text-[#0a192f] sm:text-4xl dark:text-white">
            Everything You Need to Study Smarter
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-base text-slate-600 dark:text-slate-300">
            Built for competitive exam aspirants who want structured topic breakdowns,
            targeted practice quizzes, and instant doubt resolution.
          </p>
        </div>

        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="group relative overflow-hidden rounded-2xl border border-slate-200/90 bg-slate-50/90 p-6 shadow-sm backdrop-blur-sm transition-all duration-300 hover:-translate-y-1.5 hover:border-blue-400/70 hover:bg-white/95 hover:shadow-[0_0_26px_rgba(59,130,246,0.22)] active:scale-[0.98] dark:border-[#1d3557] dark:bg-[#112240] dark:hover:border-cyan-400/60 dark:hover:shadow-[0_0_28px_rgba(56,189,248,0.22)]"
              >
                <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-cyan-400 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
                <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#0a192f] text-white transition-all duration-300 group-hover:scale-105 group-hover:bg-blue-600 group-hover:shadow-[0_0_18px_rgba(59,130,246,0.5)] dark:bg-blue-600">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-lg font-semibold text-[#0a192f] dark:text-white">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* About Section */}
      <section
        id="about"
        className="relative border-t-2 border-[#0a192f]/40 bg-transparent py-16 dark:border-slate-500/60 dark:bg-[#0a192f]/60"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-8 rounded-2xl border border-slate-200/90 bg-slate-50/90 p-8 shadow-sm backdrop-blur-sm transition-all duration-300 hover:border-blue-300/70 hover:bg-white/95 hover:shadow-[0_0_26px_rgba(59,130,246,0.14)] lg:grid-cols-12 dark:border-[#1d3557] dark:bg-[#112240] dark:hover:border-cyan-400/40">
            <div className="lg:col-span-7">
              <span className="text-xs font-bold tracking-wider text-blue-700 uppercase dark:text-cyan-300">
                About ExamMind AI
              </span>
              <h2 className="mt-2 text-2xl font-bold text-[#0a192f] sm:text-3xl dark:text-white">
                Built for Focused, Document-Grounded Exam Preparation
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
                ExamMind AI combines fast PDF parsing, semantic vector search, and Gemini
                reasoning so every quiz question and tutor answer stays anchored to your
                actual study material—helping you revise faster and retain more.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3 lg:col-span-5 lg:grid-cols-1">
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-gray-100/80 p-3.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-400/70 hover:bg-white hover:shadow-[0_0_18px_rgba(59,130,246,0.2)] active:scale-[0.98] dark:border-[#1d3557] dark:bg-[#0a192f]/70 dark:hover:border-cyan-400/60">
                <BookOpenCheck className="h-5 w-5 shrink-0 text-[#0a192f] dark:text-cyan-300" />
                <span className="text-sm font-semibold text-[#0a192f] dark:text-white">
                  PyMuPDF & LangChain Chunking
                </span>
              </div>
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-gray-100/80 p-3.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-400/70 hover:bg-white hover:shadow-[0_0_18px_rgba(59,130,246,0.2)] active:scale-[0.98] dark:border-[#1d3557] dark:bg-[#0a192f]/70 dark:hover:border-cyan-400/60">
                <Database className="h-5 w-5 shrink-0 text-[#0a192f] dark:text-cyan-300" />
                <span className="text-sm font-semibold text-[#0a192f] dark:text-white">
                  ChromaDB Vector Retrieval
                </span>
              </div>
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-gray-100/80 p-3.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-400/70 hover:bg-white hover:shadow-[0_0_18px_rgba(59,130,246,0.2)] active:scale-[0.98] dark:border-[#1d3557] dark:bg-[#0a192f]/70 dark:hover:border-cyan-400/60">
                <Cpu className="h-5 w-5 shrink-0 text-[#0a192f] dark:text-cyan-300" />
                <span className="text-sm font-semibold text-[#0a192f] dark:text-white">
                  Google Gemini Powered Tutor
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Workflow Banner */}
      <section className="relative border-t-2 border-[#0a192f]/40 bg-transparent py-14 dark:border-slate-500/60 dark:bg-[#071121]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-6 rounded-2xl bg-[#0a192f] p-8 text-white transition-all duration-300 hover:shadow-[0_0_32px_rgba(56,189,248,0.22)] sm:flex-row sm:items-center dark:border dark:border-[#1d3557] dark:bg-[#112240]">
            <div>
              <h3 className="text-2xl font-bold">Ready to test your knowledge?</h3>
              <p className="mt-1 text-sm text-blue-100/85">
                Upload a PDF in the workspace to extract topics, generate MCQs, and start chatting.
              </p>
            </div>
            <button
              type="button"
              onClick={onGetStarted}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-blue-500 px-5 py-3 text-sm font-semibold text-white transition-all duration-200 hover:-translate-y-0.5 hover:bg-blue-400 hover:shadow-[0_0_24px_rgba(56,189,248,0.55)] active:scale-95"
            >
              Launch Workspace
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>
      </div>
    </div>
  );
}
