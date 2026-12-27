/* eslint-disable no-restricted-globals */
// smax 100% Offline-First Cache-First Service Worker
// Caches App Shell, JS, CSS, Arabic Fonts, Icons, and PDF.js (pdf.min.js, pdf.worker.min.js, CMaps, Standard Fonts, WASM)

const BUILD_VERSION = '__SMAX_BUILD_VERSION__';
const CACHE_PREFIX = 'smax-';
const PRECACHE_URLS = /*__SMAX_PRECACHE_URLS_START__*/ null /*__SMAX_PRECACHE_URLS_END__*/;
const IS_PROD_BUILD = Array.isArray(PRECACHE_URLS) && PRECACHE_URLS.length > 0;

const SHELL_CACHE = IS_PROD_BUILD ? `smax-shell-${BUILD_VERSION}` : 'smax-shell-dev-v9';
const RUNTIME_CACHE = IS_PROD_BUILD ? `smax-runtime-${BUILD_VERSION}` : 'smax-runtime-dev-v9';
const FONT_CACHE = 'smax-fonts-v2';
const PDFJS_CACHE = 'smax-pdfjs-v2';
const TRANSFORMERS_RUNTIME_CACHE = 'smax-transformers-runtime-v1';
const BERGAMOT_CACHE = 'smax-bergamot-cache-v1';

const FALLBACK_DEV_URLS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon.svg',
  '/favicon.ico',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/pdfjs/pdf.min.js',
  '/pdfjs/pdf.worker.min.js',
];

function resolvePrecacheList() {
  if (IS_PROD_BUILD) {
    return Array.from(new Set([...FALLBACK_DEV_URLS, ...PRECACHE_URLS]));
  }
  return FALLBACK_DEV_URLS;
}

function isPdfJsUrl(url) {
  return (
    url.pathname.startsWith('/pdfjs/') ||
    /pdf(\.worker)?(\.min)?\.(m?js|wasm)/i.test(url.pathname) ||
    url.pathname.endsWith('.bcmap') ||
    url.pathname.includes('node_modules/pdfjs-dist')
  );
}

function isNeuralRuntimeCdnUrl(url) {
  const isAllowedHost =
    url.hostname === 'cdn.jsdelivr.net' || url.hostname === 'unpkg.com';
  if (!isAllowedHost) return false;
  return (
    url.pathname.includes('/@huggingface/transformers@') ||
    url.pathname.includes('/onnxruntime-web@') ||
    url.pathname.includes('/@mkljczk/bergamot-translator@')
  );
}

function isCriticalShellUrl(rawUrl) {
  return (
    rawUrl === '/' ||
    rawUrl === '/index.html' ||
    rawUrl === '/manifest.json' ||
    /^\/assets\/index-[^/]+\.(js|css)$/i.test(rawUrl)
  );
}

function isPersistentUserCache(key) {
  return (
    key === FONT_CACHE ||
    key === PDFJS_CACHE ||
    key === TRANSFORMERS_RUNTIME_CACHE ||
    key === BERGAMOT_CACHE ||
    key.startsWith('smax-bergamot-') ||
    key.startsWith('smax-neural-')
  );
}

