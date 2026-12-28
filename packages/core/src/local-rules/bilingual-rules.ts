import type { WritingIssue } from '../types.js';

/**
 * Checks subtle Thai <-> English code-switching readability issues without
 * being noisy. Never mutates placeholders like [[PII_EMAIL_1]].
 */
export function runBilingualRules(text: string): WritingIssue[] {
  const issues: WritingIssue[] = [];
  let match: RegExpExecArray | null;

  // 1. Thai character directly glued before an English word (>= 3 letters)
  const thBeforeEnRe = /([\u0E01-\u0E2E\u0E30-\u0E4E])([A-Za-z]{3,})/g;
  while ((match = thBeforeEnRe.exec(text)) !== null) {
    const start = match.index;
    const end = match.index + match[0].length;
    // Skip if right inside a PII placeholder
    const context = text.slice(Math.max(0, start - 6), Math.min(text.length, end + 6));
    if (context.includes('[[PII_')) continue;

    issues.push({
      id: `bi-space-th-en:${start}:${end}`,
      start,
      end,
      original: match[0],
      replacements: [`${match[1]} ${match[2]}`],
      category: 'bilingual',
      severity: 'suggestion',
      source: 'local',
      ruleId: 'bi-space-th-en',
      titleTh: 'ควรเว้นวรรคระหว่างภาษาไทยและอังกฤษ',
      titleEn: 'Space between Thai and English',
      explanationTh: 'การเว้นวรรคระหว่างคำไทยกับคำอังกฤษช่วยให้อ่านง่ายขึ้นและลดปัญหาการตัดคำ',
      explanationEn: 'Add a space between Thai and English text for better readability.',
    });
  }

  // 2. English word (>= 3 letters) directly glued before a Thai character
  const enBeforeThRe = /([A-Za-z]{3,})([\u0E01-\u0E2E\u0E40-\u0E44])/g;
  while ((match = enBeforeThRe.exec(text)) !== null) {
    const start = match.index;
    const end = match.index + match[0].length;
    const context = text.slice(Math.max(0, start - 6), Math.min(text.length, end + 6));
    if (context.includes('[[PII_')) continue;

    issues.push({
      id: `bi-space-en-th:${start}:${end}`,
      start,
      end,
      original: match[0],
      replacements: [`${match[1]} ${match[2]}`],
      category: 'bilingual',
      severity: 'suggestion',
      source: 'local',
      ruleId: 'bi-space-en-th',
      titleTh: 'ควรเว้นวรรคระหว่างภาษาอังกฤษและไทย',
      titleEn: 'Space between English and Thai',
      explanationTh: 'การเว้นวรรคหลังคำอังกฤษก่อนขึ้นคำไทยช่วยให้อ่านง่ายขึ้น',
      explanationEn: 'Add a space between English and Thai text for better readability.',
    });
  }

  return issues;
}
