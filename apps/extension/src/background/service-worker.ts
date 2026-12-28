import {
  checkText,
  listOllamaModels,
  rewriteText,
  SentenceLRUCache,
  testProviderConnection,
  type WritingIssue,
} from '@likit/core';
import type { ExtensionMessage } from '../shared/messages.js';
import { loadSettings, saveSettings, toPublicSettings } from '../shared/storage.js';
import {
  checkForUpdates,
  loadCachedUpdateStatus,
  UPDATE_ALARM_NAME,
} from '../shared/updater.js';

const aiCache = new SentenceLRUCache<WritingIssue[]>(500, 15 * 60 * 1000);

function updateBadge(tabId: number | undefined, count: number): void {
  if (tabId === undefined) return;
  if (count <= 0) {
    void chrome.action.setBadgeText({ tabId, text: '' });
    return;
  }
  const text = count > 99 ? '99+' : String(count);
  void chrome.action.setBadgeText({ tabId, text });
  void chrome.action.setBadgeBackgroundColor({ tabId, color: '#0f766e' });
}

function ensureUpdateAlarm(): void {
  if (!chrome.alarms?.create) return;
  chrome.alarms.create(UPDATE_ALARM_NAME, {
    delayInMinutes: 1,
    periodInMinutes: 360, // check every 6 hours
  });
}

chrome.runtime.onInstalled.addListener(() => {
  void loadSettings().then((settings) => saveSettings(settings));
  ensureUpdateAlarm();
});

chrome.runtime.onStartup?.addListener(() => {
  ensureUpdateAlarm();
});

chrome.alarms?.onAlarm.addListener((alarm) => {
  if (alarm.name === UPDATE_ALARM_NAME) {
    void checkForUpdates(chrome.runtime.getManifest().version);
  }
});

chrome.runtime.onMessage.addListener((message: ExtensionMessage, sender, sendResponse) => {
  void (async () => {
    try {
      switch (message.type) {
        case 'GET_PUBLIC_SETTINGS': {
          const settings = await loadSettings();
          sendResponse({ ok: true, data: toPublicSettings(settings) });
          return;
        }
        case 'GET_SETTINGS': {
          const settings = await loadSettings();
          sendResponse({ ok: true, data: settings });
          return;
        }
        case 'SAVE_SETTINGS': {
          const next = await saveSettings(message.settings);
          // Clear cache when provider/model/privacy settings change
          aiCache.clear();
          sendResponse({ ok: true, data: next });
          return;
        }
        case 'ADD_TO_DICTIONARY': {
          const word = message.word.trim();
          const settings = await loadSettings();
          if (word && !settings.customDictionary.includes(word)) {
            const next = await saveSettings({
              customDictionary: [...settings.customDictionary, word],
            });
            sendResponse({ ok: true, data: toPublicSettings(next) });
            return;
          }
          sendResponse({ ok: true, data: toPublicSettings(settings) });
          return;
        }
        case 'TOGGLE_DOMAIN': {
          const domain = message.domain.trim().toLowerCase();
          const settings = await loadSettings();
          const set = new Set(settings.disabledDomains.map((d) => d.toLowerCase()));
          if (message.disabled) set.add(domain);
          else set.delete(domain);
          const next = await saveSettings({ disabledDomains: [...set] });
          sendResponse({ ok: true, data: toPublicSettings(next) });
          return;
        }
        case 'CHECK_TEXT': {
          const settings = await loadSettings();
          const result = await checkText(
            message.text,
            {
              language: settings.language,
              tone: settings.tone,
              mode: settings.mode,
              piiMasking: settings.piiMasking,
              customDictionary: settings.customDictionary,
              // API keys stay strictly inside Service Worker — never returned to content scripts
              providerConfig: settings.providerConfigs[settings.provider],
            },
            aiCache,
          );
          updateBadge(sender.tab?.id, result.issues.length);
          sendResponse({ ok: true, data: result });
          return;
        }
        case 'REWRITE_TEXT': {
          const settings = await loadSettings();
          const result = await rewriteText(
            message.text,
            message.tone ?? settings.tone,
            settings.language,
            settings.piiMasking,
            settings.providerConfigs[settings.provider],
          );
          sendResponse({ ok: true, data: result });
          return;
        }
        case 'TEST_PROVIDER': {
          const result = await testProviderConnection(message.config);
          sendResponse({ ok: true, data: result });
          return;
        }
        case 'LIST_OLLAMA_MODELS': {
          const models = await listOllamaModels(message.baseUrl);
          sendResponse({ ok: true, data: { models } });
          return;
        }
        case 'UPDATE_BADGE': {
          updateBadge(sender.tab?.id, message.count);
          sendResponse({ ok: true, data: { ok: true } });
          return;
        }
        case 'GET_UPDATE_STATUS': {
          const status = await loadCachedUpdateStatus(chrome.runtime.getManifest().version);
          sendResponse({ ok: true, data: status });
          return;
        }
        case 'CHECK_UPDATES_NOW': {
          const status = await checkForUpdates(chrome.runtime.getManifest().version);
          sendResponse({ ok: true, data: status });
          return;
        }
        default: {
          sendResponse({ ok: false, error: 'Unsupported message type.' });
        }
      }
    } catch (err) {
      sendResponse({
        ok: false,
        error: err instanceof Error ? err.message : 'Service worker error.',
      });
    }
  })();

  return true; // keep messaging channel open for async response
});
