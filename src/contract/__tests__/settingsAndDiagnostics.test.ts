import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUTO_BACKUP_INTERVAL_DAYS,
  getBackupAgeDays,
  normalizeAndMigrateSettings,
  shouldShowBackupReminder,
} from '../../core/settingsMigration.ts';
import {
  buildDiagnosticReport,
  sanitizeDiagnosticText,
} from '../../core/diagnostics.ts';
import { computeStorageBreakdown } from '../../core/storageBreakdown.ts';
import type { AppSettings } from '../types.ts';

const BASE_DEFAULTS: AppSettings = {
  language: 'ar',
  theme: 'light',
  fontScale: 'normal',
  reduceMotion: false,
  haptics: true,
  dailyGoalMinutes: 90,
  weeklyGoalMinutes: 480,
  onboardingCompleted: false,
  studyGoalText: '',
  aiEnabled: true,
  cloudSyncEnabled: false,
  pomodoroFocusMin: 25,
  pomodoroBreakMin: 5,
  activeSemesterId: '',
  lastBackupAt: '',
  backupReminderDismissedAt: '',
};

test('settingsMigration migrates legacy settings and fills missing Phase 2 defaults safely', () => {
  const legacy = {
    language: 'en',
    theme: 'dark',
    fontScale: 'large',
    dailyGoalMinutes: 120,
    pomodoroFocusMin: 50,
  };

  const migrated = normalizeAndMigrateSettings(legacy, BASE_DEFAULTS);
  assert.equal(migrated.language, 'en');
  assert.equal(migrated.theme, 'dark');
  assert.equal(migrated.fontScale, 'large');
  assert.equal(migrated.dailyGoalMinutes, 120);
  assert.equal(migrated.pomodoroFocusMin, 50);
  assert.equal(migrated.accentColor, 'sky');
  assert.equal(migrated.numeralStyle, 'western');
  assert.equal(migrated.preferredStudyTime, '18:00');
  assert.deepEqual(migrated.defaultWeeklyOffDays, [5]);
  assert.equal(migrated.dailyReviewTime, '20:00');
  assert.equal(migrated.aiResponseLanguage, 'auto');
  assert.equal(migrated.allowFallbackProvider, true);
  assert.equal(migrated.backupReminderEnabled, true);
  assert.equal(migrated.highContrast, false);
  assert.equal(migrated.readableFont, false);
  assert.equal(migrated.largerButtons, false);
});

test('settings save/restore round-trip preserves all custom preferences accurately', () => {
  const custom: AppSettings = {
    ...BASE_DEFAULTS,
    language: 'en',
    theme: 'dark',
    fontScale: 'xlarge',
    accentColor: 'emerald',
    numeralStyle: 'arabic_indic',
    reduceMotion: true,
    haptics: false,
    dailyGoalMinutes: 150,
    pomodoroFocusMin: 45,
    pomodoroBreakMin: 10,
    preferredStudyTime: '06:30',
    defaultWeeklyOffDays: [5, 6],
    dailyReviewTime: '21:15',
    aiResponseLanguage: 'ar',
    allowFallbackProvider: false,
    backupReminderEnabled: false,
    highContrast: true,
    readableFont: true,
    largerButtons: true,
    lastBackupAt: '2026-12-18T10:00:00.000Z',
  };

  const serialized = JSON.stringify(custom);
  const restored = normalizeAndMigrateSettings(JSON.parse(serialized), BASE_DEFAULTS);
  assert.deepEqual(restored, custom);
});

test('settingsMigration clamps out-of-range numbers and handles invalid enums', () => {
  const corrupted = {
    language: 'fr',
    theme: 'neon',
    fontScale: 'huge',
    accentColor: 'rainbow',
    dailyGoalMinutes: 99999,
    pomodoroBreakMin: -5,
    preferredStudyTime: 'not-a-time',
    defaultWeeklyOffDays: [5, 5, 9, -1, 0],
  };

  const migrated = normalizeAndMigrateSettings(corrupted, BASE_DEFAULTS);
  assert.equal(migrated.language, 'ar');
  assert.equal(migrated.theme, 'light');
  assert.equal(migrated.fontScale, 'normal');
  assert.equal(migrated.accentColor, 'sky');
  assert.equal(migrated.dailyGoalMinutes, 720);
  assert.equal(migrated.pomodoroBreakMin, 1);
  assert.equal(migrated.preferredStudyTime, '18:00');
  assert.deepEqual(migrated.defaultWeeklyOffDays, [0, 5]);
});

