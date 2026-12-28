import {
  maskPII,
  PROVIDER_DEFAULTS,
  type ProviderConfig,
  type ProviderId,
} from '@likit/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { sendBgMessage } from '../shared/messages.js';
import { DEFAULT_SETTINGS, type ExtensionSettings } from '../shared/storage.js';
import {
  GITHUB_RELEASES_URL,
  GITHUB_REPO,
  GITHUB_REPO_URL,
  UNIX_INSTALL_CMD,
  WINDOWS_AUTOUPDATE_CMD,
  WINDOWS_INSTALL_CMD,
  type UpdateStatus,
} from '../shared/updater.js';

const PROVIDERS: ProviderId[] = ['gemini', 'openai', 'openrouter', 'ollama'];

export function Options() {
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [showKey, setShowKey] = useState(false);
  const [savedBanner, setSavedBanner] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [newWord, setNewWord] = useState('');
  const [newDomain, setNewDomain] = useState('');
  const [ollamaModels, setOllamaModels] = useState<string[]>([]);
  const [ollamaLoading, setOllamaLoading] = useState(false);
  const [ollamaError, setOllamaError] = useState('');
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState('');
  const loadedRef = useRef(false);
  const skipNextAutoSaveRef = useRef(false);
  const saveTimerRef = useRef<number | undefined>(undefined);
  const bannerTimerRef = useRef<number | undefined>(undefined);
  const [piiSample, setPiiSample] = useState(
    'ติดต่อ somchai@company.co.th โทร 081-234-5678 บัตร 1-1007-00123-45-5 key=sk-proj-1234567890abcdefghijklmnop',
  );

  const fetchOllamaModels = async (baseUrl?: string) => {
    setOllamaLoading(true);
    setOllamaError('');
    const res = await sendBgMessage({ type: 'LIST_OLLAMA_MODELS', baseUrl });
    setOllamaLoading(false);
    if (res.ok) {
      setOllamaModels(res.data.models);
      if (res.data.models.length === 0) {
        setOllamaError('ไม่พบโมเดลที่ติดตั้งใน Ollama (รัน ollama pull qwen2.5:7b หรือโมเดลอื่น)');
      }
    } else {
      setOllamaModels([]);
      setOllamaError(res.error);
    }
  };

  const showBanner = (message: string, ms = 2500) => {
    setSavedBanner(message);
    if (bannerTimerRef.current !== undefined) {
      window.clearTimeout(bannerTimerRef.current);
    }
    if (ms > 0) {
      bannerTimerRef.current = window.setTimeout(() => setSavedBanner(''), ms);
    }
  };

  useEffect(() => {
    void sendBgMessage({ type: 'GET_SETTINGS' }).then((res) => {
      if (res.ok) {
        skipNextAutoSaveRef.current = true;
        loadedRef.current = true;
        setSettings(res.data);
        if (res.data.provider === 'ollama') {
          void fetchOllamaModels(res.data.providerConfigs.ollama.baseUrl);
        }
      }
    });
    void sendBgMessage({ type: 'GET_UPDATE_STATUS' }).then((res) => {
      if (res.ok) setUpdateStatus(res.data);
    });
    return () => {
      if (saveTimerRef.current !== undefined) window.clearTimeout(saveTimerRef.current);
      if (bannerTimerRef.current !== undefined) window.clearTimeout(bannerTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!loadedRef.current) return;
    if (skipNextAutoSaveRef.current) {
      skipNextAutoSaveRef.current = false;
      return;
    }
    if (saveTimerRef.current !== undefined) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = undefined;
      void sendBgMessage({ type: 'SAVE_SETTINGS', settings }).then((res) => {
        if (res.ok) {
          const label = PROVIDER_DEFAULTS[settings.provider].label;
          showBanner(`บันทึกอัตโนมัติแล้ว · กำลังใช้งาน ${label}`, 2200);
        }
      });
    }, 350);
  }, [settings]);

  const activeConfig = settings.providerConfigs[settings.provider];
  const activeDefaults = PROVIDER_DEFAULTS[settings.provider];

  const piiPreview = useMemo(() => maskPII(piiSample), [piiSample]);

  const updateProviderConfig = (patch: Partial<ProviderConfig>) => {
    setTestResult(null);
    setSettings((prev) => ({
      ...prev,
      providerConfigs: {
        ...prev.providerConfigs,
        [prev.provider]: {
          ...prev.providerConfigs[prev.provider],
          ...patch,
        },
      },
    }));
  };

  const handleSave = async (override?: Partial<ExtensionSettings>, customBanner?: string) => {
    if (saveTimerRef.current !== undefined) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = undefined;
    }
    const payload = override ? { ...settings, ...override } : settings;
    const res = await sendBgMessage({ type: 'SAVE_SETTINGS', settings: payload });
    if (res.ok) {
      skipNextAutoSaveRef.current = true;
      setSettings(res.data);
      const label = PROVIDER_DEFAULTS[res.data.provider].label;
      showBanner(
        customBanner ?? `บันทึกการตั้งค่าเรียบร้อย · กำลังใช้งาน ${label} (เก็บเฉพาะในเครื่องของคุณ)`,
        3000,
      );
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const res = await sendBgMessage({ type: 'TEST_PROVIDER', config: activeConfig });
    setTesting(false);
    if (res.ok) {
      setTestResult({ ok: res.data.ok, msg: res.data.message });
    } else {
      setTestResult({ ok: false, msg: res.error });
    }
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    const res = await sendBgMessage({ type: 'CHECK_UPDATES_NOW' });
    setCheckingUpdate(false);
    if (res.ok) {
      setUpdateStatus(res.data);
    }
  };

  const copyCommand = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedCmd(key);
      setTimeout(() => setCopiedCmd(''), 2000);
    } catch {
      setCopiedCmd('');
    }
  };

  const addWord = () => {
    const w = newWord.trim();
    if (!w || settings.customDictionary.includes(w)) return;
    setSettings((prev) => ({ ...prev, customDictionary: [...prev.customDictionary, w] }));
    setNewWord('');
  };

  const addDomain = () => {
    const d = newDomain.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0] ?? '';
    if (!d || settings.disabledDomains.includes(d)) return;
    setSettings((prev) => ({ ...prev, disabledDomains: [...prev.disabledDomains, d] }));
    setNewDomain('');
  };

  return (
    <div className="page">
      <header className="hero">
        <div className="hero-brand">
          <div className="logo">L</div>
          <div>
            <h1>Likit AI — การตั้งค่า</h1>
            <p>Local-First Thai ↔ English Writing Assistant · BYOK &amp; Privacy Shield</p>
          </div>
        </div>
        <button type="button" className="btn" onClick={() => void handleSave()}>
          บันทึกการตั้งค่า
        </button>
      </header>

      {savedBanner && <div className="badge ok">{savedBanner}</div>}

      <section className="card">
        <h2>1. AI Engine แบบ BYOK (Bring Your Own Key)</h2>
        <p className="card-sub">
          API Key ถูกเก็บไว้เฉพาะใน <code>chrome.storage.local</code> บนเครื่องนี้ และไม่ถูกส่งไปยัง Content Script ของเว็บไซต์ใดๆ
        </p>

        <div className="provider-grid">
          {PROVIDERS.map((pid) => {
            const meta = PROVIDER_DEFAULTS[pid];
            const hasKey = settings.providerConfigs[pid].apiKey.trim().length > 0;
            const statusText = !meta.requiresKey
              ? 'ฟรี / ในเครื่อง'
              : hasKey
                ? '✓ มี API Key'
                : 'ยังไม่มี Key';
            return (
              <button
                key={pid}
                type="button"
                className={`provider-card ${settings.provider === pid ? 'active' : ''}`}
                onClick={() => {
                  setTestResult(null);
                  setSettings((prev) => ({ ...prev, provider: pid }));
                  if (pid === 'ollama') {
                    void fetchOllamaModels(settings.providerConfigs.ollama.baseUrl);
                  }
                }}
              >
                <strong>{meta.label}</strong>
                <span style={{ color: meta.requiresKey && hasKey ? '#047857' : undefined, fontWeight: meta.requiresKey && hasKey ? 600 : undefined }}>
                  {statusText}
                </span>
              </button>
            );
          })}
        </div>

        <div className="actions">
          <span
            className={`badge ${
              !activeDefaults.requiresKey || activeConfig.apiKey.trim().length > 0
                ? 'ok'
                : 'err'
            }`}
          >
            กำลังใช้งาน: {activeDefaults.label} (
            {!activeDefaults.requiresKey
              ? 'ไม่ต้องใช้ Key'
              : activeConfig.apiKey.trim().length > 0
                ? 'มี API Key แล้ว'
                : 'ยังไม่ได้ใส่ API Key'}
            )
          </span>
          <span className="badge">
            โหมด: {settings.mode === 'hybrid' ? 'Hybrid AI' : 'Local-Only'}
          </span>
        </div>

        <div className="row">
          <div className="field">
            <label htmlFor="api-key">
              API Key {activeDefaults.requiresKey ? '' : '(ไม่ต้องใส่สำหรับ Ollama)'}
            </label>
            <div className="key-wrap">
              <input
                id="api-key"
                type={showKey ? 'text' : 'password'}
                value={activeConfig.apiKey}
                onChange={(e) => updateProviderConfig({ apiKey: e.target.value })}
                placeholder={activeDefaults.requiresKey ? 'วาง API Key ของคุณ...' : 'ไม่จำเป็น'}
              />
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setShowKey((s) => !s)}
              >
                {showKey ? 'ซ่อน' : 'แสดง'}
              </button>
            </div>
          </div>

          <div className="field">
            <label htmlFor="model-name">Model</label>
            <input
              id="model-name"
              list="model-suggestions"
              value={activeConfig.model}
              onChange={(e) => updateProviderConfig({ model: e.target.value })}
            />
            <datalist id="model-suggestions">
              {[...new Set([...ollamaModels, ...activeDefaults.suggestedModels])].map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>
        </div>

        {settings.provider === 'ollama' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="actions">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={ollamaLoading}
                onClick={() => void fetchOllamaModels(activeConfig.baseUrl)}
              >
                {ollamaLoading ? 'กำลังค้นหาโมเดล...' : 'ดึงโมเดลจาก Ollama'}
              </button>
              {ollamaModels.length > 0 &&
                !ollamaModels.includes(activeConfig.model.trim()) && (
                  <button
                    type="button"
                    className="badge err"
                    style={{ border: '1px solid #fecaca', cursor: 'pointer' }}
                    onClick={() => updateProviderConfig({ model: ollamaModels[0]! })}
                  >
                    โมเดล "{activeConfig.model}" ยังไม่ได้ติดตั้ง — คลิกใช้ {ollamaModels[0]}
                  </button>
                )}
            </div>
            {ollamaModels.length > 0 && (
              <div className="chips">
                {ollamaModels.map((modelName) => (
                  <button
                    key={modelName}
                    type="button"
                    className="chip"
                    style={{
                      cursor: 'pointer',
                      border:
                        activeConfig.model.trim() === modelName
                          ? '1.5px solid #0f766e'
                          : '1px solid transparent',
                      background:
                        activeConfig.model.trim() === modelName ? '#ecfdf5' : '#e2e8f0',
                    }}
                    onClick={() => updateProviderConfig({ model: modelName })}
                  >
                    {modelName}
                  </button>
                ))}
              </div>
            )}
            {ollamaError && <span className="badge err">{ollamaError}</span>}
          </div>
        )}

        <div className="field">
          <label htmlFor="base-url">Base URL (ปรับได้สำหรับ Proxy / Self-hosted)</label>
          <input
            id="base-url"
            type="text"
            value={activeConfig.baseUrl ?? activeDefaults.baseUrl}
            onChange={(e) => updateProviderConfig({ baseUrl: e.target.value })}
          />
        </div>

        <div className="actions">
          <button
            type="button"
            className="btn btn-ghost"
            disabled={testing}
            onClick={() => void handleTest()}
          >
            {testing ? 'กำลังทดสอบ...' : 'ทดสอบการเชื่อมต่อ'}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() =>
              void handleSave(
                { mode: 'hybrid' },
                `บันทึกและเปิดใช้งาน Hybrid AI (${activeDefaults.label}) เรียบร้อย`,
              )
            }
          >
            บันทึก &amp; เปิด Hybrid AI
          </button>
          {testResult && (
            <span className={`badge ${testResult.ok ? 'ok' : 'err'}`}>{testResult.msg}</span>
          )}
        </div>
      </section>

      <section className="card">
        <h2>2. ความเป็นส่วนตัวและ PII Shield</h2>
        <div className="switch-row">
          <div>
            <strong>โหมด Local-Only (ไม่ส่งข้อมูลออกคลาวด์)</strong>
            <span>ใช้กฎตรวจภาษาไทย–อังกฤษในเครื่อง 100% ทำงานออฟไลน์และไม่มีค่าใช้จ่าย AI</span>
          </div>
          <input
            type="checkbox"
            checked={settings.mode === 'local-only'}
            onChange={(e) =>
              setSettings((prev) => ({
                ...prev,
                mode: e.target.checked ? 'local-only' : 'hybrid',
              }))
            }
          />
        </div>

        <div className="switch-row">
          <div>
            <strong>Client-Side PII Masking (แนะนำเปิดตลอดเวลา)</strong>
            <span>
              ปกปิดอีเมล เบอร์โทรไทย บัตรเครดิต (Luhn) เลขบัตรประชาชนไทย (mod-11) และ API Key ก่อนส่งให้ AI
            </span>
          </div>
          <input
            type="checkbox"
            checked={settings.piiMasking}
            onChange={(e) =>
              setSettings((prev) => ({ ...prev, piiMasking: e.target.checked }))
            }
          />
        </div>

        <div className="field">
          <label htmlFor="pii-test">ทดสอบ PII Shield (ตัวอย่างสด)</label>
          <input
            id="pii-test"
            type="text"
            value={piiSample}
            onChange={(e) => setPiiSample(e.target.value)}
          />
        </div>
        <div className="preview-box">
          <div>
            <strong>ข้อความที่จะถูกส่งออก ({piiPreview.count} จุดถูกปกปิด):</strong>
          </div>
          <div style={{ marginTop: 4 }}>{piiPreview.maskedText}</div>
        </div>
      </section>

      <section className="card">
        <h2>3. พจนานุกรมส่วนตัว (Custom Dictionary)</h2>
        <div className="inline-add">
          <input
            type="text"
            value={newWord}
            onChange={(e) => setNewWord(e.target.value)}
            placeholder="เพิ่มคำที่ไม่อยากให้เตือน เช่น อัพเดท, ชื่อแบรนด์"
          />
          <button type="button" className="btn btn-ghost" onClick={addWord}>
            เพิ่มคำ
          </button>
        </div>
        <div className="chips">
          {settings.customDictionary.length === 0 && (
            <span style={{ fontSize: 12, color: '#64748b' }}>ยังไม่มีคำในพจนานุกรมส่วนตัว</span>
          )}
          {settings.customDictionary.map((word) => (
            <span key={word} className="chip">
              {word}
              <button
                type="button"
                onClick={() =>
                  setSettings((prev) => ({
                    ...prev,
                    customDictionary: prev.customDictionary.filter((w) => w !== word),
                  }))
                }
              >
                ×
              </button>
            </span>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>4. เว็บไซต์ที่ปิดการทำงาน (Blocklist)</h2>
        <div className="inline-add">
          <input
            type="text"
            value={newDomain}
            onChange={(e) => setNewDomain(e.target.value)}
            placeholder="เช่น internal.bank.example.com"
          />
          <button type="button" className="btn btn-ghost" onClick={addDomain}>
            เพิ่มโดเมน
          </button>
        </div>
        <div className="chips">
          {settings.disabledDomains.length === 0 && (
            <span style={{ fontSize: 12, color: '#64748b' }}>ยังไม่มีเว็บไซต์ที่ถูกปิด</span>
          )}
          {settings.disabledDomains.map((dom) => (
            <span key={dom} className="chip">
              {dom}
              <button
                type="button"
                onClick={() =>
                  setSettings((prev) => ({
                    ...prev,
                    disabledDomains: prev.disabledDomains.filter((d) => d !== dom),
                  }))
                }
              >
                ×
              </button>
            </span>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>5. อัปเดตอัตโนมัติ &amp; ติดตั้งบนเครื่องอื่น (GitHub)</h2>
        <p className="card-sub">
          เชื่อมต่อกับ{' '}
          <a href={GITHUB_REPO_URL} target="_blank" rel="noreferrer" style={{ color: '#0f766e' }}>
            {GITHUB_REPO}
          </a>{' '}
          — เช็กเวอร์ชันใหม่อัตโนมัติทุก 6 ชั่วโมง
        </p>

        <div className="switch-row">
          <div>
            <strong>
              เวอร์ชันปัจจุบัน: v{updateStatus?.currentVersion ?? chrome.runtime.getManifest?.().version ?? '0.1.0'}
              {updateStatus?.latestVersion ? ` · ล่าสุดบน GitHub: v${updateStatus.latestVersion}` : ''}
            </strong>
            <span>
              {updateStatus?.checkedAt
                ? `ตรวจสอบล่าสุด: ${new Date(updateStatus.checkedAt).toLocaleString('th-TH')}`
                : 'ยังไม่ได้ตรวจสอบอัปเดต'}
            </span>
          </div>
          <div className="actions">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={checkingUpdate}
              onClick={() => void handleCheckUpdate()}
            >
              {checkingUpdate ? 'กำลังเช็ก...' : 'เช็กอัปเดตตอนนี้'}
            </button>
            <a
              href={updateStatus?.releaseUrl ?? GITHUB_RELEASES_URL}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost"
              style={{ textDecoration: 'none' }}
            >
              หน้า Releases
            </a>
          </div>
        </div>

        {updateStatus?.error && <span className="badge err">{updateStatus.error}</span>}

        {updateStatus?.hasUpdate && updateStatus.latestVersion && (
          <div className="badge ok" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <strong>มีเวอร์ชันใหม่ v{updateStatus.latestVersion} พร้อมดาวน์โหลด</strong>
            {updateStatus.releaseNotes && (
              <span style={{ whiteSpace: 'pre-wrap' }}>{updateStatus.releaseNotes}</span>
            )}
            {updateStatus.downloadUrl && (
              <a
                href={updateStatus.downloadUrl}
                target="_blank"
                rel="noreferrer"
                style={{ color: '#047857', fontWeight: 700 }}
              >
                ดาวน์โหลด ZIP เวอร์ชันใหม่ ({updateStatus.latestVersion})
              </a>
            )}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="field">
            <label>ติดตั้ง / อัปเดตบน Windows (PowerShell บรรทัดเดียว)</label>
            <div className="key-wrap">
              <input type="text" readOnly value={WINDOWS_INSTALL_CMD} />
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => void copyCommand('win', WINDOWS_INSTALL_CMD)}
              >
                {copiedCmd === 'win' ? 'คัดลอกแล้ว' : 'คัดลอก'}
              </button>
            </div>
          </div>

          <div className="field">
            <label>ติดตั้งพร้อมเปิด Task อัปเดตอัตโนมัติรายวันบน Windows</label>
            <div className="key-wrap">
              <input type="text" readOnly value={WINDOWS_AUTOUPDATE_CMD} />
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => void copyCommand('winAuto', WINDOWS_AUTOUPDATE_CMD)}
              >
                {copiedCmd === 'winAuto' ? 'คัดลอกแล้ว' : 'คัดลอก'}
              </button>
            </div>
          </div>

          <div className="field">
            <label>ติดตั้ง / อัปเดตบน macOS / Linux</label>
            <div className="key-wrap">
              <input type="text" readOnly value={UNIX_INSTALL_CMD} />
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => void copyCommand('unix', UNIX_INSTALL_CMD)}
              >
                {copiedCmd === 'unix' ? 'คัดลอกแล้ว' : 'คัดลอก'}
              </button>
            </div>
          </div>

          <span style={{ fontSize: 11.5, color: '#64748b' }}>
            สคริปต์อัปเดตจะทับไฟล์ในโฟลเดอร์เดิม (<code>%LOCALAPPDATA%\LikitAI\extension</code>) เมื่อกด Reload ใน <code>chrome://extensions</code> API Key และการตั้งค่าทั้งหมดจะอยู่ครบไม่หายครับ
          </span>
        </div>
      </section>
    </div>
  );
}
