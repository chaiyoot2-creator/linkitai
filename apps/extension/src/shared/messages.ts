import type {
  CheckResult,
  ProviderConfig,
  ProviderTestResult,
  RewriteResult,
  ToneProfile,
} from '@likit/core';
import type { ExtensionSettings, PublicSettings } from './storage.js';
import type { UpdateStatus } from './updater.js';

export type ExtensionMessage =
  | { type: 'CHECK_TEXT'; text: string }
  | { type: 'REWRITE_TEXT'; text: string; tone?: ToneProfile }
  | { type: 'TEST_PROVIDER'; config: ProviderConfig }
  | { type: 'LIST_OLLAMA_MODELS'; baseUrl?: string }
  | { type: 'GET_PUBLIC_SETTINGS' }
  | { type: 'GET_SETTINGS' }
  | { type: 'SAVE_SETTINGS'; settings: Partial<ExtensionSettings> }
  | { type: 'ADD_TO_DICTIONARY'; word: string }
  | { type: 'TOGGLE_DOMAIN'; domain: string; disabled: boolean }
  | { type: 'UPDATE_BADGE'; count: number }
  | { type: 'GET_UPDATE_STATUS' }
  | { type: 'CHECK_UPDATES_NOW' };

export interface MessageResponseMap {
  CHECK_TEXT: CheckResult;
  REWRITE_TEXT: RewriteResult;
  TEST_PROVIDER: ProviderTestResult;
  LIST_OLLAMA_MODELS: { models: string[] };
  GET_PUBLIC_SETTINGS: PublicSettings;
  GET_SETTINGS: ExtensionSettings;
  SAVE_SETTINGS: ExtensionSettings;
  ADD_TO_DICTIONARY: PublicSettings;
  TOGGLE_DOMAIN: PublicSettings;
  UPDATE_BADGE: { ok: true };
  GET_UPDATE_STATUS: UpdateStatus;
  CHECK_UPDATES_NOW: UpdateStatus;
}

export async function sendBgMessage<M extends ExtensionMessage>(
  msg: M,
): Promise<{ ok: true; data: MessageResponseMap[M['type']] } | { ok: false; error: string }> {
  try {
    const res = (await chrome.runtime.sendMessage(msg)) as
      | { ok: true; data: MessageResponseMap[M['type']] }
      | { ok: false; error: string }
      | undefined;
    if (!res) return { ok: false, error: 'No response from background service worker.' };
    return res;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Extension messaging error.',
    };
  }
}
