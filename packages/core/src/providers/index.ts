import { hashCacheKey, SentenceLRUCache } from '../cache.js';
import { runLocalCheck } from '../local-rules/index.js';
import { anchorSubstring, deduplicateOverlappingIssues, detectLanguage } from '../offsets.js';
import { containsPIIPlaceholder, maskPII, restorePII } from '../privacy.js';
import {
  PROVIDER_DEFAULTS,
  type CheckOptions,
  type CheckResult,
  type IssueCategory,
  type IssueSeverity,
  type LanguageMode,
  type ProviderConfig,
  type ProviderTestResult,
  type RewriteResult,
  type ToneProfile,
  type WritingIssue,
} from '../types.js';
import { callGeminiJson } from './gemini.js';
import { callOpenAICompatJson, listOllamaModels } from './openai-compat.js';

export { listOllamaModels };
import {
  buildCheckSystemPrompt,
  buildRewriteSystemPrompt,
  parseJsonObject,
  type RawAiIssue,
} from './prompts.js';

const VALID_CATEGORIES = new Set<IssueCategory>([
  'spelling',
  'grammar',
  'register',
  'loanword',
  'punctuation',
  'style',
  'clarity',
  'bilingual',
]);

const VALID_SEVERITIES = new Set<IssueSeverity>(['error', 'warning', 'suggestion']);

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export function isProviderReady(config?: ProviderConfig): config is ProviderConfig {
  if (!config) return false;
  const defaults = PROVIDER_DEFAULTS[config.provider];
  if (!defaults) return false;
  if (defaults.requiresKey && !config.apiKey.trim()) return false;
  return true;
}

async function callProviderJson(
  config: ProviderConfig,
  systemPrompt: string,
  userText: string,
): Promise<string> {
  if (config.provider === 'gemini') {
    return callGeminiJson(config, systemPrompt, userText);
  }
  return callOpenAICompatJson(config, systemPrompt, userText);
}

function normalizeAiIssues(
  rawIssues: RawAiIssue[],
  sourceText: string,
  piiMap: Map<string, string>,
  customDict: Set<string>,
): WritingIssue[] {
  const mapped: WritingIssue[] = [];

  for (let i = 0; i < rawIssues.length; i++) {
    const raw = rawIssues[i];
    if (!raw || typeof raw.original !== 'string' || typeof raw.replacement !== 'string') {
      continue;
    }
    if (!raw.original || raw.original === raw.replacement) continue;
    if (containsPIIPlaceholder(raw.original) || containsPIIPlaceholder(raw.replacement)) {
      continue;
    }
    if (customDict.has(raw.original.trim().toLowerCase())) continue;

    const restoredOriginal = restorePII(raw.original, piiMap);
    const restoredReplacement = restorePII(raw.replacement, piiMap);
    const restoredContext = raw.context ? restorePII(raw.context, piiMap) : undefined;

    const span = anchorSubstring(sourceText, restoredOriginal, restoredContext);
    if (!span) continue;

    const category: IssueCategory = VALID_CATEGORIES.has(raw.category as IssueCategory)
      ? (raw.category as IssueCategory)
      : 'style';
    const severity: IssueSeverity = VALID_SEVERITIES.has(raw.severity as IssueSeverity)
      ? (raw.severity as IssueSeverity)
      : 'suggestion';

    mapped.push({
      id: `ai-${i}:${span.start}:${span.end}`,
      start: span.start,
      end: span.end,
      original: sourceText.slice(span.start, span.end),
      replacements: [restoredReplacement],
      category,
      severity,
      source: 'ai',
      ruleId: `ai-${category}`,
      titleTh: raw.titleTh || 'ข้อเสนอแนะจาก AI',
      titleEn: raw.titleEn || 'AI suggestion',
      explanationTh: raw.explanationTh || 'AI แนะนำปรับข้อความเพื่อความเป็นธรรมชาติและชัดเจนยิ่งขึ้น',
      explanationEn: raw.explanationEn || 'AI suggested improving clarity or tone.',
    });
  }

  return mapped;
}

/**
 * Full hybrid checking pipeline:
 * Stage 0 local rules (<10ms, offline) + LRU Cache + PII Masking + Stage 2 BYOK AI.
 * Gracefully degrades to Stage 0 local issues if the AI provider fails or is offline.
 */
