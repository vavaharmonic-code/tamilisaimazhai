import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __pwaDeferredPrompt?: BeforeInstallPromptEvent | null;
  }
}

const INSTALLED_STORAGE_KEY = 'isaimazhai_pwa_installed';

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

let sharedDeferredPrompt: BeforeInstallPromptEvent | null =
  typeof window !== 'undefined' ? window.__pwaDeferredPrompt ?? null : null;
const promptListeners = new Set<() => void>();

function notifyListeners() {
  promptListeners.forEach((cb) => cb());
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    sharedDeferredPrompt = e as BeforeInstallPromptEvent;
    window.__pwaDeferredPrompt = sharedDeferredPrompt;
    try {
      localStorage.removeItem(INSTALLED_STORAGE_KEY);
    } catch {
      // ignore storage error
    }
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    sharedDeferredPrompt = null;
    window.__pwaDeferredPrompt = null;
    try {
      localStorage.setItem(INSTALLED_STORAGE_KEY, '1');
    } catch {
      // ignore storage error
    }
    notifyListeners();
  });
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => sharedDeferredPrompt ?? (typeof window !== 'undefined' ? window.__pwaDeferredPrompt ?? null : null)
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return detectStandalone();
  });
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const syncState = () => {
      const earlyPrompt = sharedDeferredPrompt ?? window.__pwaDeferredPrompt ?? null;
      if (earlyPrompt && !sharedDeferredPrompt) {
        sharedDeferredPrompt = earlyPrompt;
      }
      setDeferredPrompt(earlyPrompt);
      const standalone = detectStandalone();
      if (standalone) {
        try {
          localStorage.setItem(INSTALLED_STORAGE_KEY, '1');
        } catch {
          // ignore
        }
        setIsInstalled(true);
      } else {
        setIsInstalled(false);
      }
    };

    promptListeners.add(syncState);
    syncState();

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const standaloneQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = () => syncState();
    standaloneQuery.addEventListener?.('change', handleDisplayModeChange);

    return () => {
      promptListeners.delete(syncState);
      standaloneQuery.removeEventListener?.('change', handleDisplayModeChange);
    };
  }, []);

  const install = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    let promptEvt = sharedDeferredPrompt ?? window.__pwaDeferredPrompt ?? null;

    // If SW just registered, wait briefly for beforeinstallprompt to arrive before giving up
    if (!promptEvt && !detectStandalone() && typeof window !== 'undefined') {
      promptEvt = await new Promise<BeforeInstallPromptEvent | null>((resolve) => {
        const timer = window.setTimeout(() => {
          promptListeners.delete(onPrompt);
          resolve(sharedDeferredPrompt ?? window.__pwaDeferredPrompt ?? null);
        }, 1200);
        const onPrompt = () => {
          const found = sharedDeferredPrompt ?? window.__pwaDeferredPrompt ?? null;
          if (found) {
            window.clearTimeout(timer);
            promptListeners.delete(onPrompt);
            resolve(found);
          }
        };
        promptListeners.add(onPrompt);
      });
    }

    if (!promptEvt) return 'unavailable';
    await promptEvt.prompt();
    const { outcome } = await promptEvt.userChoice;
    sharedDeferredPrompt = null;
    window.__pwaDeferredPrompt = null;
    if (outcome === 'accepted') {
      try {
        localStorage.setItem(INSTALLED_STORAGE_KEY, '1');
      } catch {
        // ignore
      }
      setIsInstalled(true);
      notifyListeners();
      return 'accepted';
    }
    notifyListeners();
    return 'dismissed';
  };

  return {
    isInstallable: Boolean(deferredPrompt) && !isInstalled,
    isInstalled,
    isIOS,
    install,
  };
}
