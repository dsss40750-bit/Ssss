import assert from 'node:assert/strict';
import {
  annotationToPdfPin,
  findUnmigratedLegacyPins,
  pdfPinToAnnotationInput,
  type UnifiedPdfPinItem,
} from '../../core/annotationSync.ts';
import type { Annotation } from '../types.ts';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`✓ ${name}`);
}

test('annotationToPdfPin converts AI and calculator notes from smax_local_db accurately', () => {
  const ann: Annotation = {
    id: 'ann-calc-1',
    documentId: 'doc-1',
    page: 4,
    kind: 'calc',
    x: 0.5,
    y: 0.45,
    w: 0.05,
    h: 0.05,
    rects: [],
    color: '#0284c7',
    title: '2+2 = 4',
    body: 'حساب مسجل من الحاسبة العلمية في الصفحة 4',
    locked: false,
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
    deviceId: 'dev-1',
    rev: 1,
    deletedAt: null,
  };

  const pin = annotationToPdfPin(ann);
  assert.equal(pin.id, 'ann-calc-1');
  assert.equal(pin.pageNumber, 4);
  assert.equal(pin.xPct, 50);
  assert.equal(pin.yPct, 45);
  assert.equal(pin.kind, 'calc');
  assert.equal(pin.label, '2+2 = 4');
  assert.equal(pin.content, 'حساب مسجل من الحاسبة العلمية في الصفحة 4');
});

test('pdfPinToAnnotationInput round-trips stamp and media metadata without loss', () => {
  const original: UnifiedPdfPinItem = {
    id: 'pin-voice-9',
    pageNumber: 7,
    xPct: 24.5,
    yPct: 81.25,
    kind: 'voice',
    label: 'تسجيل صوتي',
    content: 'شرح الدالة',
    mediaId: 'media-123',
    fileName: 'note.webm',
    fileMime: 'audio/webm',
    sizeBytes: 4096,
    durationSec: 12,
    createdAt: 1700000000000,
  };

  const input = pdfPinToAnnotationInput(original, 'doc-7', { markAsLegacyId: original.id });
  assert.equal(input.kind, 'audio');
  assert.equal(input.documentId, 'doc-7');
  assert.equal(input.payload?.pinKind, 'voice');
  assert.equal(input.payload?.legacyPinId, 'pin-voice-9');
  assert.equal(input.payload?.mediaId, 'media-123');

  const roundTrip = annotationToPdfPin({
    ...input,
    id: input.id || 'pin-voice-9',
    createdAt: new Date(original.createdAt).toISOString(),
    updatedAt: new Date(original.createdAt).toISOString(),
    deviceId: 'dev-1',
    rev: 1,
    deletedAt: null,
  });
  assert.equal(roundTrip.kind, 'voice');
  assert.equal(roundTrip.mediaId, 'media-123');
  assert.equal(roundTrip.durationSec, 12);
  assert.ok(Math.abs(roundTrip.xPct - 24.5) < 0.001);
  assert.ok(Math.abs(roundTrip.yPct - 81.25) < 0.001);
});

test('findUnmigratedLegacyPins skips active and soft-deleted existing annotations', () => {
  const legacy: UnifiedPdfPinItem[] = [
    { id: 'pin-1', pageNumber: 1, xPct: 10, yPct: 20, kind: 'note', label: 'A', createdAt: 1 },
    { id: 'pin-2', pageNumber: 2, xPct: 30, yPct: 40, kind: 'stamp', label: 'B', createdAt: 2 },
    { id: 'pin-3', pageNumber: 3, xPct: 50, yPct: 60, kind: 'note', label: 'C', createdAt: 3 },
  ];

  const existing: Annotation[] = [
    {
      id: 'pin-1',
      documentId: 'doc-1',
      page: 1,
      kind: 'note',
      x: 0.1,
      y: 0.2,
      w: 0.05,
      h: 0.05,
      rects: [],
      color: '#0284c7',
      title: 'A',
      body: '',
      locked: false,
      createdAt: '2026-10-01T00:00:00.000Z',
      updatedAt: '2026-10-01T00:00:00.000Z',
      deviceId: 'dev-1',
      rev: 1,
      deletedAt: '2026-10-02T00:00:00.000Z', // soft-deleted: must NOT resurrect
    },
    {
      id: 'new-uuid-for-pin-2',
      documentId: 'doc-1',
      page: 2,
      kind: 'note',
      x: 0.3,
      y: 0.4,
      w: 0.05,
      h: 0.05,
      rects: [],
      color: '#d97706',
      title: 'B',
      body: '',
      locked: false,
      payload: { legacyPinId: 'pin-2' },
      createdAt: '2026-10-01T00:00:00.000Z',
      updatedAt: '2026-10-01T00:00:00.000Z',
      deviceId: 'dev-1',
      rev: 1,
      deletedAt: null,
    },
  ];

  const unmigrated = findUnmigratedLegacyPins(legacy, existing);
  assert.equal(unmigrated.length, 1);
  assert.equal(unmigrated[0]?.id, 'pin-3');
});

console.log(`\nAll ${passed} annotationSync tests passed.`);
