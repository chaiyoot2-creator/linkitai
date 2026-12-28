import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkForUpdates, compareSemver } from '../src/shared/updater.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GitHub Releases updater', () => {
  it('compares semantic versions accurately', () => {
    expect(compareSemver('0.1.0', 'v0.1.1')).toBe(1);
    expect(compareSemver('0.2.0', 'v0.10.0')).toBe(1);
    expect(compareSemver('1.0.0', 'v1.0.0')).toBe(0);
    expect(compareSemver('1.2.0', 'v1.1.9')).toBe(-1);
    expect(compareSemver('invalid', 'v0.1.0')).toBe(0);
  });

  it('detects a newer release and locates its ZIP asset', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          tag_name: 'v0.2.0',
          html_url: 'https://github.com/chaiyoot2-creator/linkitai/releases/tag/v0.2.0',
          body: 'Improved Thai grammar rules.',
          assets: [
            {
              name: 'SHA256SUMS.txt',
              browser_download_url: 'https://example.com/SHA256SUMS.txt',
            },
            {
              name: 'likit-ai-extension-v0.2.0.zip',
              browser_download_url: 'https://example.com/likit-ai-extension-v0.2.0.zip',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const status = await checkForUpdates('0.1.0');
    expect(status.hasUpdate).toBe(true);
    expect(status.latestVersion).toBe('0.2.0');
    expect(status.downloadUrl).toBe('https://example.com/likit-ai-extension-v0.2.0.zip');
    expect(status.releaseNotes).toContain('Improved Thai grammar rules.');
    expect(status.error).toBeUndefined();
  });

  it('treats same version as up to date', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          tag_name: 'v0.1.0',
          assets: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const status = await checkForUpdates('0.1.0');
    expect(status.hasUpdate).toBe(false);
    expect(status.latestVersion).toBe('0.1.0');
  });

  it('treats HTTP 404 (no releases yet) cleanly without error', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('', { status: 404 }));
    const status = await checkForUpdates('0.1.0');
    expect(status.hasUpdate).toBe(false);
    expect(status.error).toBeUndefined();
  });

  it('returns clear Thai error on network failure', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('offline'));
    const status = await checkForUpdates('0.1.0');
    expect(status.hasUpdate).toBe(false);
    expect(status.error).toContain('GitHub');
  });
});
