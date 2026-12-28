import type { LanguageMode, ToneProfile } from '../types.js';

export interface RawAiIssue {
  original: string;
  replacement: string;
  context?: string;
  category?: string;
  severity?: string;
  titleTh?: string;
  titleEn?: string;
  explanationTh?: string;
  explanationEn?: string;
}

const TONE_LABELS: Record<ToneProfile, string> = {
  neutral: 'neutral, natural, and clear',
  formal: 'formal and polite (Thai: ภาษาราชการ/สุภาพมาก ใช้ครับ/ค่ะ เหมาะสม)',
  business: 'concise professional business (Thai: ภาษาธุรกิจมืออาชีพ ชัดเจน สุภาพ)',
  casual: 'friendly and natural casual',
  academic: 'academic, objective, and precise (Thai: ภาษาวิชาการ)',
};

export function buildCheckSystemPrompt(language: LanguageMode, tone: ToneProfile): string {
  return [
    'You are Likit AI, a precise bilingual Thai and English (TH↔EN) writing editor.',
    `Target language mode: ${language}. Target tone/register: ${TONE_LABELS[tone]}.`,
    'Analyze the user text for genuine grammar, spelling, Thai polite particles (คะ/ค่ะ), Royal Institute loanword style, awkward code-switching, clarity, and tone issues.',
    'STRICT RULES:',
    '1. Do NOT flag text that is already correct or stylistically fine.',
    '2. NEVER alter or flag any privacy placeholder matching [[PII_...]] — leave them verbatim.',
    '3. Every "original" MUST be an exact character-for-character substring of the input text.',
    '4. Return ONLY valid JSON with shape: {"issues":[{...}]}. Maximum 12 highest-impact issues.',
    'Each issue object must contain:',
    '  "original": exact substring,',
    '  "replacement": corrected substring,',
    '  "context": short surrounding snippet (optional, for disambiguation),',
    '  "category": one of "spelling"|"grammar"|"register"|"loanword"|"punctuation"|"style"|"clarity"|"bilingual",',
    '  "severity": one of "error"|"warning"|"suggestion",',
    '  "titleTh": short Thai title,',
    '  "titleEn": short English title,',
    '  "explanationTh": concise Thai explanation,',
    '  "explanationEn": concise English explanation.',
    'If no issues exist, return {"issues":[]}.',
  ].join('\n');
}

export function buildRewriteSystemPrompt(language: LanguageMode, tone: ToneProfile): string {
  return [
    'You are Likit AI, an expert bilingual Thai and English (TH↔EN) editor.',
    `Rewrite the user text in the requested tone: ${TONE_LABELS[tone]}. Language mode: ${language}.`,
    'Preserve the original meaning, facts, formatting, and line breaks.',
    'NEVER modify or drop any privacy placeholder matching [[PII_...]] — keep them verbatim.',
    'Return ONLY valid JSON with shape:',
    '{"rewritten":"...","notesTh":"สรุปสั้นๆ 1 ประโยคว่าปรับอะไรบ้าง","notesEn":"One short sentence summarizing edits."}',
  ].join('\n');
}

/**
 * Extracts and parses JSON even if a model wraps it in ```json ... ``` fences.
 */
export function parseJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;

  try {
    const parsed: unknown = JSON.parse(candidate);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      const parsed: unknown = JSON.parse(candidate.slice(start, end + 1));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    }
  }

  throw new Error('AI response was not valid JSON.');
}
