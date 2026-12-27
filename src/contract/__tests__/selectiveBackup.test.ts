import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKUP_CATEGORIES,
  DEFAULT_EXPORT_SELECTION,
  createSelectionFromManifest,
  formatBackupBytes,
  isAnyCategorySelected,
  summarizeBackupPayload,
} from '../../core/selectiveBackup.ts';

test('BACKUP_CATEGORIES exposes all 5 user-selectable categories including offline packs', () => {
  const keys = BACKUP_CATEGORIES.map((c) => c.key);
  assert.deepEqual(keys, [
    'workspace',
    'planner',
    'pdfFiles',
    'translationData',
    'translationPacks',
  ]);
  assert.equal(DEFAULT_EXPORT_SELECTION.workspace, true);
  assert.equal(DEFAULT_EXPORT_SELECTION.planner, true);
  assert.equal(DEFAULT_EXPORT_SELECTION.pdfFiles, true);
  assert.equal(DEFAULT_EXPORT_SELECTION.translationData, true);
  assert.equal(DEFAULT_EXPORT_SELECTION.translationPacks, false);
});

test('isAnyCategorySelected returns false only when every category is unchecked', () => {
  assert.equal(isAnyCategorySelected(DEFAULT_EXPORT_SELECTION), true);
  assert.equal(
    isAnyCategorySelected({
      workspace: false,
      planner: false,
      pdfFiles: false,
      translationData: false,
      translationPacks: false,
    }),
    false
  );
  assert.equal(
    isAnyCategorySelected({
      workspace: false,
      planner: false,
      pdfFiles: false,
      translationData: false,
      translationPacks: true,
    }),
    true
  );
});

test('summarizeBackupPayload detects legacy v3 backup accurately', () => {
  const manifest = summarizeBackupPayload({
    format: 'smax-full-backup-v3',
    exportedAt: '2026-12-26T10:00:00.000Z',
    settings: { language: 'ar' },
    data: {
      subjects: [{ id: 's1' }, { id: 's2' }],
      documents: [{ id: 'd1' }],
      tasks: [{ id: 't1' }],
      plannerData: { plans: [{ id: 'p1', lectures: [{ id: 'l1' }, { id: 'l2' }] }], events: [{ id: 'e1' }] },
      pdfFiles: [{ contentHash: 'abc', dataBase64: 'AAAA' }],
    },
  });

  assert.equal(manifest.format, 'smax-full-backup-v3');
  assert.equal(manifest.isZip, false);
  assert.equal(manifest.categories.workspace.present, true);
  assert.equal(manifest.categories.workspace.count, 3);
  assert.equal(manifest.categories.planner.present, true);
  assert.equal(manifest.categories.planner.count, 5);
  assert.equal(manifest.categories.pdfFiles.present, true);
  assert.equal(manifest.categories.pdfFiles.count, 1);
  assert.equal(manifest.categories.translationData.present, false);
  assert.equal(manifest.categories.translationPacks.present, false);
});

test('summarizeBackupPayload detects selective v4 ZIP archive with translation data and binary packs', () => {
  const manifest = summarizeBackupPayload(
    {
      format: 'smax-backup-v4',
      exportedAt: '2026-12-26T12:00:00.000Z',
      categories: {
        workspace: false,
        planner: true,
        pdfFiles: false,
        translationData: true,
      },
      data: {
        tasks: [{ id: 't1' }],
        translationData: {
          memoryRaw: JSON.stringify({ 'hello||ar': 'مرحبا', 'force||ar': 'القوة' }),
          historyRaw: JSON.stringify([{ id: 'h1' }]),
          enginePref: 'offline',
        },
      },
    },
    {
      isZip: true,
      neuralPackIds: ['bergamot-en-ar'],
      packEntries: [
        {
          url: 'https://example.com/model.bin',
          fileName: 'bergamot/entry_0.bin',
          contentType: 'application/octet-stream',
          sizeBytes: 24_000_000,
        },
        {
          url: 'https://example.com/vocab.spm',
          fileName: 'bergamot/entry_1.bin',
          contentType: 'application/octet-stream',
          sizeBytes: 1_000_000,
        },
      ],
    }
  );

  assert.equal(manifest.format, 'smax-backup-v4');
  assert.equal(manifest.isZip, true);
  assert.equal(manifest.categories.workspace.present, false);
  assert.equal(manifest.categories.planner.present, true);
  assert.equal(manifest.categories.pdfFiles.present, false);
  assert.equal(manifest.categories.translationData.present, true);
  assert.equal(manifest.categories.translationData.count, 3);
  assert.equal(manifest.categories.translationPacks.present, true);
  assert.equal(manifest.categories.translationPacks.count, 1);
  assert.equal(manifest.categories.translationPacks.bytes, 25_000_000);

  const selection = createSelectionFromManifest(manifest);
  assert.deepEqual(selection, {
    workspace: false,
    planner: true,
    pdfFiles: false,
    translationData: true,
    translationPacks: true,
  });
});

test('formatBackupBytes formats B, KB, and MB cleanly', () => {
  assert.equal(formatBackupBytes(0), '0 B');
  assert.equal(formatBackupBytes(512), '512 B');
  assert.equal(formatBackupBytes(1536), '1.5 KB');
  assert.equal(formatBackupBytes(26 * 1024 * 1024), '26.0 MB');
});
