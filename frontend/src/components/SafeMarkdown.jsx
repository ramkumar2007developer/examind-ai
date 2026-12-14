import { parseInlineTokens } from '../utils/lessonParser';

const LINK_OR_URL_RE = /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>()]+)/g;

function renderTextWithLinks(text, keyPrefix) {
  const parts = [];
  let lastIdx = 0;
  let match;
  LINK_OR_URL_RE.lastIndex = 0;

  while ((match = LINK_OR_URL_RE.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(
        <span key={`${keyPrefix}-t-${lastIdx}`}>{text.slice(lastIdx, match.index)}</span>
      );
    }
    const raw = match[0];
    const mdMatch = raw.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    const label = mdMatch ? mdMatch[1] : raw;
    const href = mdMatch ? mdMatch[2] : raw.replace(/[.,;!?]+$/, '');
    const trailing = !mdMatch && raw.length > href.length ? raw.slice(href.length) : '';

    parts.push(
      <a
        key={`${keyPrefix}-a-${match.index}`}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-blue-700 underline hover:text-blue-900 dark:text-blue-300 dark:hover:text-blue-200"
      >
        {label}
      </a>
    );
    if (trailing) {
      parts.push(<span key={`${keyPrefix}-p-${match.index}`}>{trailing}</span>);
    }
    lastIdx = LINK_OR_URL_RE.lastIndex;
  }

  if (lastIdx < text.length) {
    parts.push(<span key={`${keyPrefix}-t-${lastIdx}`}>{text.slice(lastIdx)}</span>);
  }
  return parts.length > 0 ? parts : text;
}

export function InlineFormattedText({ text }) {
  const tokens = parseInlineTokens(text || '');
  return (
    <>
      {tokens.map((tok, idx) => {
        if (tok.type === 'bold') {
          return (
            <strong key={idx} className="font-semibold text-[#0a192f] dark:text-white">
              {renderTextWithLinks(tok.value, `b-${idx}`)}
            </strong>
          );
        }
        if (tok.type === 'code') {
          return (
            <code
              key={idx}
              className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-xs text-[#0a192f] dark:bg-[#1d3557] dark:text-blue-200"
            >
              {tok.value}
            </code>
          );
        }
        return <span key={idx}>{renderTextWithLinks(tok.value, `s-${idx}`)}</span>;
      })}
    </>
  );
}

/**
 * Safe pure-React Markdown renderer (no raw HTML injection).
 */
export default function SafeMarkdown({ content }) {
  const lines = (content || '').split(/\r?\n/);

  return (
    <div className="space-y-2 text-sm leading-relaxed">
      {lines.map((raw, idx) => {
        const line = raw.trim();
        if (!line) return null;
        if (/^[-*_]{3,}$/.test(line)) {
          return <hr key={idx} className="my-2 border-slate-200 dark:border-[#1d3557]" />;
        }
        const heading = line.match(/^#{1,6}\s+(.+)$/);
        if (heading) {
          return (
            <h4
              key={idx}
              className="pt-1 text-sm font-bold text-[#0a192f] dark:text-blue-200"
            >
              <InlineFormattedText text={heading[1]} />
            </h4>
          );
        }
        const bullet = line.match(/^[-*•]\s+(.+)$/);
        if (bullet) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-2">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0a192f] dark:bg-blue-400" />
              <span>
                <InlineFormattedText text={bullet[1]} />
              </span>
            </div>
          );
        }
        return (
          <p key={idx}>
            <InlineFormattedText text={line} />
          </p>
        );
      })}
    </div>
  );
}
