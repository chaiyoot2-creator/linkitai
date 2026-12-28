export type IssueCategory =
  | 'spelling'
  | 'grammar'
  | 'register'
  | 'loanword'
  | 'punctuation'
  | 'style'
  | 'clarity'
  | 'bilingual';

export type IssueSeverity = 'error' | 'warning' | 'suggestion';

export type IssueSource = 'local' | 'ai';

export type LanguageMode = 'auto' | 'th' | 'en' | 'bilingual';

export type DetectedLanguage = 'th' | 'en' | 'bilingual';

export type ToneProfile =
  | 'neutral'
  | 'formal'
  | 'business'
  | 'casual'
  | 'academic';

export type ProviderId = 'gemini' | 'openai' | 'openrouter' | 'ollama';

export interface WritingIssue {
  id: string;
  /** UTF-16 code unit start index (inclusive) matching JS DOM Range / textarea offsets. */
  start: number;
  /** UTF-16 code unit end index (exclusive). */
  end: number;
  original: string;
  replacements: string[];
  category: IssueCategory;
  severity: IssueSeverity;
  source: IssueSource;
  ruleId: string;
  titleTh: string;
  titleEn: string;
  explanationTh: string;
  explanationEn: string;
}

export interface ProviderConfig {
  provider: ProviderId;
  apiKey: string;
  model: string;
  baseUrl?: string;
  timeoutMs?: number;
}

export interface CheckOptions {
  language: LanguageMode;
  tone: ToneProfile;
  mode: 'local-only' | 'hybrid';
  piiMasking: boolean;
  customDictionary?: string[];
  providerConfig?: ProviderConfig;
}

export interface CheckResult {
  issues: WritingIssue[];
  detectedLanguage: DetectedLanguage;
  latencyMs: number;
  usedAi: boolean;
  cacheHit: boolean;
  piiMaskedCount: number;
  aiError?: string;
}

export interface RewriteResult {
  rewritten: string;
  notesTh: string;
  notesEn: string;
  latencyMs: number;
  piiMaskedCount: number;
}

export interface ProviderTestResult {
  ok: boolean;
  latencyMs: number;
  model: string;
  message: string;
}

export interface ProviderDefaults {
  label: string;
  baseUrl: string;
  defaultModel: string;
  requiresKey: boolean;
  suggestedModels: string[];
}

export const PROVIDER_DEFAULTS: Record<ProviderId, ProviderDefaults> = {
  gemini: {
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash-lite',
    requiresKey: true,
    suggestedModels: ['gemini-2.5-flash-lite', 'gemini-2.5-flash'],
  },
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4.1-mini',
    requiresKey: true,
    suggestedModels: ['gpt-4.1-mini', 'gpt-4o-mini'],
  },
  openrouter: {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'google/gemini-2.5-flash-lite',
    requiresKey: true,
    suggestedModels: [
      'google/gemini-2.5-flash-lite',
      'openai/gpt-4.1-mini',
      'anthropic/claude-3.5-haiku',
    ],
  },
  ollama: {
    label: 'Ollama (Local)',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: 'qwen2.5:7b',
    requiresKey: false,
    suggestedModels: ['qwen2.5:7b', 'llama3.2:3b', 'scb10x/llama3.2-typhoon2-3b-instruct'],
  },
};
