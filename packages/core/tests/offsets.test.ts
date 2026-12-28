import { describe, expect, it } from 'vitest';
import {
  anchorSubstring,
  deduplicateOverlappingIssues,
  detectLanguage,
  graphemeToUtf16Index,
  segmentGraphemes,
  segmentThaiWords,
  splitSentences,
  utf16ToGraphemeIndex,
} from '../src/offsets.js';
import type { WritingIssue } from '../src/types.js';

describe('offsets & Thai segmentation', () => {
  it('detects th, en, and bilingual text accurately', () => {
    expect(detectLanguage('สวัสดีครับ ยินดีต้อนรับสู่ระบบ')).toBe('th');
    expect(detectLanguage('Hello world, this is a simple test.')).toBe('en');
    expect(detectLanguage('กรุณาตรวจสอบ API Endpoint สำหรับโปรเจกต์นี้ด้วยนะครับ')).toBe('bilingual');
  });

  it('handles UTF-16 vs Thai grapheme clusters properly', () => {
    // "ปี่" has 3 UTF-16 code units (ป + ี + ่) but 1 grapheme cluster
    const word = 'ปี่';
    expect(word.length).toBe(3);
    expect(segmentGraphemes(word).length).toBe(1);

    // Leading vowel "เ" + "ก" stays as 2 grapheme clusters
    const leading = 'เก';
    expect(segmentGraphemes(leading).length).toBe(2);

    const sample = 'ปี่ไทย';
    expect(utf16ToGraphemeIndex(sample, 3)).toBe(1);
    expect(graphemeToUtf16Index(sample, 1)).toBe(3);
  });

  it('segments Thai words with exact UTF-16 bounds', () => {
    const text = 'ผมกินผัดกะเพราอร่อยมาก';
    const words = segmentThaiWords(text).filter((w) => w.isWordLike);
    expect(words.length).toBeGreaterThanOrEqual(4);
    for (const w of words) {
      expect(text.slice(w.index, w.end)).toBe(w.segment);
    }
  });

  it('splits mixed English/Thai sentences', () => {
    const text = 'First sentence. Second sentence!\nบรรทัดที่สามภาษาไทย';
    const spans = splitSentences(text);
    expect(spans.map((s) => s.text)).toEqual([
      'First sentence.',
      'Second sentence!',
      'บรรทัดที่สามภาษาไทย',
    ]);
  });

  it('anchors repeated LLM substrings using context', () => {
    const text = 'Please review the draft. Also update the draft tomorrow.';
    const span = anchorSubstring(text, 'the draft', 'update the draft tomorrow');
    expect(span).not.toBeNull();
    expect(text.slice(span!.start, span!.end)).toBe('the draft');
    expect(span!.start).toBeGreaterThan(25);
  });

  it('deduplicates overlapping issues preferring higher severity and local rules', () => {
    const base = {
      replacements: ['ok'],
      category: 'grammar' as const,
      ruleId: 'r',
      titleTh: 't',
      titleEn: 't',
      explanationTh: 'e',
      explanationEn: 'e',
    };
    const issues: WritingIssue[] = [
      { ...base, id: 'ai-sug', start: 0, end: 5, original: 'hello', severity: 'suggestion', source: 'ai' },
      { ...base, id: 'local-err', start: 0, end: 5, original: 'hello', severity: 'error', source: 'local' },
      { ...base, id: 'other', start: 6, end: 11, original: 'world', severity: 'warning', source: 'ai' },
    ];
    const result = deduplicateOverlappingIssues(issues);
    expect(result.map((i) => i.id)).toEqual(['local-err', 'other']);
  });
});
