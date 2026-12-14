const SECTION_CANONICAL = [
  { key: 'definition', match: /simple\s+definition|definition/i, label: 'Simple Definition' },
  { key: 'steps', match: /step[- ]by[- ]step|explanation/i, label: 'Step-by-Step Explanation' },
  { key: 'examples', match: /practical\s+examples|examples/i, label: 'Practical Examples' },
  { key: 'terms', match: /difficult\s+terms|key\s+terms|terminology/i, label: 'Difficult Terms' },
  { key: 'questions', match: /quick\s+check|interactive\s+questions|questions/i, label: 'Quick Check Questions' },
];

/**
 * Remove Markdown syntax and technical chunk references for natural TTS speech.
 */
export function stripMarkdownForSpeech(raw) {
  if (!raw) return '';
  return raw
    .replace(/\[(?:Page|Slide|Chunk)[^\]]*\]/gi, '')
    .replace(/\(Chunk\s+\d+\)/gi, '')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^[-*_]{3,}$/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .trim();
}

/**
 * Split a paragraph or list item into clean sentences while preserving formatting markers.
 */
export function splitIntoSentences(text) {
  const cleaned = text.trim();
  if (!cleaned) return [];
  // Split at sentence-ending punctuation followed by whitespace (avoid breaking numbered list "1. "), supporting English & Tamil starts
  const parts = cleaned.split(/(?<!\b\d)(?<=[.!?])\s+(?=[A-Z0-9\u0B80-\u0BFF*"'`([])/);
  return parts.map((p) => p.trim()).filter(Boolean);
}

/**
 * Parse inline bold/code tokens safely into React-friendly segments (no HTML injection).
 */
export function parseInlineTokens(text) {
  const tokens = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIdx = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ type: 'text', value: text.slice(lastIdx, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push({ type: 'bold', value: raw.slice(2, -2) });
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ type: 'code', value: raw.slice(1, -1) });
    }
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIdx) });
  }
  return tokens;
}

function normalizeSectionHeading(rawHeading) {
  const clean = rawHeading
    .replace(/^#{1,6}\s*/, '')
    .replace(/^\d+\.\s*/, '')
    .replace(/\*\*/g, '')
    .replace(/:\s*$/, '')
    .trim();

  const found = SECTION_CANONICAL.find((s) => s.match.test(clean));
  return {
    id: found ? found.key : clean.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    title: found ? found.label : clean,
  };
}

/**
 * Parse a generated lesson string into structured sections, blocks, and flat playable sentences.
 */
export function parseLesson(markdownText) {
  const lines = (markdownText || '').split(/\r?\n/);
  const sections = [];
  let currentSection = null;
  let sentenceCounter = 0;

  const ensureSection = (title = 'Overview', id = 'overview') => {
    if (!currentSection) {
      currentSection = { id, title, blocks: [] };
      sections.push(currentSection);
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i].trim();
    if (!rawLine || /^[-*_]{3,}$/.test(rawLine)) {
      continue;
    }

    // Detect Markdown heading (### 1. Simple Definition) or top-level numbered section (1. **Simple Definition**: ...)
    const mdHeadingMatch = rawLine.match(/^#{1,6}\s+(.+)$/);
    const numberedSectionMatch = rawLine.match(
      /^(\d+)\.\s+\*\*([^*]+)\*\*\s*:?\s*(.*)$/
    );

    if (mdHeadingMatch) {
      const norm = normalizeSectionHeading(mdHeadingMatch[1]);
      currentSection = { id: norm.id, title: norm.title, blocks: [] };
      sections.push(currentSection);
      continue;
    }

    if (
      numberedSectionMatch &&
      SECTION_CANONICAL.some((c) => c.match.test(numberedSectionMatch[2]))
    ) {
      const norm = normalizeSectionHeading(numberedSectionMatch[2]);
      currentSection = { id: norm.id, title: norm.title, blocks: [] };
      sections.push(currentSection);

      const trailing = numberedSectionMatch[3]?.trim();
      if (trailing) {
        const sents = splitIntoSentences(trailing).map((s) => ({
          index: sentenceCounter++,
          sectionId: currentSection.id,
          rawText: s,
          speechText: stripMarkdownForSpeech(s),
        }));
        currentSection.blocks.push({ kind: 'paragraph', sentences: sents });
      }
      continue;
    }

    ensureSection();

    const bulletMatch = rawLine.match(/^[-*•]\s+(.+)$/);
    const orderedMatch = rawLine.match(/^(\d+)\.\s+(.+)$/);

    if (bulletMatch || orderedMatch) {
      const itemText = bulletMatch ? bulletMatch[1] : orderedMatch[2];
      const prefix = orderedMatch ? `${orderedMatch[1]}. ` : '';
      const sents = splitIntoSentences(itemText).map((s, idx) => ({
        index: sentenceCounter++,
        sectionId: currentSection.id,
        rawText: idx === 0 ? `${prefix}${s}` : s,
        speechText: stripMarkdownForSpeech(s),
      }));
      currentSection.blocks.push({
        kind: orderedMatch ? 'ordered' : 'bullet',
        sentences: sents,
      });
    } else {
      const sents = splitIntoSentences(rawLine).map((s) => ({
        index: sentenceCounter++,
        sectionId: currentSection.id,
        rawText: s,
        speechText: stripMarkdownForSpeech(s),
      }));
      currentSection.blocks.push({ kind: 'paragraph', sentences: sents });
    }
  }

  const allSentences = [];
  for (const sec of sections) {
    let firstIdx = null;
    for (const blk of sec.blocks) {
      for (const s of blk.sentences) {
        if (firstIdx === null) firstIdx = s.index;
        allSentences.push(s);
      }
    }
    sec.startSentenceIndex = firstIdx ?? 0;
  }

  return { sections, allSentences };
}