export async function checkText(
  text: string,
  options: CheckOptions,
  cache?: SentenceLRUCache<WritingIssue[]>,
): Promise<CheckResult> {
  const started = nowMs();
  const detectedLanguage = detectLanguage(text);

  if (!text.trim()) {
    return {
      issues: [],
      detectedLanguage,
      latencyMs: Math.round(nowMs() - started),
      usedAi: false,
      cacheHit: false,
      piiMaskedCount: 0,
    };
  }

  const localIssues = runLocalCheck(text, options);
  const wantAi = options.mode === 'hybrid' && isProviderReady(options.providerConfig);

  if (!wantAi) {
    return {
      issues: localIssues,
      detectedLanguage,
      latencyMs: Math.round(nowMs() - started),
      usedAi: false,
      cacheHit: false,
      piiMaskedCount: 0,
    };
  }

  const config = options.providerConfig!;
  const pii = options.piiMasking
    ? maskPII(text)
    : { maskedText: text, map: new Map<string, string>(), count: 0 };

  const dictSet = new Set(
    (options.customDictionary ?? []).map((w) => w.trim().toLowerCase()).filter(Boolean),
  );

  const cacheKey = hashCacheKey([
    config.provider,
    config.model,
    options.language,
    options.tone,
    options.piiMasking ? 'pii:1' : 'pii:0',
    pii.maskedText,
  ]);

  const cachedAi = cache?.get(cacheKey);
  if (cachedAi) {
    const filteredCached = cachedAi.filter(
      (issue) => !dictSet.has(issue.original.trim().toLowerCase()),
    );
    return {
      issues: deduplicateOverlappingIssues([...localIssues, ...filteredCached]),
      detectedLanguage,
      latencyMs: Math.round(nowMs() - started),
      usedAi: true,
      cacheHit: true,
      piiMaskedCount: pii.count,
    };
  }

  try {
    const systemPrompt = buildCheckSystemPrompt(options.language, options.tone);
    const rawJson = await callProviderJson(config, systemPrompt, pii.maskedText);
    const parsed = parseJsonObject(rawJson);
    const rawList = Array.isArray(parsed.issues) ? (parsed.issues as RawAiIssue[]) : [];
    const aiIssues = normalizeAiIssues(rawList, text, pii.map, dictSet);

    cache?.set(cacheKey, aiIssues);

    return {
      issues: deduplicateOverlappingIssues([...localIssues, ...aiIssues]),
      detectedLanguage,
      latencyMs: Math.round(nowMs() - started),
      usedAi: true,
      cacheHit: false,
      piiMaskedCount: pii.count,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown AI provider error';
    return {
      issues: localIssues,
      detectedLanguage,
      latencyMs: Math.round(nowMs() - started),
      usedAi: false,
      cacheHit: false,
      piiMaskedCount: pii.count,
      aiError: message,
    };
  }
}

export async function rewriteText(
  text: string,
  tone: ToneProfile,
  language: LanguageMode,
  piiMasking: boolean,
  providerConfig: ProviderConfig,
): Promise<RewriteResult> {
  const started = nowMs();
  if (!isProviderReady(providerConfig)) {
    throw new Error('กรุณาตั้งค่า API Key หรือเชื่อมต่อ Ollama ในหน้าตั้งค่าก่อนใช้งาน AI Rewrite');
  }

  const pii = piiMasking
    ? maskPII(text)
    : { maskedText: text, map: new Map<string, string>(), count: 0 };

  const systemPrompt = buildRewriteSystemPrompt(language, tone);
  const rawJson = await callProviderJson(providerConfig, systemPrompt, pii.maskedText);
  const parsed = parseJsonObject(rawJson);
  const rewrittenRaw = typeof parsed.rewritten === 'string' ? parsed.rewritten : text;

  return {
    rewritten: restorePII(rewrittenRaw, pii.map),
    notesTh: typeof parsed.notesTh === 'string' ? parsed.notesTh : 'ปรับเรียบเรียงข้อความเรียบร้อยแล้ว',
    notesEn: typeof parsed.notesEn === 'string' ? parsed.notesEn : 'Rewritten for requested tone.',
    latencyMs: Math.round(nowMs() - started),
    piiMaskedCount: pii.count,
  };
}

export async function testProviderConnection(
  providerConfig: ProviderConfig,
): Promise<ProviderTestResult> {
  const started = nowMs();
  const model = providerConfig.model.trim() || PROVIDER_DEFAULTS[providerConfig.provider].defaultModel;

  const defaultTestTimeout = providerConfig.provider === 'ollama' ? 45000 : 10000;
  try {
    const raw = await callProviderJson(
      { ...providerConfig, timeoutMs: providerConfig.timeoutMs ?? defaultTestTimeout },
      'Respond ONLY with JSON: {"ok":true}',
      'ping',
    );
    parseJsonObject(raw);
    return {
      ok: true,
      latencyMs: Math.round(nowMs() - started),
      model,
      message: `เชื่อมต่อสำเร็จ (${Math.round(nowMs() - started)} ms)`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Math.round(nowMs() - started),
      model,
      message: err instanceof Error ? err.message : 'เชื่อมต่อไม่สำเร็จ',
    };
  }
}