self.addEventListener('install', (event) => {
  if (!IS_PROD_BUILD) {
    event.waitUntil(self.skipWaiting());
    return;
  }
  event.waitUntil(
    (async () => {
      const shellCache = await caches.open(SHELL_CACHE);
      const pdfjsCache = await caches.open(PDFJS_CACHE);
      const urls = resolvePrecacheList();

      let criticalMissing = false;
      await Promise.allSettled(
        urls.map(async (rawUrl) => {
          try {
            const urlObj = new URL(rawUrl, self.location.origin);
            const targetCache = isPdfJsUrl(urlObj) ? pdfjsCache : shellCache;
            const req = new Request(urlObj.pathname + urlObj.search, { cache: 'reload' });
            const res = await fetch(req);
            if (res && (res.ok || res.type === 'opaque')) {
              await targetCache.put(req, res);
              return;
            }
            if (isCriticalShellUrl(urlObj.pathname)) {
              criticalMissing = true;
            }
          } catch {
            if (isCriticalShellUrl(rawUrl)) {
              criticalMissing = true;
            }
          }
        })
      );

      // Verify core offline shell is actually present; if offline/flaky install missed it,
      // abort installing this version so the previous working offline SW stays intact.
      const hasShell =
        (await shellCache.match('/index.html', { ignoreVary: true })) ||
        (await shellCache.match('/', { ignoreVary: true }));
      if (!hasShell || criticalMissing) {
        throw new Error('Critical offline shell assets failed to precache');
      }

      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const shellCache = await caches.open(SHELL_CACHE);
      const hasNewShell = !IS_PROD_BUILD
        ? true
        : Boolean(
            (await shellCache.match('/index.html', { ignoreVary: true })) ||
              (await shellCache.match('/', { ignoreVary: true }))
          );

      const keys = await caches.keys();
      await Promise.all(
        keys.map((key) => {
          const keep =
            key === SHELL_CACHE ||
            key === RUNTIME_CACHE ||
            isPersistentUserCache(key) ||
            (!hasNewShell && (key.startsWith('smax-shell-') || key.startsWith('smax-runtime-')));
          if (key.startsWith(CACHE_PREFIX) && !keep) {
            return caches.delete(key);
          }
          return Promise.resolve(false);
        })
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') {
    void self.skipWaiting();
    return;
  }
  if (event.data.type === 'WARM_URLS' && Array.isArray(event.data.urls)) {
    event.waitUntil(
      (async () => {
        const runtimeCache = await caches.open(RUNTIME_CACHE);
        const pdfjsCache = await caches.open(PDFJS_CACHE);
        await Promise.allSettled(
          event.data.urls.slice(0, 500).map(async (rawUrl) => {
            try {
              const u = new URL(String(rawUrl), self.location.origin);
              if (u.origin !== self.location.origin || isBypassedPath(u)) return;
              const targetCache = isPdfJsUrl(u) ? pdfjsCache : runtimeCache;
              const existing =
                (await targetCache.match(u.href, { ignoreVary: true })) ||
                (await caches.match(u.pathname + u.search, { ignoreVary: true }));
              if (!existing) {
                const res = await fetch(u.href);
                if (res && (res.ok || res.type === 'opaque')) {
                  await targetCache.put(u.href, res);
                }
              }
            } catch {
              // ignore single URL warm failure
            }
          })
        );
      })()
    );
  }
});

function isBypassedPath(url) {
  return (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/v1/') ||
    url.pathname === '/sw.js' ||
    (!IS_PROD_BUILD &&
      (url.pathname.includes('/node_modules/.vite') ||
        url.pathname.startsWith('/@') ||
        url.pathname.startsWith('/src/')))
  );
}

/**
 * Pure Cache-First strategy:
 * Serves from Cache Storage immediately if present; otherwise fetches from network and persists in cache.
 * Optionally updates dev-mode mutable modules in the background without blocking offline/cached responses.
 */
async function cacheFirst(request, cacheName, event, backgroundRefresh = false) {
  let cached = await caches.match(request, { ignoreVary: true });
  if (!cached) {
    try {
      const reqUrl = new URL(request.url);
      if (reqUrl.origin === self.location.origin && reqUrl.search) {
        cached = await caches.match(reqUrl.pathname, { ignoreVary: true });
      }
    } catch {
      // ignore URL parse error
    }
  }
  if (cached) {
    if (backgroundRefresh && event && typeof event.waitUntil === 'function') {
      event.waitUntil(
        fetch(request)
          .then(async (fresh) => {
            if (fresh && (fresh.ok || fresh.type === 'opaque')) {
              const cache = await caches.open(cacheName);
              await cache.put(request, fresh);
            }
          })
          .catch(() => {})
      );
    }
    return cached;
  }

  const response = await fetch(request);
  if (response && (response.ok || response.type === 'opaque')) {
    const cache = await caches.open(cacheName);
    await cache.put(request, response.clone());
  }
  return response;
}

async function networkFirstWithCacheFallback(
  request,
  cacheName,
  fallbackKeys = [],
  timeoutMs = 2500,
  fetchCacheMode = 'no-cache'
) {
  const matchFallback = async () => {
    const exact = await caches.match(request, { ignoreVary: true });
    if (exact) return exact;
    const withoutSearch = await caches.match(request, { ignoreVary: true, ignoreSearch: true });
    if (withoutSearch) return withoutSearch;
    for (const key of fallbackKeys) {
      const hit = await caches.match(key, { ignoreVary: true });
      if (hit) return hit;
    }
    return null;
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const offlineHit = await matchFallback();
    if (offlineHit) return offlineHit;
  }

  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer =
      controller && timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null;
    const networkRes = await fetch(
      request,
      controller ? { cache: fetchCacheMode, signal: controller.signal } : { cache: fetchCacheMode }
    ).finally(() => {
      if (timer) clearTimeout(timer);
    });

    if (networkRes && (networkRes.ok || networkRes.type === 'opaque')) {
      const cache = await caches.open(cacheName);
      await cache.put(request, networkRes.clone());
      for (const key of fallbackKeys) {
        await cache.put(key, networkRes.clone());
      }
      return networkRes;
    }

    const cached = await matchFallback();
    return cached || networkRes;
  } catch {
    const cached = await matchFallback();
    if (cached) return cached;
    return new Response('Offline', { status: 503, statusText: 'Offline' });
  }
}

async function handleNavigationRequest(request) {
  // Fast Network-First (2.5s timeout) so updates reach online users, while offline/flaky mobile launches open instantly from cache
  return networkFirstWithCacheFallback(request, SHELL_CACHE, ['/index.html', '/'], 2500);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (!IS_PROD_BUILD) return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  if (url.origin !== self.location.origin) {
    if (isNeuralRuntimeCdnUrl(url)) {
      event.respondWith(
        cacheFirst(request, TRANSFORMERS_RUNTIME_CACHE, event, false).catch(async () => {
          const fallback = await caches.match(request, { ignoreVary: true });
          return fallback || new Response('', { status: 504 });
        })
      );
    }
    return;
  }
  if (isBypassedPath(url)) return;

  // Navigation requests (main HTML shell): fast Network-First when online, SHELL_CACHE fallback when offline
  if (request.mode === 'navigate') {
    event.respondWith(handleNavigationRequest(request));
    return;
  }

  // PDF.js (pdf.min.js, pdf.worker.min.js, CMaps, Standard Fonts, WASM): strict Cache-First
  if (isPdfJsUrl(url)) {
    event.respondWith(
      cacheFirst(request, PDFJS_CACHE, event, false).catch(async () => {
        const fallback = await caches.match(request, { ignoreVary: true });
        return fallback || new Response('', { status: 504 });
      })
    );
    return;
  }

  // In non-prod builds, /src/* is bypassed via isBypassedPath so Vite serves modules directly.
  if (!IS_PROD_BUILD) return;

  // All local production bundles, CSS, wallpapers, icons, fonts, manifest: Cache-First
  event.respondWith(
    cacheFirst(request, RUNTIME_CACHE, event, false).catch(async () => {
      const fallback =
        (await caches.match(request, { ignoreVary: true })) ||
        (url.search ? await caches.match(url.pathname, { ignoreVary: true }) : null);
      return fallback || new Response('', { status: 504 });
    })
  );
});
