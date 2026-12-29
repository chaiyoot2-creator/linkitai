import type { ToneProfile, WritingIssue } from '@likit/core';
import { sendBgMessage } from '../shared/messages.js';
import { STORAGE_KEY, type PublicSettings } from '../shared/storage.js';
import { ContentEditableAdapter } from './adapters/contenteditable.js';
import { isEligibleElement, type FieldAdapter } from './adapters/eligibility.js';
import { TextAreaAdapter } from './adapters/textarea.js';
import { ShadowOverlayHost } from './overlay/shadow-host.js';

let activeAdapter: FieldAdapter | null = null;
let overlay: ShadowOverlayHost | null = null;
let resizeObserver: ResizeObserver | null = null;
let debounceTimer: number | undefined;
let blurTimer: number | undefined;
let rafId: number | undefined;
let checkSeq = 0;
let ignoredKeys = new Set<string>();
let currentSettings: PublicSettings = {
  enabled: true,
  mode: 'local-only',
  language: 'auto',
  tone: 'business',
  piiMasking: true,
  provider: 'gemini',
  model: 'gemini-2.5-flash-lite',
  aiConfigured: false,
  customDictionary: [],
  disabledDomains: [],
};

function isDomainDisabled(): boolean {
  const host = window.location.hostname.toLowerCase();
  if (!host) return false;
  return currentSettings.disabledDomains.some((d) => d.toLowerCase() === host);
}

function makeAdapter(el: HTMLElement): FieldAdapter {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    return new TextAreaAdapter(el);
  }
  return new ContentEditableAdapter(el);
}

function ensureOverlay(): ShadowOverlayHost {
  if (overlay) return overlay;
  overlay = new ShadowOverlayHost({
    onAccept(issue: WritingIssue, replacement: string) {
      if (!activeAdapter) return;
      activeAdapter.replaceRange(issue.start, issue.end, replacement);
      scheduleCheck(40);
    },
    onIgnore(issue: WritingIssue) {
      ignoredKeys.add(`${issue.ruleId}:${issue.original}`);
      scheduleCheck(0);
    },
    onAddToDictionary(word: string) {
      void sendBgMessage({ type: 'ADD_TO_DICTIONARY', word }).then((res) => {
        if (res.ok) {
          currentSettings = res.data;
          scheduleCheck(0);
        }
      });
    },
    onRewrite(tone: ToneProfile) {
      if (!activeAdapter) return;
      const text = activeAdapter.getText();
      if (!text.trim()) return;
      overlay?.update({ busy: true, aiError: undefined });
      void sendBgMessage({ type: 'REWRITE_TEXT', text, tone }).then((res) => {
        if (!activeAdapter) return;
        if (res.ok) {
          activeAdapter.replaceAll(res.data.rewritten);
          overlay?.update({ busy: false, piiMaskedCount: res.data.piiMaskedCount });
          scheduleCheck(150);
        } else {
          overlay?.update({ busy: false, aiError: res.error });
        }
      });
    },
    onDisableDomain() {
      const host = window.location.hostname;
      if (!host) return;
      void sendBgMessage({ type: 'TOGGLE_DOMAIN', domain: host, disabled: true }).then((res) => {
        if (res.ok) {
          currentSettings = res.data;
          detachActive();
        }
      });
    },
  });
  return overlay;
}

async function runCheck(): Promise<void> {
  if (!activeAdapter || !currentSettings.enabled || isDomainDisabled()) return;

  const text = activeAdapter.getText();
  const seq = ++checkSeq;

  if (!text.trim()) {
    ensureOverlay().update({ issues: [], busy: false, piiMaskedCount: 0, aiError: undefined });
    void sendBgMessage({ type: 'UPDATE_BADGE', count: 0 });
    return;
  }

  ensureOverlay().update({
    busy: currentSettings.mode === 'hybrid',
    mode: currentSettings.mode,
    tone: currentSettings.tone,
  });

  const res = await sendBgMessage({ type: 'CHECK_TEXT', text });
  if (seq !== checkSeq || !activeAdapter) return;

  if (!res.ok) {
    ensureOverlay().update({ busy: false, aiError: res.error });
    return;
  }

  const visibleIssues = res.data.issues.filter(
    (issue) => !ignoredKeys.has(`${issue.ruleId}:${issue.original}`),
  );

  ensureOverlay().update({
    issues: visibleIssues,
    busy: false,
    usedAi: res.data.usedAi,
    cacheHit: res.data.cacheHit,
    piiMaskedCount: res.data.piiMaskedCount,
    aiError: res.data.aiError,
    mode: currentSettings.mode,
    tone: currentSettings.tone,
  });
}

