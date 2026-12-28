import { describe, expect, it, vi } from 'vitest';
import { ContentEditableAdapter } from '../src/content/adapters/contenteditable.js';
import { isEligibleElement } from '../src/content/adapters/eligibility.js';
import { TextAreaAdapter } from '../src/content/adapters/textarea.js';
import { computePillPosition, ShadowOverlayHost } from '../src/content/overlay/shadow-host.js';

describe('field eligibility', () => {
  it('excludes password, hidden, cc fields, and opt-out attributes', () => {
    const pw = document.createElement('input');
    pw.type = 'password';
    expect(isEligibleElement(pw)).toBe(false);

    const cc = document.createElement('input');
    cc.type = 'text';
    cc.setAttribute('autocomplete', 'cc-number');
    expect(isEligibleElement(cc)).toBe(false);

    const optedOut = document.createElement('textarea');
    optedOut.dataset.likit = 'false';
    expect(isEligibleElement(optedOut)).toBe(false);

    const grammOut = document.createElement('textarea');
    grammOut.dataset.gramm = 'false';
    expect(isEligibleElement(grammOut)).toBe(false);

    const ok = document.createElement('textarea');
    expect(isEligibleElement(ok)).toBe(true);
  });
});

describe('TextAreaAdapter', () => {
  it('replaces range using native setter and fires input/change events', () => {
    const ta = document.createElement('textarea');
    ta.value = 'สวัสดีคะ for teh test';
    document.body.appendChild(ta);

    const onInput = vi.fn();
    const onChange = vi.fn();
    ta.addEventListener('input', onInput);
    ta.addEventListener('change', onChange);

    const adapter = new TextAreaAdapter(ta);
    const start = ta.value.indexOf('สวัสดีคะ');
    expect(adapter.replaceRange(start, start + 'สวัสดีคะ'.length, 'สวัสดีค่ะ')).toBe(true);
    expect(ta.value).toBe('สวัสดีค่ะ for teh test');
    expect(onInput).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledTimes(1);

    adapter.destroy();
    ta.remove();
  });
});

describe('ContentEditableAdapter', () => {
  it('reads multi-block text and replaces a substring cleanly', () => {
    const editor = document.createElement('div');
    editor.contentEditable = 'true';
    editor.innerHTML = '<p>ขอบคุณคะสำหรับข้อมูล</p><p>Please check teh draft.</p>';
    document.body.appendChild(editor);

    const adapter = new ContentEditableAdapter(editor);
    const text = adapter.getText();
    expect(text).toContain('ขอบคุณคะสำหรับข้อมูล');
    expect(text).toContain('Please check teh draft.');

    const idx = text.indexOf('ขอบคุณคะ');
    expect(adapter.replaceRange(idx, idx + 'ขอบคุณคะ'.length, 'ขอบคุณค่ะ')).toBe(true);
    expect(adapter.getText()).toContain('ขอบคุณค่ะสำหรับข้อมูล');

    adapter.destroy();
    editor.remove();
  });
});

