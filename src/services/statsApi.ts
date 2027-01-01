export type DeviceUsageMode = 'browser' | 'installed';

export interface AppUserStats {
  totalUsers: number;
  browserUsers: number;
  installedUsers: number;
}

const DEVICE_ID_KEY = 'isaimazhai_device_id';
const SYNCED_MODE_KEY = 'isaimazhai_stats_synced_mode';

function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,80}$/.test(existing)) {
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')
        : `dev_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    return `ephem_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function detectDeviceUsageMode(installedFlag: boolean): DeviceUsageMode {
  if (installedFlag) return 'installed';
  if (typeof window === 'undefined') return 'browser';
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  const androidWebView = /;\s*wv\)/i.test(window.navigator.userAgent);
  const fromAndroidApp =
    typeof document !== 'undefined' && document.referrer.startsWith('android-app://');
  return standalone || androidWebView || fromAndroidApp ? 'installed' : 'browser';
}

export async function syncAndFetchUserStats(
  mode: DeviceUsageMode,
  forceRegister = false
): Promise<AppUserStats | null> {
  try {
    const deviceId = getOrCreateDeviceId();
    let prevSynced: string | null = null;
    try {
      prevSynced = localStorage.getItem(SYNCED_MODE_KEY);
    } catch {
      prevSynced = null;
    }

    const shouldRegister = forceRegister || prevSynced !== mode;
    if (shouldRegister) {
      const res = await fetch('/api/stats/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId, mode }),
      });
      if (res.ok) {
        const data = (await res.json()) as AppUserStats;
        try {
          localStorage.setItem(SYNCED_MODE_KEY, mode);
        } catch {
          // ignore storage error
        }
        return data;
      }
    }

    const getRes = await fetch('/api/stats/users', {
      headers: { Accept: 'application/json' },
    });
    if (getRes.ok) {
      return (await getRes.json()) as AppUserStats;
    }
  } catch {
    // ignore offline/network errors gracefully
  }
  return null;
}