test('backup reminder triggers after configured interval and respects disabled toggle', () => {
  const nowMs = Date.UTC(2026, 11, 20, 12, 0, 0);
  const tenDaysAgo = new Date(nowMs - 10 * 86400_000).toISOString();
  const fifteenDaysAgo = new Date(nowMs - 15 * 86400_000).toISOString();

  assert.equal(getBackupAgeDays(tenDaysAgo, nowMs), 10);
  assert.equal(shouldShowBackupReminder(tenDaysAgo, true, nowMs, AUTO_BACKUP_INTERVAL_DAYS), false);
  assert.equal(shouldShowBackupReminder(fifteenDaysAgo, true, nowMs, AUTO_BACKUP_INTERVAL_DAYS), true);
  assert.equal(shouldShowBackupReminder(fifteenDaysAgo, false, nowMs, AUTO_BACKUP_INTERVAL_DAYS), false);
  assert.equal(shouldShowBackupReminder('', true, nowMs, AUTO_BACKUP_INTERVAL_DAYS), true);
});

test('computeStorageBreakdown sums bytes accurately and returns top 5 largest files', () => {
  const breakdown = computeStorageBreakdown({
    pdfBytes: 1000,
    indexBytes: 250,
    mediaBytes: 500,
    dbRecordsBytes: 120,
    quotaBytes: 50000,
    files: [
      { id: '1', name: 'small.pdf', sizeBytes: 10 },
      { id: '2', name: 'huge.pdf', sizeBytes: 900 },
      { id: '3', name: 'mid1.pdf', sizeBytes: 300 },
      { id: '4', name: 'mid2.pdf', sizeBytes: 400 },
      { id: '5', name: 'mid3.pdf', sizeBytes: 500 },
      { id: '6', name: 'mid4.pdf', sizeBytes: 200 },
      { id: '7', name: 'zero.pdf', sizeBytes: 0 },
    ],
  });

  assert.equal(breakdown.totalBytes, 1870);
  assert.equal(breakdown.topFiles.length, 5);
  assert.deepEqual(
    breakdown.topFiles.map((f) => f.id),
    ['2', '5', '4', '3', '6']
  );
});

test('sanitizeDiagnosticText strips API keys, Bearer tokens, JWTs, query tokens, and emails', () => {
  const raw = [
    'Failed fetch https://example.com/api?api_key=SECRET123&token=abcXYZ',
    'Google key AIzaSyD_EXAMPLE_KEY_1234567890123456',
    'OpenAI key sk-1234567890abcdef1234567890',
    'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.signature_part_here',
    'User student.name@university.edu.ye failed login',
  ].join(' | ');

  const sanitized = sanitizeDiagnosticText(raw);
  assert.ok(!sanitized.includes('SECRET123'));
  assert.ok(!sanitized.includes('abcXYZ'));
  assert.ok(!sanitized.includes('AIzaSyD_EXAMPLE_KEY_1234567890123456'));
  assert.ok(!sanitized.includes('sk-1234567890abcdef1234567890'));
  assert.ok(!sanitized.includes('eyJhbGciOiJIUzI1NiJ9'));
  assert.ok(!sanitized.includes('student.name@university.edu.ye'));
});

test('buildDiagnosticReport includes version, UA, and sanitized errors with no leaks', () => {
  const report = buildDiagnosticReport({
    version: '1.2.3',
    userAgent: 'Mozilla/5.0 TestBrowser',
    language: 'ar',
    online: false,
    platform: 'Linux',
    errors: [
      {
        at: '2026-12-20T10:00:00.000Z',
        source: 'error',
        message: 'Error for secret@test.com with Bearer superSecretToken123',
      },
    ],
  });

  assert.ok(report.includes('App Version: 1.2.3'));
  assert.ok(report.includes('Online: no'));
  assert.ok(report.includes('Mozilla/5.0 TestBrowser'));
  assert.ok(!report.includes('secret@test.com'));
  assert.ok(!report.includes('superSecretToken123'));
});