describe('ShadowOverlayHost', () => {
  it('mounts isolated shadow DOM and calls onAccept from popover', () => {
    const ta = document.createElement('textarea');
    ta.value = 'นะค่ะ';
    document.body.appendChild(ta);

    // Mock bounding rects since jsdom has no layout engine
    vi.spyOn(ta, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 20, 300, 120));

    const adapter = new TextAreaAdapter(ta);
    vi.spyOn(adapter, 'getRectsForRange').mockReturnValue([new DOMRect(24, 24, 48, 18)]);

    const onAccept = vi.fn();
    const overlay = new ShadowOverlayHost({
      onAccept,
      onIgnore: vi.fn(),
      onAddToDictionary: vi.fn(),
      onRewrite: vi.fn(),
    });

    overlay.attach(adapter);
    overlay.update({
      issues: [
        {
          id: 'th-ka-kha-na:0:5',
          start: 0,
          end: 5,
          original: 'นะค่ะ',
          replacements: ['นะคะ'],
          category: 'register',
          severity: 'error',
          source: 'local',
          ruleId: 'th-ka-kha-na',
          titleTh: 'ใช้ คะ/ค่ะ ไม่ถูกต้อง',
          titleEn: 'Incorrect particle',
          explanationTh: 'หลัง นะ ต้องใช้ คะ',
          explanationEn: 'Use คะ after นะ',
        },
      ],
      busy: false,
      mode: 'local-only',
      tone: 'business',
    });

    const host = document.querySelector('likit-overlay');
    expect(host?.shadowRoot).not.toBeNull();

    const underline = host!.shadowRoot!.querySelector('.likit-underline') as HTMLElement;
    expect(underline).not.toBeNull();
    underline.click();

    const acceptBtn = host!.shadowRoot!.querySelector('.likit-btn') as HTMLButtonElement;
    expect(acceptBtn.textContent).toBe('นะคะ');
    acceptBtn.click();

    expect(onAccept).toHaveBeenCalledTimes(1);
    expect(onAccept.mock.calls[0]?.[1]).toBe('นะคะ');

    overlay.destroy();
    adapter.destroy();
    ta.remove();
  });

  it('shows warning pill "Likit !" instead of green checkmark when hybrid AI fails', () => {
    const ta = document.createElement('textarea');
    ta.value = 'I think so.';
    document.body.appendChild(ta);
    vi.spyOn(ta, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 10, 300, 100));

    const adapter = new TextAreaAdapter(ta);
    const overlay = new ShadowOverlayHost({
      onAccept: vi.fn(),
      onIgnore: vi.fn(),
      onAddToDictionary: vi.fn(),
      onRewrite: vi.fn(),
    });

    overlay.attach(adapter);
    overlay.update({
      issues: [],
      busy: false,
      mode: 'hybrid',
      tone: 'business',
      aiError: 'เชื่อมต่อ Ollama ไม่ได้',
    });

    const host = document.querySelector('likit-overlay');
    const pill = host!.shadowRoot!.querySelector('.likit-pill') as HTMLButtonElement;
    expect(pill.textContent).toBe('Likit !');
    expect(pill.title).toContain('เชื่อมต่อ Ollama ไม่ได้');

    overlay.destroy();
    adapter.destroy();
    ta.remove();
  });
});

describe('computePillPosition', () => {
  const pill = { width: 72, height: 22 };
  const viewport = { width: 1200, height: 800 };

  it('places outside-right for a centered compact input box without overlapping text', () => {
    const field = { top: 600, right: 900, bottom: 680, left: 200, width: 700, height: 80 };
    const pos = computePillPosition(field, pill, viewport);
    expect(pos.placement).toBe('outside-right');
    expect(pos.left).toBe(908);
    expect(pos.left).toBeGreaterThan(field.right);
    expect(pos.top).toBe(658);
  });

  it('falls back to outside-top when right edge is tight', () => {
    const field = { top: 600, right: 1195, bottom: 680, left: 100, width: 1095, height: 80 };
    const pos = computePillPosition(field, pill, viewport);
    expect(pos.placement).toBe('outside-top');
    expect(pos.top).toBe(570);
    expect(pos.top + pill.height).toBeLessThan(field.top);
  });

  it('falls back to outside-bottom when right and top edges have no room', () => {
    const field = { top: 10, right: 1195, bottom: 120, left: 100, width: 1095, height: 110 };
    const pos = computePillPosition(field, pill, viewport);
    expect(pos.placement).toBe('outside-bottom');
    expect(pos.top).toBe(128);
    expect(pos.top).toBeGreaterThan(field.bottom);
  });

  it('respects manualOffset clamped within viewport bounds', () => {
    const field = { top: 200, right: 900, bottom: 300, left: 200, width: 700, height: 100 };
    const pos = computePillPosition(field, pill, viewport, { dx: 500, dy: 900 });
    expect(pos.placement).toBe('manual');
    expect(pos.left).toBe(1200 - 72 - 8);
    expect(pos.top).toBe(800 - 22 - 8);
  });
});
