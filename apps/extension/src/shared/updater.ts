export const GITHUB_REPO = 'chaiyoot2-creator/linkitai';
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_REPO}`;
export const GITHUB_RELEASES_URL = `${GITHUB_REPO_URL}/releases`;
export const GITHUB_LATEST_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;

export const WINDOWS_INSTALL_CMD =
  'irm https://raw.githubusercontent.com/chaiyoot2-creator/linkitai/main/scripts/install-windows.ps1 | iex';
export const WINDOWS_AUTOUPDATE_CMD =
  '& ([scriptblock]::Create((irm https://raw.githubusercontent.com/chaiyoot2-creator/linkitai/main/scripts/install-windows.ps1))) -EnableAutoUpdate';
export const UNIX_INSTALL_CMD =
  'curl -fsSL https://raw.githubusercontent.com/chaiyoot2-creator/linkitai/main/scripts/install-unix.sh | bash';

export const UPDATE_STORAGE_KEY = 'likit_update_status_v1';
export const UPDATE_ALARM_NAME = 'likit_check_updates';

export interface UpdateStatus {
  currentVersion: string;
  latestVersion: string | null;
  hasUpdate: boolean;
  releaseUrl: string;
  downloadUrl: string | null;
  releaseNotes: string;
  checkedAt: number;
  error?: string;
}

interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  html_url?: string;
  body?: string;
  assets?: GitHubReleaseAsset[];
}

function parseSemver(input: string): [number, number, number] | null {
  const cleaned = input.trim().replace(/^v/i, '');
  const match = cleaned.match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/**
 * Returns 1 if latest > current, 0 if equal, -1 if latest < current (or invalid).
 */
export function compareSemver(current: string, latest: string): number {
  const a = parseSemver(current);
  const b = parseSemver(latest);
  if (!a || !b) return 0;

  for (let i = 0; i < 3; i++) {
    if (b[i]! > a[i]!) return 1;
    if (b[i]! < a[i]!) return -1;
  }
  return 0;
}

async function persistStatus(status: UpdateStatus): Promise<void> {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.set({ [UPDATE_STORAGE_KEY]: status });
  }
}

export async function loadCachedUpdateStatus(currentVersion: string): Promise<UpdateStatus> {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    const raw = await chrome.storage.local.get(UPDATE_STORAGE_KEY);
    const saved = raw[UPDATE_STORAGE_KEY] as UpdateStatus | undefined;
    if (saved) {
      return {
        ...saved,
        currentVersion,
        hasUpdate:
          saved.latestVersion !== null
            ? compareSemver(currentVersion, saved.latestVersion) > 0
            : false,
      };
    }
  }
  return {
    currentVersion,
    latestVersion: null,
    hasUpdate: false,
    releaseUrl: GITHUB_RELEASES_URL,
    downloadUrl: null,
    releaseNotes: '',
    checkedAt: 0,
  };
}

export async function checkForUpdates(currentVersion: string): Promise<UpdateStatus> {
  const checkedAt = Date.now();
  try {
    const res = await fetch(GITHUB_LATEST_API, {
      method: 'GET',
      headers: { Accept: 'application/vnd.github+json' },
    });

    if (res.status === 404) {
      const noRelease: UpdateStatus = {
        currentVersion,
        latestVersion: currentVersion,
        hasUpdate: false,
        releaseUrl: GITHUB_RELEASES_URL,
        downloadUrl: null,
        releaseNotes: '',
        checkedAt,
      };
      await persistStatus(noRelease);
      return noRelease;
    }

    if (!res.ok) {
      const errStatus: UpdateStatus = {
        currentVersion,
        latestVersion: null,
        hasUpdate: false,
        releaseUrl: GITHUB_RELEASES_URL,
        downloadUrl: null,
        releaseNotes: '',
        checkedAt,
        error: `ตรวจสอบอัปเดตไม่สำเร็จ (GitHub HTTP ${res.status})`,
      };
      await persistStatus(errStatus);
      return errStatus;
    }

    const data = (await res.json()) as GitHubReleaseResponse;
    const rawTag = (data.tag_name ?? '').trim();
    const latestVersion = rawTag.replace(/^v/i, '') || null;
    const zipAsset = (data.assets ?? []).find((a) => (a.name ?? '').toLowerCase().endsWith('.zip'));
    const hasUpdate = latestVersion ? compareSemver(currentVersion, latestVersion) > 0 : false;

    const status: UpdateStatus = {
      currentVersion,
      latestVersion,
      hasUpdate,
      releaseUrl: data.html_url || GITHUB_RELEASES_URL,
      downloadUrl: zipAsset?.browser_download_url ?? null,
      releaseNotes: (data.body ?? '').trim().slice(0, 400),
      checkedAt,
    };
    await persistStatus(status);
    return status;
  } catch (err) {
    const status: UpdateStatus = {
      currentVersion,
      latestVersion: null,
      hasUpdate: false,
      releaseUrl: GITHUB_RELEASES_URL,
      downloadUrl: null,
      releaseNotes: '',
      checkedAt,
      error: `เชื่อมต่อ GitHub เพื่อเช็กอัปเดตไม่ได้ (${err instanceof Error ? err.message : 'network error'})`,
    };
    await persistStatus(status);
    return status;
  }
}
