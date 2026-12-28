import { PROVIDER_DEFAULTS, type ProviderConfig } from '../types.js';

interface ChatCompletionResponse {
  choices?: Array<{
    message?: { content?: string };
  }>;
  error?: { message?: string };
}

interface OllamaTagsResponse {
  models?: Array<{ name?: string; model?: string }>;
}

function getOllamaOrigin(baseUrl?: string): string {
  const raw = (baseUrl || PROVIDER_DEFAULTS.ollama.baseUrl).trim().replace(/\/+$/, '');
  return raw.replace(/\/v1$/i, '');
}

/**
 * Discovers models currently installed in the local Ollama instance via GET /api/tags.
 */
export async function listOllamaModels(baseUrl?: string): Promise<string[]> {
  const origin = getOllamaOrigin(baseUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch(`${origin}/api/tags`, {
      method: 'GET',
      signal: controller.signal,
    });

    if (res.status === 403) {
      throw new Error(
        'Ollama ปฏิเสธการเชื่อมต่อ (HTTP 403) — กรุณา Reload ส่วนขยาย หรือตั้งค่า OLLAMA_ORIGINS=*',
      );
    }
    if (!res.ok) {
      throw new Error(`ไม่สามารถดึงรายชื่อโมเดลจาก Ollama ได้ (HTTP ${res.status})`);
    }

    const data = (await res.json()) as OllamaTagsResponse;
    const names = (data.models ?? [])
      .map((m) => (m.name || m.model || '').trim())
      .filter(Boolean);
    return Array.from(new Set(names));
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Ollama')) {
      throw err;
    }
    throw new Error(
      `เชื่อมต่อ Ollama ไม่ได้ (${origin}) — กรุณาเปิด Ollama (รัน ollama serve)`,
    );
  } finally {
    clearTimeout(timeout);
  }
}

function formatProviderError(
  config: ProviderConfig,
  baseUrl: string,
  model: string,
  status: number | null,
  rawMessage?: string,
): Error {
  if (config.provider === 'ollama') {
    if (status === 404) {
      return new Error(
        `ไม่พบโมเดล "${model}" ใน Ollama — กรุณากด 'ดึงโมเดลจาก Ollama' เพื่อเลือกโมเดลที่ติดตั้งไว้`,
      );
    }
    if (status === 403) {
      return new Error(
        'Ollama ปฏิเสธการเชื่อมต่อ (HTTP 403) — กรุณา Reload ส่วนขยาย หรือตั้งค่า OLLAMA_ORIGINS=*',
      );
    }
    if (status === null) {
      const msg = (rawMessage ?? '').toLowerCase();
      if (msg.includes('abort')) {
        return new Error(
          `Ollama ตอบกลับช้าเกินเวลาที่กำหนด (${model}) — ลองรอให้โมเดลโหลดเสร็จแล้วกดทดสอบอีกครั้ง`,
        );
      }
      return new Error(
        `เชื่อมต่อ Ollama ไม่ได้ (${baseUrl}) — กรุณาเปิด Ollama (รัน ollama serve)`,
      );
    }
  }

  const label = PROVIDER_DEFAULTS[config.provider].label;
  return new Error(
    rawMessage || (status !== null ? `${label} HTTP ${status}` : `${label} network error`),
  );
}

export async function callOpenAICompatJson(
  config: ProviderConfig,
  systemPrompt: string,
  userText: string,
): Promise<string> {
  const defaults = PROVIDER_DEFAULTS[config.provider];
  const baseUrl = (config.baseUrl || defaults.baseUrl).replace(/\/+$/, '');
  const model = config.model.trim() || defaults.defaultModel;
  const apiKey = config.apiKey.trim();

  if (defaults.requiresKey && !apiKey) {
    throw new Error(`Missing API key for ${defaults.label}.`);
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  if (config.provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://likit-ai.local';
    headers['X-Title'] = 'Likit AI';
  }

  const defaultTimeout = config.provider === 'ollama' ? 60000 : 20000;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs ?? defaultTimeout);

  const sendRequest = async (includeResponseFormat: boolean) => {
    const body: Record<string, unknown> = {
      model,
      temperature: 0.1,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userText },
      ],
    };
    if (includeResponseFormat) {
      body.response_format = { type: 'json_object' };
    }
    return fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify(body),
    });
  };

  try {
    let res: Response;
    try {
      res = await sendRequest(true);
      // Some Ollama builds/models reject response_format with HTTP 400; retry once without it.
      if (res.status === 400 && config.provider === 'ollama') {
        res = await sendRequest(false);
      }
    } catch (networkErr) {
      const msg = networkErr instanceof Error ? networkErr.message : String(networkErr);
      throw formatProviderError(config, baseUrl, model, null, msg);
    }

    let data: ChatCompletionResponse = {};
    try {
      data = (await res.json()) as ChatCompletionResponse;
    } catch {
      // Non-JSON error body handled below via HTTP status
    }

    if (!res.ok) {
      throw formatProviderError(config, baseUrl, model, res.status, data.error?.message);
    }

    const text = data.choices?.[0]?.message?.content;
    if (!text) {
      throw new Error(`${defaults.label} returned an empty response.`);
    }
    return text;
  } finally {
    clearTimeout(timeout);
  }
}
