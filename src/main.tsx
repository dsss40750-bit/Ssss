import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-sans-arabic/arabic-400.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-500.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-600.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-700.css';
import '@fontsource/ibm-plex-sans-arabic/latin-400.css';
import '@fontsource/ibm-plex-sans-arabic/latin-500.css';
import '@fontsource/ibm-plex-sans-arabic/latin-600.css';
import '@fontsource/ibm-plex-sans-arabic/latin-700.css';
import '@fontsource/plus-jakarta-sans/latin-500.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-700.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import '@fontsource/ibm-plex-mono/latin-600.css';
import App from './App.tsx';
import './index.css';
import { ErrorBoundary } from './ui/ErrorBoundary.tsx';

import { markServiceWorkerReady } from './core/offlineStatus.ts';
import { isNativeCapacitor } from './core/apiConfig.ts';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator && !isNativeCapacitor()) {
  if (import.meta.env.DEV) {
    // Never run the offline Service Worker in dev preview: it intercepts Vite modules,
    // triggers controllerchange reloads, and multiplies startup requests.
    markServiceWorkerReady(false);
    void navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => Promise.all(registrations.map((reg) => reg.unregister())))
      .catch(() => {});
    if (typeof caches !== 'undefined') {
      void caches
        .keys()
        .then((keys) =>
          Promise.all(keys.filter((k) => k.startsWith('smax-')).map((k) => caches.delete(k)))
        )
        .catch(() => {});
    }
  } else {
    let warmStarted = false;
    const warmLoadedResources = async (regOverride?: ServiceWorkerRegistration) => {
      if (warmStarted) return;
      warmStarted = true;
      try {
        const reg = regOverride ?? (await navigator.serviceWorker.ready);
        const target = navigator.serviceWorker.controller ?? reg.active;
        if (!target) {
          warmStarted = false;
          return;
        }

        const resourceUrls =
          typeof performance !== 'undefined'
            ? performance
                .getEntriesByType('resource')
                .map((entry) => entry.name)
                .filter((name) => name.startsWith(window.location.origin))
            : [];

        const urls = Array.from(
          new Set([
            '/',
            '/index.html',
            '/manifest.json',
            '/pdfjs/pdf.min.js',
            '/pdfjs/pdf.worker.min.js',
            ...resourceUrls,
          ])
        );

        if (urls.length > 0) {
          target.postMessage({ type: 'WARM_URLS', urls });
        }
      } catch {
        warmStarted = false;
      }
    };

    const trackWorkerActivation = (
      worker: ServiceWorker | null,
      registration: ServiceWorkerRegistration
    ) => {
      if (!worker) return;
      if (worker.state === 'activated') {
        markServiceWorkerReady(true);
        void warmLoadedResources(registration);
        return;
      }
      const onStateChange = () => {
        if (worker.state === 'activated') {
          worker.removeEventListener('statechange', onStateChange);
          markServiceWorkerReady(true);
          void warmLoadedResources(registration);
        }
      };
      worker.addEventListener('statechange', onStateChange);
    };

    const hadExistingController = Boolean(navigator.serviceWorker.controller);
    let refreshedOnControllerChange = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadExistingController || refreshedOnControllerChange) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      refreshedOnControllerChange = true;
      try {
        const reloadKey = 'smax_sw_reloaded_ts';
        const lastTs = Number(sessionStorage.getItem(reloadKey) || '0');
        if (Date.now() - lastTs < 8000) return;
        sessionStorage.setItem(reloadKey, String(Date.now()));
      } catch {
        // ignore storage restrictions
      }
      window.location.reload();
    });

    const registerSw = () => {
      void navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((registration) => {
          if (registration.active?.state === 'activated' || navigator.serviceWorker.controller) {
            markServiceWorkerReady(true);
          }
          if (registration.waiting) {
            registration.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
          trackWorkerActivation(registration.active, registration);
          trackWorkerActivation(registration.waiting, registration);
          trackWorkerActivation(registration.installing, registration);

          registration.addEventListener('updatefound', () => {
            const installing = registration.installing;
            if (installing) {
              installing.addEventListener('statechange', () => {
                if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                  installing.postMessage({ type: 'SKIP_WAITING' });
                }
              });
            }
            trackWorkerActivation(installing, registration);
          });

          void navigator.serviceWorker.ready.then((readyReg) => {
            if (readyReg.active) {
              markServiceWorkerReady(true);
              if (document.readyState === 'complete') {
                void warmLoadedResources(readyReg);
              }
            }
          });

          void registration.update().catch(() => {});
        })
        .catch((err) => {
          console.warn('Service Worker registration failed:', err);
        });
    };

    if (document.readyState === 'loading') {
      window.addEventListener('DOMContentLoaded', registerSw, { once: true });
    } else {
      registerSw();
    }

    window.addEventListener(
      'load',
      () => {
        void warmLoadedResources();
      },
      { once: true }
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
