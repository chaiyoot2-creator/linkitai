import {
  PROVIDER_DEFAULTS,
  type LanguageMode,
  type ProviderConfig,
  type ProviderId,
  type ToneProfile,
} from '@likit/core';

export interface ExtensionSettings {
  enabled: boolean;
  mode: 'local-only' | 'hybrid';
  language: LanguageMode;
  tone: ToneProfile;
  piiMasking: boolean;
  provider: ProviderId;
  providerConfigs: Record<ProviderId, ProviderConfig>;
  customDictionary: string[];
  disabledDomains: string[];
}

export const STORAGE_KEY = 'likit_settings_v1';

export const DEFAULT_SETTINGS: ExtensionSettings = {
  enabled: true,
  mode: 'local-only',
  language: 'auto',
  tone: 'business',
  piiMasking: true,
  provider: 'gemini',
  providerConfigs: {
    gemini: {
      provider: 'gemini',
      apiKey: '',
      model: PROVIDER_DEFAULTS.gemini.defaultModel,
      baseUrl: PROVIDER_DEFAULTS.gemini.baseUrl,
    },
    openai: {
      provider: 'openai',
      apiKey: '',
      model: PROVIDER_DEFAULTS.openai.defaultModel,
      baseUrl: PROVIDER_DEFAULTS.openai.baseUrl,
    },
    openrouter: {
      provider: 'openrouter',
      apiKey: '',
      model: PROVIDER_DEFAULTS.openrouter.defaultModel,
      baseUrl: PROVIDER_DEFAULTS.openrouter.baseUrl,
    },
    ollama: {
      provider: 'ollama',
      apiKey: '',
      model: PROVIDER_DEFAULTS.ollama.defaultModel,
      baseUrl: PROVIDER_DEFAULTS.ollama.baseUrl,
    },
  },
  customDictionary: [],
  disabledDomains: [],
};

export interface PublicSettings {
  enabled: boolean;
  mode: 'local-only' | 'hybrid';
  language: LanguageMode;
  tone: ToneProfile;
  piiMasking: boolean;
  provider: ProviderId;
  model: string;
  aiConfigured: boolean;
  customDictionary: string[];
  disabledDomains: string[];
}

export function mergeSettings(raw?: Partial<ExtensionSettings> | null): ExtensionSettings {
  if (!raw) return structuredClone(DEFAULT_SETTINGS);
  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    providerConfigs: {
      gemini: { ...DEFAULT_SETTINGS.providerConfigs.gemini, ...raw.providerConfigs?.gemini },
      openai: { ...DEFAULT_SETTINGS.providerConfigs.openai, ...raw.providerConfigs?.openai },
      openrouter: {
        ...DEFAULT_SETTINGS.providerConfigs.openrouter,
        ...raw.providerConfigs?.openrouter,
      },
      ollama: { ...DEFAULT_SETTINGS.providerConfigs.ollama, ...raw.providerConfigs?.ollama },
    },
    customDictionary: Array.isArray(raw.customDictionary) ? raw.customDictionary : [],
    disabledDomains: Array.isArray(raw.disabledDomains) ? raw.disabledDomains : [],
  };
}

export function toPublicSettings(settings: ExtensionSettings): PublicSettings {
  const activeConfig = settings.providerConfigs[settings.provider];
  const requiresKey = PROVIDER_DEFAULTS[settings.provider].requiresKey;
  const aiConfigured = !requiresKey || activeConfig.apiKey.trim().length > 0;

  return {
    enabled: settings.enabled,
    mode: settings.mode,
    language: settings.language,
    tone: settings.tone,
    piiMasking: settings.piiMasking,
    provider: settings.provider,
    model: activeConfig.model,
    aiConfigured,
    customDictionary: settings.customDictionary,
    disabledDomains: settings.disabledDomains,
  };
}

export async function loadSettings(): Promise<ExtensionSettings> {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  return mergeSettings(result[STORAGE_KEY] as Partial<ExtensionSettings> | undefined);
}

export async function saveSettings(
  partial: Partial<ExtensionSettings>,
): Promise<ExtensionSettings> {
  const current = await loadSettings();
  const next = mergeSettings({
    ...current,
    ...partial,
    providerConfigs: partial.providerConfigs
      ? {
          gemini: { ...current.providerConfigs.gemini, ...partial.providerConfigs.gemini },
          openai: { ...current.providerConfigs.openai, ...partial.providerConfigs.openai },
          openrouter: {
            ...current.providerConfigs.openrouter,
            ...partial.providerConfigs.openrouter,
          },
          ollama: { ...current.providerConfigs.ollama, ...partial.providerConfigs.ollama },
        }
      : current.providerConfigs,
  });
  await chrome.storage.local.set({ [STORAGE_KEY]: next });
  return next;
}
