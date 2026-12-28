import { afterEach, describe, expect, it, vi } from 'vitest';
import { SentenceLRUCache } from '../src/cache.js';
import { checkText, listOllamaModels, rewriteText } from '../src/providers/index.js';
import { parseJsonObject } from '../src/providers/prompts.js';
import type { WritingIssue } from '../src/types.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('BYOK AI providers & hybrid check pipeline', () => {
  it('parses fenced JSON cleanly', () => {
    const parsed = parseJsonObject('```json\n{"issues":[{"original":"a","replacement":"b"}]}\n```');
    expect(Array.isArray(parsed.issues)).toBe(true);
  });

  it('masks PII before calling Gemini, anchors AI issues, restores PII, and caches results', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      issues: [
                        {
                          original: 'make sure to checks',
                          replacement: 'make sure to check',
                          category: 'grammar',
                          severity: 'error',
                          titleTh: 'กริยาหลัง to ผิดรูป',
                          titleEn: 'Verb form after to',
                          explanationTh: 'หลัง to ต้องใช้กริยาช่อง 1',
                          explanationEn: 'Use base verb form after "to".',
                        },
                        {
                          original: '[[PII_EMAIL_1]]',
                          replacement: 'removed',
                          category: 'style',
                          severity: 'suggestion',
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const cache = new SentenceLRUCache<WritingIssue[]>(50);
    const text = 'Please make sure to checks alice@example.com for teh update.';

    const first = await checkText(
      text,
      {
        language: 'en',
        tone: 'business',
        mode: 'hybrid',
        piiMasking: true,
        providerConfig: {
          provider: 'gemini',
          apiKey: 'fake-key',
          model: 'gemini-2.5-flash-lite',
        },
      },
      cache,
    );

    expect(first.usedAi).toBe(true);
    expect(first.cacheHit).toBe(false);
    expect(first.piiMaskedCount).toBe(1);

    // Ensure raw email was NOT sent in outbound body
    const sentBody = String(fetchMock.mock.calls[0]?.[1]?.body ?? '');
    expect(sentBody).not.toContain('alice@example.com');
    expect(sentBody).toContain('[[PII_EMAIL_1]]');

    // Both local "teh" and AI "make sure to checks" should be present; PII issue dropped
    expect(first.issues.some((i) => i.original === 'teh' && i.source === 'local')).toBe(true);
    expect(first.issues.some((i) => i.original === 'make sure to checks' && i.source === 'ai')).toBe(true);
    expect(first.issues.some((i) => i.original.includes('PII_'))).toBe(false);

    // Second identical check hits cache without another fetch call
    const second = await checkText(
      text,
      {
        language: 'en',
        tone: 'business',
        mode: 'hybrid',
        piiMasking: true,
        providerConfig: {
          provider: 'gemini',
          apiKey: 'fake-key',
          model: 'gemini-2.5-flash-lite',
        },
      },
      cache,
    );
    expect(second.cacheHit).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('gracefully degrades to local issues when AI provider fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network down'));

    const res = await checkText('ขอบคุณคะ', {
      language: 'th',
      tone: 'formal',
      mode: 'hybrid',
      piiMasking: true,
      providerConfig: {
        provider: 'openai',
        apiKey: 'sk-test',
        model: 'gpt-4.1-mini',
      },
    });

    expect(res.usedAi).toBe(false);
    expect(res.aiError).toContain('Network down');
    expect(res.issues.some((i) => i.original === 'ขอบคุณคะ')).toBe(true);
  });

  it('rewrites text via OpenAI-compatible Ollama endpoint with PII restored', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  rewritten: 'กรุณาติดต่อ [[PII_EMAIL_1]] เพื่อดำเนินการต่อค่ะ',
                  notesTh: 'ปรับระดับภาษาให้สุภาพเป็นทางการ',
                  notesEn: 'Adjusted tone to formal polite Thai.',
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const out = await rewriteText(
      'ทักมาที่ bob@company.co.th นะค่ะ',
      'formal',
      'th',
      true,
      { provider: 'ollama', apiKey: '', model: 'qwen2.5:7b' },
    );

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe('http://localhost:11434/v1/chat/completions');
    expect(out.rewritten).toBe('กรุณาติดต่อ bob@company.co.th เพื่อดำเนินการต่อค่ะ');
    expect(out.piiMaskedCount).toBe(1);
  });

  it('lists installed Ollama models from /api/tags', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          models: [{ name: 'qwen2.5vl:3b' }, { name: 'qwen2.5vl:3b' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const models = await listOllamaModels('http://localhost:11434/v1');
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe('http://localhost:11434/api/tags');
    expect(models).toEqual(['qwen2.5vl:3b']);
  });

  it('returns actionable Thai errors for Ollama unreachable and 404 model not found', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const offlineRes = await checkText('Hello', {
      language: 'en',
      tone: 'neutral',
      mode: 'hybrid',
      piiMasking: true,
      providerConfig: { provider: 'ollama', apiKey: '', model: 'qwen2.5:7b' },
    });
    expect(offlineRes.aiError).toContain('ollama serve');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { message: 'model not found' } }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const missingModelRes = await checkText('Hello', {
      language: 'en',
      tone: 'neutral',
      mode: 'hybrid',
      piiMasking: true,
      providerConfig: { provider: 'ollama', apiKey: '', model: 'qwen2.5:7b' },
    });
    expect(missingModelRes.aiError).toContain('ไม่พบโมเดล');
    expect(missingModelRes.aiError).toContain('qwen2.5:7b');
  });
});
