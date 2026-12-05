import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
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

let sharedDeferredPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<() => void>();

function notifyListeners() {
  promptListeners.forEach((cb) => cb());
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    sharedDeferredPrompt
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return detectStandalone() || localStorage.getItem(INSTALLED_STORAGE_KEY) === '1';
  });
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const syncState = () => {
      setDeferredPrompt(sharedDeferredPrompt);
      const standalone = detectStandalone();
      if (standalone) {
        localStorage.setItem(INSTALLED_STORAGE_KEY, '1');
        setIsInstalled(true);
      } else if (sharedDeferredPrompt) {
        // Browser offered install prompt again (e.g., user uninstalled the PWA)
        localStorage.removeItem(INSTALLED_STORAGE_KEY);
        setIsInstalled(false);
      } else {
        setIsInstalled(localStorage.getItem(INSTALLED_STORAGE_KEY) === '1');
      }
    };

    promptListeners.add(syncState);
    syncState();

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      sharedDeferredPrompt = e as BeforeInstallPromptEvent;
      localStorage.removeItem(INSTALLED_STORAGE_KEY);
      notifyListeners();
    };

    const handleAppInstalled = () => {
      sharedDeferredPrompt = null;
      localStorage.setItem(INSTALLED_STORAGE_KEY, '1');
      notifyListeners();
    };

    const standaloneQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = () => syncState();

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    standaloneQuery.addEventListener?.('change', handleDisplayModeChange);

    return () => {
      promptListeners.delete(syncState);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      standaloneQuery.removeEventListener?.('change', handleDisplayModeChange);
    };
  }, []);

  const install = async () => {
    if (!sharedDeferredPrompt) return false;
    await sharedDeferredPrompt.prompt();
    const { outcome } = await sharedDeferredPrompt.userChoice;
    if (outcome === 'accepted') {
      sharedDeferredPrompt = null;
      localStorage.setItem(INSTALLED_STORAGE_KEY, '1');
      notifyListeners();
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt) && !isInstalled,
    isInstalled,
    isIOS,
    install,
  };
}
