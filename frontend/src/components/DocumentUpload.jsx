import { useState } from 'react';
import {
  UploadCloud,
  FileText,
  Loader2,
  BookOpen,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Trash2,
  GraduationCap,
  SkipForward,
} from 'lucide-react';
import { deleteDocument, uploadDocument } from '../services/api';

const ALLOWED_EXTS = ['.pdf', '.pptx', '.docx', '.txt'];
const MAX_FILE_BYTES = 50 * 1024 * 1024;

function getUnitLabel(fileType, count) {
  const unit =
    fileType === 'pptx'
      ? 'slide'
      : fileType === 'docx' || fileType === 'txt'
      ? 'section'
      : 'page';
  return `${count ?? 0} ${unit}${count === 1 ? '' : 's'}`;
}

export default function DocumentUpload({
  documents,
  activeDocument,
  onSelectDocument,
  onDocumentUploaded,
  onDocumentDeleted,
  onNavigateTab,
}) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState('');
  const [showTextPreview, setShowTextPreview] = useState(false);
  const [selectedTopicTitle, setSelectedTopicTitle] = useState('');

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    setError('');
    setStatusMessage('');
    if (!file) return;

    const lower = file.name.toLowerCase();
    const isAllowed = ALLOWED_EXTS.some((ext) => lower.endsWith(ext));
    if (!isAllowed) {
      setError('Unsupported format. Please select a PDF, PPTX, DOCX, or TXT file.');
      setSelectedFile(null);
      return;
    }

    if (file.size === 0) {
      setError('Selected file is empty.');
      setSelectedFile(null);
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setError('File exceeds the 50 MB maximum size limit.');
      setSelectedFile(null);
      return;
    }

    setSelectedFile(file);
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please choose a PDF, PPTX, DOCX, or TXT file first.');
      return;
    }

    setIsUploading(true);
    setError('');
    setStatusMessage('Extracting text, generating topics, and indexing embeddings in ChromaDB...');
    try {
      const result = await uploadDocument(selectedFile);
      onDocumentUploaded(result);
      setSelectedFile(null);
      setStatusMessage(
        `Processed "${result.filename}" (${result.chunk_count} chunks indexed, ${
          result.topics?.length ?? 0
        } topics extracted).`
      );
    } catch (err) {
      setStatusMessage('');
      setError(err.message || 'Failed to upload and process document.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDelete = async (e, doc) => {
    e.stopPropagation();
    if (deletingId) return;
    setDeletingId(doc.document_id);
    setError('');
    try {
      await deleteDocument(doc.document_id);
      onDocumentDeleted?.(doc.document_id);
      setStatusMessage(`Deleted "${doc.filename}" and its vector embeddings.`);
    } catch (err) {
      setError(err.message || 'Failed to delete document.');
    } finally {
      setDeletingId('');
    }
  };

  return (
    <div className="space-y-6">
      {/* Upload Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
        <h2 className="text-xl font-bold text-[#0a192f] dark:text-white">
          Upload Study Document
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Upload a PDF, PPTX, DOCX, or TXT file. ExamMind AI will extract text,
          index it in ChromaDB for RAG, and identify key topics and subtopics.
        </p>

        <form onSubmit={handleUpload} className="mt-5 space-y-4">
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-8 text-center transition hover:border-blue-500 hover:bg-blue-50/40 dark:border-[#1d3557] dark:bg-[#0a192f]/60 dark:hover:border-blue-400 dark:hover:bg-[#0a192f]">
            <UploadCloud className="h-10 w-10 text-[#0a192f] dark:text-blue-300" />
            <span className="mt-3 text-sm font-semibold text-[#0a192f] dark:text-white">
              {selectedFile
                ? selectedFile.name
                : 'Click to select a PDF, PPTX, DOCX, or TXT file'}
            </span>
            <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {selectedFile
                ? `${(selectedFile.size / 1024 / 1024).toFixed(2)} MB`
                : 'Supports PDF, PPTX, DOCX, and TXT up to 50 MB'}
            </span>
            <input
              type="file"
              accept=".pdf,.pptx,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>

          {statusMessage && !error && (
            <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-[#0a192f] dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-blue-200">
              {isUploading ? (
                <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              )}
              <span>{statusMessage}</span>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3">
            <button
              type="submit"
              disabled={!selectedFile || isUploading}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0a192f] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#112240] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {isUploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Processing Document...
                </>
              ) : (
                <>
                  <UploadCloud className="h-4 w-4" />
                  Upload & Extract Topics
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Uploaded Documents List */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-[#0a192f] dark:text-white">
            Uploaded Documents ({documents.length})
          </h3>
        </div>

        {documents.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
            No documents uploaded yet. Upload a PDF, PPTX, DOCX, or TXT file above to get started.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {documents.map((doc) => {
              const isSelected = activeDocument?.document_id === doc.document_id;
              const isDeleting = deletingId === doc.document_id;
              const fileType = (doc.file_type || 'pdf').toUpperCase();

              return (
                <div
                  key={doc.document_id}
                  onClick={() => onSelectDocument(doc)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') onSelectDocument(doc);
                  }}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 text-left transition ${
                    isSelected
                      ? 'border-[#0a192f] bg-blue-50/70 ring-1 ring-[#0a192f] dark:border-blue-400 dark:bg-[#1d3557] dark:ring-blue-400'
                      : 'border-slate-200 bg-white hover:border-blue-300 dark:border-[#1d3557] dark:bg-[#0a192f]/60 dark:hover:border-blue-400/60'
                  }`}
                >
                  <FileText className="mt-0.5 h-5 w-5 shrink-0 text-[#0a192f] dark:text-blue-300" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-[#0a192f] dark:text-white">
                        {doc.filename}
                      </p>
                      <span className="shrink-0 rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold text-[#0a192f] dark:bg-[#0a192f] dark:text-blue-200">
                        {fileType}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {getUnitLabel(doc.file_type, doc.page_count)} •{' '}
                      {doc.topics?.length ?? 0} topics • {doc.chunk_count ?? 0} chunks
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {isSelected && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-700 dark:text-blue-300" />
                    )}
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={(e) => handleDelete(e, doc)}
                      title={`Delete ${doc.filename}`}
                      aria-label={`Delete ${doc.filename}`}
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-950/60 dark:hover:text-red-300"
                    >
                      {isDeleting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Extracted Topics & Text Preview for Active Document */}
      {activeDocument && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-[#1d3557] dark:bg-[#112240]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-[#0a192f] dark:text-white">
                Extracted Topics — {activeDocument.filename}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Select any topic below to choose Start Learning (optional) or Skip to MCQ Test.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onNavigateTab('mcq')}
                className="rounded-lg bg-[#0a192f] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#112240] dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                Practice MCQs
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('chat')}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0a192f] hover:bg-slate-50 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-100 dark:hover:bg-[#1d3557]"
              >
                Ask AI Tutor
              </button>
            </div>
          </div>

          {selectedTopicTitle && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-3 dark:border-[#1d3557] dark:bg-[#0a192f]">
              <div className="text-xs sm:text-sm">
                <span className="font-semibold text-[#0a192f] dark:text-white">
                  Selected Topic:{' '}
                </span>
                <span className="text-blue-700 dark:text-blue-300">{selectedTopicTitle}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onNavigateTab('teach', selectedTopicTitle)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0a192f] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#112240] dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  <GraduationCap className="h-3.5 w-3.5" />
                  Start Learning
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('mcq', selectedTopicTitle)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0a192f] transition hover:bg-slate-50 dark:border-[#1d3557] dark:bg-[#112240] dark:text-slate-100 dark:hover:bg-[#1d3557]"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                  Skip
                </button>
              </div>
            </div>
          )}

          {activeDocument.topics && activeDocument.topics.length > 0 ? (
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              {activeDocument.topics.map((topicObj, idx) => {
                const isTopicSelected = selectedTopicTitle === topicObj.title;
                return (
                  <button
                    key={`${topicObj.title}-${idx}`}
                    type="button"
                    onClick={() => setSelectedTopicTitle(topicObj.title)}
                    className={`rounded-xl border p-4 text-left transition ${
                      isTopicSelected
                        ? 'border-[#0a192f] bg-blue-50/70 ring-1 ring-[#0a192f] dark:border-blue-400 dark:bg-[#1d3557] dark:ring-blue-400'
                        : 'border-slate-200 bg-slate-50/70 hover:border-blue-400 hover:bg-blue-50/40 dark:border-[#1d3557] dark:bg-[#0a192f]/60 dark:hover:border-blue-400'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold text-[#0a192f] dark:text-white">
                      <BookOpen className="h-4 w-4 text-blue-700 dark:text-blue-300" />
                      <span>{topicObj.title}</span>
                    </div>
                    {topicObj.subtopics && topicObj.subtopics.length > 0 && (
                      <ul className="mt-2.5 list-disc space-y-1 pl-5 text-xs text-slate-600 dark:text-slate-300">
                        {topicObj.subtopics.map((sub, sIdx) => (
                          <li key={sIdx}>{sub}</li>
                        ))}
                      </ul>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
              No structured topics returned for this document yet.
            </p>
          )}

          {activeDocument.text_preview && (
            <div className="mt-6 border-t border-slate-200 pt-4 dark:border-[#1d3557]">
              <button
                type="button"
                onClick={() => setShowTextPreview((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0a192f] hover:underline dark:text-blue-300"
              >
                {showTextPreview ? (
                  <>
                    <ChevronUp className="h-4 w-4" /> Hide Extracted Text Preview
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-4 w-4" /> Show Extracted Text Preview
                  </>
                )}
              </button>
              {showTextPreview && (
                <pre className="mt-3 max-h-64 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-700 dark:border-[#1d3557] dark:bg-[#0a192f] dark:text-slate-200">
                  {activeDocument.text_preview}
                </pre>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
