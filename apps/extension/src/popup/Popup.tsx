import type { CheckResult, LanguageMode, ToneProfile, WritingIssue } from '@likit/core';
import { useEffect, useState } from 'react';
import { sendBgMessage } from '../shared/messages.js';
import { STORAGE_KEY, type PublicSettings } from '../shared/storage.js';
import type { UpdateStatus } from '../shared/updater.js';

const SAMPLE_TEXT =
  'สวัสดีคะ ช่วยอนุญาติให้ทีมอัพเดทเอกสารReportเเบบนี้ด้วยนะค่ะ ขอบคุณมากๆ for teh update.';

export function Popup() {
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [domain, setDomain] = useState<string>('');
  const [scratch, setScratch] = useState<string>(SAMPLE_TEXT);
  const [result, setResult] = useState<CheckResult | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus | null>(null);

  useEffect(() => {
    void sendBgMessage({ type: 'GET_PUBLIC_SETTINGS' }).then((res) => {
      if (res.ok) setSettings(res.data);
    });
    void sendBgMessage({ type: 'GET_UPDATE_STATUS' }).then((res) => {
      if (res.ok) setUpdateStatus(res.data);
    });

    const handleStorageChange = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== 'local' || !changes[STORAGE_KEY]) return;
      void sendBgMessage({ type: 'GET_PUBLIC_SETTINGS' }).then((res) => {
        if (res.ok) setSettings(res.data);
      });
    };
    chrome.storage?.onChanged?.addListener(handleStorageChange);

    if (chrome.tabs?.query) {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const url = tabs[0]?.url;
        if (!url) return;
        try {
          const parsed = new URL(url);
          if (parsed.protocol.startsWith('http')) {
            setDomain(parsed.hostname.toLowerCase());
          }
        } catch {
          // ignore chrome:// pages
        }
      });
    }

    return () => {
      chrome.storage?.onChanged?.removeListener(handleStorageChange);
    };
  }, []);

  const updateSetting = async (patch: Record<string, unknown>) => {
    const res = await sendBgMessage({ type: 'SAVE_SETTINGS', settings: patch });
    if (res.ok) {
      const pub = await sendBgMessage({ type: 'GET_PUBLIC_SETTINGS' });
      if (pub.ok) setSettings(pub.data);
    }
  };

  const toggleDomain = async () => {
    if (!domain || !settings) return;
    const isDisabled = settings.disabledDomains.includes(domain);
    const res = await sendBgMessage({
      type: 'TOGGLE_DOMAIN',
      domain,
      disabled: !isDisabled,
    });
    if (res.ok) setSettings(res.data);
  };

  const runCheck = async () => {
    if (!scratch.trim()) {
      setResult(null);
      return;
    }
    setBusy(true);
    setStatusMsg('');
    const res = await sendBgMessage({ type: 'CHECK_TEXT', text: scratch });
    setBusy(false);
    if (res.ok) {
      setResult(res.data);
    } else {
      setStatusMsg(res.error);
    }
  };

  const runRewrite = async () => {
    if (!scratch.trim()) return;
    setBusy(true);
    setStatusMsg('');
    const res = await sendBgMessage({ type: 'REWRITE_TEXT', text: scratch });
    setBusy(false);
    if (res.ok) {
      setScratch(res.data.rewritten);
      setStatusMsg(
        `AI Rewrite เสร็จ (${res.data.latencyMs} ms)${
          res.data.piiMaskedCount > 0 ? ` · ปกปิด PII ${res.data.piiMaskedCount} จุด` : ''
        }`,
      );
      setResult(null);
    } else {
      setStatusMsg(res.error);
    }
  };

  const applyIssue = (issue: WritingIssue) => {
    const rep = issue.replacements[0];
    if (rep === undefined) return;
    const next = scratch.slice(0, issue.start) + rep + scratch.slice(issue.end);
    setScratch(next);
    setResult((prev) =>
      prev ? { ...prev, issues: prev.issues.filter((i) => i.id !== issue.id) } : null,
    );
  };

  const siteDisabled = domain ? (settings?.disabledDomains.includes(domain) ?? false) : false;

  return (
    <div className="popup">
      <header className="header">
        <div className="brand">
          <div className="brand-mark">L</div>
          <div>
            <h1 className="brand-title">Likit AI</h1>
            <p className="brand-sub">Thai ↔ English Writing Assistant</p>
          </div>
        </div>
        {domain ? (
          <button
            type="button"
            className={`toggle ${!siteDisabled ? 'active' : ''}`}
            onClick={() => void toggleDomain()}
          >
            {siteDisabled ? 'ปิดในเว็บนี้' : 'เปิดในเว็บนี้'}
          </button>
        ) : (
          <button
            type="button"
            className={`toggle ${settings?.enabled ? 'active' : ''}`}
            onClick={() => void updateSetting({ enabled: !settings?.enabled })}
          >
            {settings?.enabled ? 'เปิดทำงาน' : 'พักการทำงาน'}
          </button>
        )}
      </header>

      <div className="status-bar">
        <span
          className={`pill ${settings?.mode === 'hybrid' ? 'pill-purple' : 'pill-green'}`}
        >
          {settings?.mode === 'hybrid'
            ? `Hybrid AI (${settings.provider})`
            : 'Local-Only (Offline)'}
        </span>
        <span className="pill pill-green">
          {settings?.piiMasking ? 'PII Shield ON' : 'PII Shield OFF'}
        </span>
      </div>

      {updateStatus?.hasUpdate && updateStatus.latestVersion && (
        <div
          className="notice"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: '#eff6ff',
            color: '#1d4ed8',
            border: '1px solid #bfdbfe',
          }}
        >
          <span>มีเวอร์ชันใหม่ v{updateStatus.latestVersion}</span>
          <button
            type="button"
            className="link-btn"
            style={{ color: '#1d4ed8' }}
            onClick={() => void chrome.runtime.openOptionsPage()}
          >
            อัปเดต →
          </button>
        </div>
      )}

      <section className="grid">
        <div className="field">
          <label htmlFor="mode-sel">โหมด</label>
          <select
            id="mode-sel"
            value={settings?.mode ?? 'local-only'}
            onChange={(e) => void updateSetting({ mode: e.target.value })}
          >
            <option value="local-only">Local-Only</option>
            <option value="hybrid">Hybrid AI</option>
          </select>
        </div>

        <div className="field">
          <label htmlFor="lang-sel">ภาษา</label>
          <select
            id="lang-sel"
            value={settings?.language ?? 'auto'}
            onChange={(e) => void updateSetting({ language: e.target.value as LanguageMode })}
          >
            <option value="auto">Auto TH↔EN</option>
            <option value="th">ไทย</option>
            <option value="en">English</option>
            <option value="bilingual">สองภาษา</option>
          </select>
        </div>

        <div className="field">
          <label htmlFor="tone-sel">ระดับภาษา</label>
          <select
            id="tone-sel"
            value={settings?.tone ?? 'business'}
            onChange={(e) => void updateSetting({ tone: e.target.value as ToneProfile })}
          >
            <option value="business">ธุรกิจ</option>
            <option value="formal">ทางการ</option>
            <option value="neutral">ทั่วไป</option>
            <option value="academic">วิชาการ</option>
            <option value="casual">กันเอง</option>
          </select>
        </div>
      </section>

      <section className="card">
        <div className="card-title">
          <span>กระดานตรวจด่วน (Quick Check)</span>
          {result && (
            <span style={{ fontWeight: 500, color: '#64748b', fontSize: 11 }}>
              {result.latencyMs} ms · {result.detectedLanguage.toUpperCase()}
              {result.cacheHit ? ' · cache' : ''}
            </span>
          )}
        </div>
        <textarea
          className="scratch"
          value={scratch}
          onChange={(e) => setScratch(e.target.value)}
          placeholder="พิมพ์หรือวางข้อความภาษาไทย/อังกฤษเพื่อทดสอบ..."
        />
        <div className="actions-row">
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => void runCheck()}
          >
            {busy ? 'กำลังตรวจ...' : 'ตรวจข้อความ'}
          </button>
          <button
            type="button"
            className="btn btn-ai"
            disabled={busy || !settings?.aiConfigured}
            title={
              settings?.aiConfigured
                ? 'ปรับเรียบเรียงด้วย BYOK AI'
                : 'ตั้งค่า API Key หรือ Ollama ในหน้า Settings ก่อน'
            }
            onClick={() => void runRewrite()}
          >
            AI Rewrite
          </button>
        </div>

        {statusMsg && <div className="notice">{statusMsg}</div>}
        {result?.aiError && (
          <div className="notice error">AI Fallback (ใช้กฎ Local แทน): {result.aiError}</div>
        )}

        {result && result.issues.length === 0 && (
          <div className="notice">ไม่พบข้อผิดพลาด — ข้อความสะอาดเรียบร้อยครับ</div>
        )}

        {result && result.issues.length > 0 && (
          <div className="issue-list">
            {result.issues.map((issue) => (
              <div
                key={issue.id}
                className={`issue-item ${issue.source === 'ai' ? 'ai' : issue.severity}`}
              >
                <div>
                  <div className="issue-diff">
                    <span className="issue-orig">{issue.original}</span> →{' '}
                    <span className="issue-fix">{issue.replacements[0] ?? ''}</span>
                  </div>
                  <div className="issue-exp">{issue.explanationTh}</div>
                </div>
                <button
                  type="button"
                  className="fix-btn"
                  onClick={() => applyIssue(issue)}
                >
                  แก้
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <footer className="footer">
        <span>
          v{updateStatus?.currentVersion ?? chrome.runtime.getManifest?.().version ?? '0.1.0'} ·{' '}
          {settings?.aiConfigured
            ? `BYOK Ready (${settings.provider})`
            : `ยังไม่ได้ใส่ API Key (${settings?.provider ?? 'gemini'})`}
        </span>
        <button
          type="button"
          className="link-btn"
          onClick={() => void chrome.runtime.openOptionsPage()}
        >
          ตั้งค่า BYOK / อัปเดต →
        </button>
      </footer>
    </div>
  );
}
