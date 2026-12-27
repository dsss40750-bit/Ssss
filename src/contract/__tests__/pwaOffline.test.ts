import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  getServiceWorkerReady,
  isServiceWorkerSupported,
  markServiceWorkerReady,
  probeServiceWorkerReady,
} from '../../core/offlineStatus.ts';

const ROOT = process.cwd();

test('offlineStatus tracks service worker readiness safely in non-DOM environments', async () => {
  assert.equal(isServiceWorkerSupported(), false);
  markServiceWorkerReady(false);
  assert.equal(getServiceWorkerReady(), false);

  markServiceWorkerReady(true);
  assert.equal(getServiceWorkerReady(), true);

  markServiceWorkerReady(false);
  assert.equal(getServiceWorkerReady(), false);

  const probed = await probeServiceWorkerReady();
  assert.equal(probed, false);
});

test('public/manifest.json defines valid standalone Arabic PWA metadata and icons exist', () => {
  const manifestRaw = fs.readFileSync(path.join(ROOT, 'public', 'manifest.json'), 'utf8');
  const manifest = JSON.parse(manifestRaw) as {
    id?: string;
    name?: string;
    short_name?: string;
    display?: string;
    start_url?: string;
    scope?: string;
    dir?: string;
    lang?: string;
    icons?: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
  };

  assert.equal(manifest.id, '/');
  assert.equal(manifest.name, 'smax');
  assert.ok(manifest.short_name && manifest.short_name.length <= 12);
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.dir, 'rtl');
  assert.equal(manifest.lang, 'ar');

  const icons = manifest.icons ?? [];
  assert.ok(icons.some((i) => i.sizes === '192x192' && i.type === 'image/png'));
  assert.ok(icons.some((i) => i.sizes === '512x512' && i.purpose === 'any'));
  assert.ok(icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));

  for (const icon of icons) {
    const filePath = path.join(ROOT, 'public', icon.src.replace(/^\//, ''));
    assert.ok(fs.existsSync(filePath), `Missing icon asset: ${icon.src}`);
    assert.ok(fs.statSync(filePath).size > 0, `Empty icon asset: ${icon.src}`);
  }
});

test('public/sw.js is syntactically valid and precaches shell, PDF.js, and Arabic fonts Cache-First', () => {
  const swPath = path.join(ROOT, 'public', 'sw.js');
  const swCode = fs.readFileSync(swPath, 'utf8');

  // Verify syntactically valid JS
  assert.doesNotThrow(() => new Function(swCode));

  for (const requiredUrl of [
    "'/'",
    "'/index.html'",
    "'/manifest.json'",
    "'/pdfjs/pdf.min.js'",
    "'/pdfjs/pdf.worker.min.js'",
  ]) {
    assert.ok(swCode.includes(requiredUrl), `sw.js must include ${requiredUrl}`);
  }

  assert.equal(swCode.includes('fonts.googleapis.com'), false, 'sw.js must not rely on external Google Fonts CDN');
  assert.ok(swCode.includes('async function cacheFirst('), 'sw.js must implement Cache-First');
  assert.ok(swCode.includes('WARM_URLS'), 'sw.js must support WARM_URLS warming');
});

test('index.html references manifest/icons and Arabic fonts are bundled offline in src/main.tsx', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('href="/manifest.json"'));
  assert.ok(html.includes('href="/apple-touch-icon.png"'));
  assert.ok(!html.includes('fonts.googleapis.com'), 'index.html must not rely on external Google Fonts CDN');
  const mainTsx = fs.readFileSync(path.join(ROOT, 'src', 'main.tsx'), 'utf8');
  assert.ok(mainTsx.includes('@fontsource/ibm-plex-sans-arabic/arabic-400.css'));
  assert.ok(mainTsx.includes('@fontsource/plus-jakarta-sans/latin-500.css'));
  assert.ok(mainTsx.includes('@fontsource/ibm-plex-mono/latin-400.css'));
});

test('sw.js preserves Bergamot offline translation caches, verifies critical shell, and handles query routes offline', () => {
  const swCode = fs.readFileSync(path.join(ROOT, 'public', 'sw.js'), 'utf8');
  assert.ok(swCode.includes('smax-bergamot-cache-v1'));
  assert.ok(swCode.includes('ignoreSearch: true'));
  assert.ok(swCode.includes('Critical offline shell assets failed to precache'));
  assert.ok(swCode.includes('hasNewShell'));
  assert.ok(swCode.includes('2500'));
  assert.equal(swCode.includes('10000'), false);
});

test('vite.config.ts precaches bundled wallpaper images (jpg/jpeg/webp) without /src/assets duplicates', () => {
  const viteConfig = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
  assert.ok(viteConfig.includes('jpe?g|webp'));
  assert.ok(viteConfig.includes("!rel.startsWith('/src/assets/')"));
});

test('db.ts resets cached connection on close, storageBreakdown protects offline caches, and TasksTab never wipes on null load', () => {
  const dbCode = fs.readFileSync(path.join(ROOT, 'src', 'core', 'db.ts'), 'utf8');
  assert.ok(dbCode.includes('db.onclose = () =>'));
  assert.ok(dbCode.includes('withLocalDbRetry'));

  const breakdownCode = fs.readFileSync(path.join(ROOT, 'src', 'core', 'storageBreakdown.ts'), 'utf8');
  assert.ok(breakdownCode.includes("name.startsWith('smax-bergamot-')"));
  assert.ok(breakdownCode.includes("name.startsWith('smax-runtime-')"));

  const tasksCode = fs.readFileSync(path.join(ROOT, 'src', 'components', 'TasksTab.tsx'), 'utf8');
  assert.ok(tasksCode.includes('if (!saved) {'));
  assert.ok(tasksCode.includes('loadSucceededRef.current'));
  assert.ok(tasksCode.includes('lastSyncedSnapshotRef.current'));
});
