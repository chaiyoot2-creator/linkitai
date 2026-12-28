import { deduplicateOverlappingIssues, detectLanguage } from '../offsets.js';
import { containsPIIPlaceholder } from '../privacy.js';
import type { CheckOptions, WritingIssue } from '../types.js';
import { runBilingualRules } from './bilingual-rules.js';
import { runEnglishRules } from './english-rules.js';
import { runThaiRules } from './thai-rules.js';

export function runLocalCheck(
  text: string,
  options: Pick<CheckOptions, 'language' | 'tone' | 'customDictionary'>,
): WritingIssue[] {
  if (!text.trim()) return [];

  const lang = options.language === 'auto' ? detectLanguage(text) : options.language;
  const collected: WritingIssue[] = [];

  if (lang === 'th' || lang === 'bilingual') {
    collected.push(...runThaiRules(text, options.tone));
  }
  if (lang === 'en' || lang === 'bilingual') {
    collected.push(...runEnglishRules(text));
  }
  if (lang === 'bilingual') {
    collected.push(...runBilingualRules(text));
  }

  const dict = new Set(
    (options.customDictionary ?? []).map((w) => w.trim().toLowerCase()).filter(Boolean),
  );

  const filtered = collected.filter((issue) => {
    if (containsPIIPlaceholder(issue.original)) return false;
    if (dict.has(issue.original.trim().toLowerCase())) return false;
    return true;
  });

  return deduplicateOverlappingIssues(filtered);
}
