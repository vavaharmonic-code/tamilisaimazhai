import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Ensure mobile browsers & installed PWAs always pick up the latest app version immediately
if ('serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    // Clear any previously installed dev service worker/caches so mobile dev preview never serves stale UI
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      registrations.forEach((reg) => void reg.unregister());
    });
    if ('caches' in window) {
      caches.keys().then((keys) => {
        keys.forEach((key) => {
          if (key.includes('workbox') || key.includes('html-pages')) {
            void caches.delete(key);
          }
        });
      });
    }
  } else {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        void updateSW(true);
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        // Check for updates immediately and whenever the mobile app returns to foreground
        void registration.update();
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            void registration.update();
          }
        });
      },
    });
  }
}

createRoot(document.getElementById('root')!).render(<App />);