function scheduleCheck(delayMs?: number): void {
  if (debounceTimer !== undefined) {
    window.clearTimeout(debounceTimer);
  }
  const wait = delayMs ?? (currentSettings.mode === 'hybrid' ? 450 : 120);
  debounceTimer = window.setTimeout(() => {
    void runCheck();
  }, wait);
}

function scheduleReposition(): void {
  if (rafId !== undefined) return;
  rafId = window.requestAnimationFrame(() => {
    rafId = undefined;
    overlay?.reposition();
  });
}

function detachActive(): void {
  if (debounceTimer !== undefined) {
    window.clearTimeout(debounceTimer);
    debounceTimer = undefined;
  }
  if (blurTimer !== undefined) {
    window.clearTimeout(blurTimer);
    blurTimer = undefined;
  }
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
  if (activeAdapter) {
    activeAdapter.element.removeEventListener('input', handleInput);
    activeAdapter.element.removeEventListener('compositionend', handleInput);
    activeAdapter.element.removeEventListener('paste', handleInput);
    activeAdapter.element.removeEventListener('scroll', scheduleReposition);
    activeAdapter.element.removeEventListener('focusout', handleFocusOut);
    activeAdapter.destroy();
    activeAdapter = null;
  }
  overlay?.detach();
}

function handleFocusOut(): void {
  if (blurTimer !== undefined) {
    window.clearTimeout(blurTimer);
  }
  blurTimer = window.setTimeout(() => {
    blurTimer = undefined;
    if (!activeAdapter) return;
    if (overlay?.isInteracting()) return;
    const focused = document.activeElement;
    if (focused instanceof HTMLElement) {
      if (focused === activeAdapter.element || activeAdapter.element.contains(focused)) return;
      if (focused.closest('likit-overlay')) return;
    }
    detachActive();
  }, 150);
}

function handleInput(): void {
  scheduleReposition();
  scheduleCheck();
}

function attachElement(el: HTMLElement): void {
  if (!currentSettings.enabled || isDomainDisabled()) {
    detachActive();
    return;
  }
  if (blurTimer !== undefined) {
    window.clearTimeout(blurTimer);
    blurTimer = undefined;
  }
  if (activeAdapter?.element === el) {
    scheduleReposition();
    return;
  }

  detachActive();
  ignoredKeys = new Set();
  activeAdapter = makeAdapter(el);
  el.addEventListener('input', handleInput);
  el.addEventListener('compositionend', handleInput);
  el.addEventListener('paste', handleInput);
  el.addEventListener('scroll', scheduleReposition, { passive: true });
  el.addEventListener('focusout', handleFocusOut);
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => scheduleReposition());
    resizeObserver.observe(el);
    if (el.parentElement && el.parentElement !== document.body) {
      resizeObserver.observe(el.parentElement);
    }
  }
  ensureOverlay().attach(activeAdapter);
  scheduleCheck(80);
}

function handleFocusIn(event: FocusEvent): void {
  const target = event.target;
  if (target instanceof HTMLElement && target.closest('likit-overlay')) return;
  if (isEligibleElement(target)) {
    attachElement(target);
  }
}

async function init(): Promise<void> {
  const res = await sendBgMessage({ type: 'GET_PUBLIC_SETTINGS' });
  if (res.ok) {
    currentSettings = res.data;
  }

  document.addEventListener('focusin', handleFocusIn, true);
  window.addEventListener('scroll', scheduleReposition, { capture: true, passive: true });
  window.addEventListener('resize', scheduleReposition, { passive: true });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || !changes[STORAGE_KEY]) return;
    void sendBgMessage({ type: 'GET_PUBLIC_SETTINGS' }).then((updated) => {
      if (!updated.ok) return;
      currentSettings = updated.data;
      if (!currentSettings.enabled || isDomainDisabled()) {
        detachActive();
      } else if (activeAdapter) {
        scheduleCheck(60);
      }
    });
  });

  if (isEligibleElement(document.activeElement)) {
    attachElement(document.activeElement);
  }
}

void init();
