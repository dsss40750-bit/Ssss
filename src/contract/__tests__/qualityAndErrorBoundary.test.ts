import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  isValidApiBaseUrl,
  normalizeApiBaseUrl,
  resolveApiUrl,
} from '../../core/apiConfig.ts';

const ROOT = process.cwd();

test('Phase 5: apiConfig normalizes, validates, and rejects non-HTTP server URLs', () => {
  assert.equal(normalizeApiBaseUrl('https://smax.example.com/'), 'https://smax.example.com');
  assert.equal(normalizeApiBaseUrl('http://192.168.1.5:3000///'), 'http://192.168.1.5:3000');
  assert.equal(normalizeApiBaseUrl('javascript:alert(1)'), '');
  assert.equal(normalizeApiBaseUrl('not-a-url'), '');
  assert.equal(isValidApiBaseUrl(''), true);
  assert.equal(isValidApiBaseUrl('https://api.smax.app'), true);
  assert.equal(isValidApiBaseUrl('ftp://invalid.host'), false);
  assert.equal(resolveApiUrl('/api/ai/page'), '/api/ai/page');
});

test('Phase 5: Capacitor config, scripts, and Arabic Android build guide exist with zero secrets', () => {
  const capPath = path.join(ROOT, 'capacitor.config.ts');
  const guidePath = path.join(ROOT, 'BUILD_ANDROID.md');
  const pkgPath = path.join(ROOT, 'package.json');

  assert.equal(fs.existsSync(capPath), true);
  assert.equal(fs.existsSync(guidePath), true);

  const capContent = fs.readFileSync(capPath, 'utf8');
  assert.ok(capContent.includes("webDir: 'dist'"));
  assert.ok(!capContent.includes('GEMINI_API_KEY'));

  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
    scripts?: Record<string, string>;
    dependencies?: Record<string, string>;
  };
  assert.ok(pkg.scripts?.['cap:sync']);
  assert.ok(pkg.scripts?.['cap:open']);
  assert.ok(pkg.dependencies?.['@capacitor/core']);
  assert.ok(pkg.dependencies?.['@capacitor/android']);
});

test('Phase 6: ErrorBoundary exists with Arabic recovery UI and does not wipe storage', () => {
  const ebPath = path.join(ROOT, 'src/ui/ErrorBoundary.tsx');
  assert.equal(fs.existsSync(ebPath), true);
  const content = fs.readFileSync(ebPath, 'utf8');
  assert.ok(content.includes('إعادة تحميل'));
  assert.ok(!content.includes('localStorage.clear'));
  assert.ok(!content.includes('indexedDB.deleteDatabase'));
});
