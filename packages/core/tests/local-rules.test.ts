import { describe, expect, it } from 'vitest';
import { runLocalCheck } from '../src/local-rules/index.js';

describe('Stage 0 local rules (TH / EN / Bilingual)', () => {
  it('catches Thai spelling, คะ/ค่ะ register, double Sara E, loanwords, and ๆ spacing', () => {
    const text = 'สวัสดีคะ ช่วยอนุญาติให้ทีมอัพเดทเเบบนี้ด้วยนะค่ะ ขอบคุณมากๆ';
    const issues = runLocalCheck(text, { language: 'th', tone: 'business' });

    const originals = issues.map((i) => i.original);
    expect(originals).toContain('สวัสดีคะ');
    expect(originals).toContain('อนุญาติ');
    expect(originals).toContain('อัพเดท');
    expect(originals).toContain('\u0E40\u0E40');
    expect(originals).toContain('นะค่ะ');
    expect(originals).toContain('กๆ');

    // Exact UTF-16 slice alignment check
    for (const issue of issues) {
      expect(text.slice(issue.start, issue.end)).toBe(issue.original);
    }
  });

  it('catches informal คับ only in formal/business/academic tones', () => {
    const text = 'รับทราบแล้วคับ';
    const casualIssues = runLocalCheck(text, { language: 'th', tone: 'casual' });
    expect(casualIssues.some((i) => i.original === 'คับ')).toBe(false);

    const formalIssues = runLocalCheck(text, { language: 'th', tone: 'formal' });
    expect(formalIssues.some((i) => i.original === 'คับ' && i.replacements[0] === 'ครับ')).toBe(true);
  });

  it('catches English typos, duplicate words, a/an, and punctuation spacing', () => {
    const text = 'This is teh the  best way to recieve a apple , right?';
    const issues = runLocalCheck(text, { language: 'en', tone: 'neutral' });
    const originals = issues.map((i) => i.original);

    expect(originals).toContain('teh');
    expect(originals).toContain('a apple');
    expect(originals).toContain(' ,');
    expect(originals).toContain('  ');

    const dupText = 'I think that that is correct.';
    const dupIssues = runLocalCheck(dupText, { language: 'en', tone: 'neutral' });
    expect(dupIssues.some((i) => i.original === 'that that' && i.replacements[0] === 'that')).toBe(true);
  });

  it('does not flag valid Thai words or custom dictionary entries', () => {
    const text = 'บังคับใช้กฎหมายตามมาตรฐานและอัพเดทระบบ';
    const issues = runLocalCheck(text, {
      language: 'th',
      tone: 'formal',
      customDictionary: ['อัพเดท'],
    });
    expect(issues.some((i) => i.original === 'คับ')).toBe(false);
    expect(issues.some((i) => i.original === 'อัพเดท')).toBe(false);
  });

  it('suggests spacing between Thai and English in bilingual mode', () => {
    const text = 'กรุณาส่งเอกสารReportภายในวันนี้';
    const issues = runLocalCheck(text, { language: 'bilingual', tone: 'business' });
    expect(issues.some((i) => i.category === 'bilingual')).toBe(true);
  });
});
