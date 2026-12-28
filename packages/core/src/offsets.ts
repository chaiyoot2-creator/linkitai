import type { DetectedLanguage, IssueSeverity, WritingIssue } from './types.js';

export interface WordSegment {
  segment: string;
  index: number;
  end: number;
  isWordLike: boolean;
}

export interface SentenceSpan {
  text: string;
  start: number;
  end: number;
}

const THAI_CHAR_RE = /[\u0E00-\u0E7F]/g;
const LATIN_CHAR_RE = /[A-Za-z]/g;

const graphemeSegmenter = new Intl.Segmenter('th', { granularity: 'grapheme' });
const wordSegmenter = new Intl.Segmenter('th', { granularity: 'word' });

export function detectLanguage(text: string): DetectedLanguage {
  const thaiCount = text.match(THAI_CHAR_RE)?.length ?? 0;
  const latinCount = text.match(LATIN_CHAR_RE)?.length ?? 0;
  const total = thaiCount + latinCount;

  if (total === 0) return 'en';
  const thaiRatio = thaiCount / total;
  const latinRatio = latinCount / total;

  if (thaiRatio >= 0.15 && latinRatio >= 0.15) return 'bilingual';
  return thaiCount >= latinCount ? 'th' : 'en';
}

export function segmentGraphemes(text: string): Array<{ segment: string; index: number }> {
  const result: Array<{ segment: string; index: number }> = [];
  for (const part of graphemeSegmenter.segment(text)) {
    result.push({ segment: part.segment, index: part.index });
  }
  return result;
}

export function utf16ToGraphemeIndex(text: string, utf16Index: number): number {
  const clamped = Math.max(0, Math.min(utf16Index, text.length));
  let count = 0;
  for (const part of graphemeSegmenter.segment(text)) {
    if (part.index >= clamped) break;
    count++;
  }
  return count;
}

export function graphemeToUtf16Index(text: string, graphemeIndex: number): number {
  if (graphemeIndex <= 0) return 0;
  let count = 0;
  for (const part of graphemeSegmenter.segment(text)) {
    if (count === graphemeIndex) return part.index;
    count++;
  }
  return text.length;
}

export function segmentThaiWords(text: string): WordSegment[] {
  const segments: WordSegment[] = [];
  for (const part of wordSegmenter.segment(text)) {
    segments.push({
      segment: part.segment,
      index: part.index,
      end: part.index + part.segment.length,
      isWordLike: Boolean(part.isWordLike),
    });
  }
  return segments;
}

/**
 * Splits text into sentence/clause spans suitable for caching and LLM batching.
 * Handles English punctuation (. ! ?) as well as Thai newlines/clauses.
 */
export function splitSentences(text: string): SentenceSpan[] {
  const spans: SentenceSpan[] = [];
  const regex = /[^\n.!?]+(?:[.!?]+["')\]]*|\n+|$)/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const raw = match[0];
    if (raw.length === 0) break;

    const leadingWs = raw.match(/^\s*/)?.[0].length ?? 0;
    const trailingWs = raw.match(/\s*$/)?.[0].length ?? 0;
    const trimmedStart = match.index + leadingWs;
    const trimmedEnd = match.index + raw.length - trailingWs;

    if (trimmedEnd > trimmedStart) {
      spans.push({
        text: text.slice(trimmedStart, trimmedEnd),
        start: trimmedStart,
        end: trimmedEnd,
      });
    }
  }

  return spans;
}

/**
 * Deterministically anchors an LLM-returned substring back to exact UTF-16
 * offsets in the source text. Avoids trusting hallucinated integer indices.
 */
export function anchorSubstring(
  text: string,
  target: string,
  context?: string,
  searchFrom = 0,
): { start: number; end: number } | null {
  if (!target) return null;

  const occurrences: number[] = [];
  let cursor = Math.max(0, searchFrom);
  while (cursor <= text.length - target.length) {
    const idx = text.indexOf(target, cursor);
    if (idx === -1) break;
    occurrences.push(idx);
    cursor = idx + 1;
  }

  if (occurrences.length === 0) {
    // Fallback: search from start if searchFrom skipped the occurrence
    if (searchFrom > 0) {
      return anchorSubstring(text, target, context, 0);
    }
    return null;
  }

  if (occurrences.length === 1 || !context) {
    const start = occurrences[0]!;
    return { start, end: start + target.length };
  }

  // Disambiguate multiple occurrences using surrounding context snippet.
  const ctxIdx = text.indexOf(context);
  if (ctxIdx !== -1) {
    const inside = occurrences.find(
      (pos) => pos >= ctxIdx && pos + target.length <= ctxIdx + context.length,
    );
    if (inside !== undefined) {
      return { start: inside, end: inside + target.length };
    }
  }

  // Score by token overlap around each candidate occurrence.
  let bestPos = occurrences[0]!;
  let bestScore = -1;
  const ctxNorm = context.toLowerCase();

  for (const pos of occurrences) {
    const windowStart = Math.max(0, pos - 24);
    const windowEnd = Math.min(text.length, pos + target.length + 24);
    const windowText = text.slice(windowStart, windowEnd).toLowerCase();
    let score = 0;
    for (let i = 0; i < Math.min(ctxNorm.length, windowText.length); i++) {
      const ch = ctxNorm[i];
      if (ch && ch !== ' ' && windowText.includes(ch)) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      bestPos = pos;
    }
  }

  return { start: bestPos, end: bestPos + target.length };
}

const SEVERITY_RANK: Record<IssueSeverity, number> = {
  error: 3,
  warning: 2,
  suggestion: 1,
};

/**
 * Resolves overlapping issue spans deterministically.
 * Priority: higher severity -> local exact rules -> longer span -> earlier start.
 */
export function deduplicateOverlappingIssues(issues: WritingIssue[]): WritingIssue[] {
  const valid = issues.filter(
    (issue) =>
      issue.start >= 0 &&
      issue.end > issue.start &&
      issue.original.length === issue.end - issue.start,
  );

  const sortedByPriority = [...valid].sort((a, b) => {
    const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (sevDiff !== 0) return sevDiff;
    if (a.source !== b.source) return a.source === 'local' ? -1 : 1;
    const lenDiff = b.end - b.start - (a.end - a.start);
    if (lenDiff !== 0) return lenDiff;
    return a.start - b.start;
  });

  const accepted: WritingIssue[] = [];
  for (const candidate of sortedByPriority) {
    const overlaps = accepted.some(
      (existing) => candidate.start < existing.end && candidate.end > existing.start,
    );
    if (!overlaps) {
      accepted.push(candidate);
    }
  }

  return accepted.sort((a, b) => a.start - b.start || a.end - b.end);
}
