import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyMicrophoneError,
  detectDirectCaptureAvailability,
  encodePcm16ChunksToWavBlob,
  encodePcm16ChunksToWavBytes,
  formatInAppMicError,
  startResilientAudioCapture,
} from '../../core/audioRecorder.ts';

test('encodePcm16ChunksToWavBytes produces a valid RIFF/WAVE 16-bit mono PCM payload', () => {
  const chunk1 = new Float32Array([0, 0.5, -0.5, 1.5, -1.5]);
  const chunk2 = new Float32Array([0.25, -0.25]);
  const bytes = encodePcm16ChunksToWavBytes([chunk1, chunk2], 16000);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Header checks: RIFF + WAVE + fmt + data
  assert.equal(String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]), 'RIFF');
  assert.equal(String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]), 'WAVE');
  assert.equal(String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]), 'fmt ');
  assert.equal(String.fromCharCode(bytes[36], bytes[37], bytes[38], bytes[39]), 'data');

  const sampleCount = chunk1.length + chunk2.length;
  assert.equal(bytes.byteLength, 44 + sampleCount * 2);
  assert.equal(view.getUint32(4, true), 36 + sampleCount * 2);
  assert.equal(view.getUint16(20, true), 1); // PCM
  assert.equal(view.getUint16(22, true), 1); // Mono
  assert.equal(view.getUint32(24, true), 16000); // Sample rate
  assert.equal(view.getUint16(34, true), 16); // Bits per sample
  assert.equal(view.getUint32(40, true), sampleCount * 2); // Data size

  // Clamped +1.5 -> +32767, -1.5 -> -32768
  assert.equal(view.getInt16(44, true), 0);
  assert.equal(view.getInt16(44 + 3 * 2, true), 32767);
  assert.equal(view.getInt16(44 + 4 * 2, true), -32768);

  const blob = encodePcm16ChunksToWavBlob([chunk1], 16000);
  assert.equal(blob.type, 'audio/wav');
  assert.equal(blob.size, 44 + chunk1.length * 2);
});

test('classifyMicrophoneError distinguishes permission, iframe block, busy mic, and missing hardware', () => {
  const deniedEmbedded = classifyMicrophoneError(
    Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }),
    { isAr: true, embedded: true }
  );
  assert.equal(deniedEmbedded.kind, 'permission');
  assert.equal(deniedEmbedded.blockedByPermission, true);
  assert.match(deniedEmbedded.message, /مسجل الهاتف/);

  const deniedStandalone = classifyMicrophoneError(
    Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }),
    { isAr: false, embedded: false }
  );
  assert.equal(deniedStandalone.kind, 'permission');
  assert.equal(deniedStandalone.blockedByPermission, true);
  assert.match(deniedStandalone.message, /site settings/i);

  const notFound = classifyMicrophoneError(
    Object.assign(new Error('Requested device not found'), { name: 'NotFoundError' }),
    { isAr: true, embedded: false }
  );
  assert.equal(notFound.kind, 'not_found');
  assert.equal(notFound.blockedByPermission, false);

  const busy = classifyMicrophoneError(
    Object.assign(new Error('Could not start audio source'), { name: 'NotReadableError' }),
    { isAr: true, embedded: true }
  );
  assert.equal(busy.kind, 'busy');
  assert.equal(busy.blockedByPermission, false);
});

test('detectDirectCaptureAvailability falls back safely when navigator.mediaDevices is unavailable', () => {
  const avail = detectDirectCaptureAvailability('microphone');
  assert.equal(avail.hasGetUserMedia, false);
  assert.equal(avail.shouldUseNativeCaptureDirectly, true);
});

test('formatInAppMicError provides direct in-app guidance for embedded vs standalone contexts', () => {
  const embeddedErr = formatInAppMicError(
    Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }),
    { isAr: true, embedded: true }
  );
  assert.equal(embeddedErr.kind, 'permission');
  assert.equal(embeddedErr.embedded, true);
  assert.match(embeddedErr.message, /نافذة مستقلة/);

  const standaloneErr = formatInAppMicError(
    Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }),
    { isAr: true, embedded: false }
  );
  assert.equal(standaloneErr.kind, 'permission');
  assert.equal(standaloneErr.embedded, false);
  assert.doesNotMatch(standaloneErr.message, /مسجل الهاتف/);
});

test('startResilientAudioCapture retries MediaRecorder without mimeType when preferred mime fails on start()', async () => {
  const origNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const origMediaRecorder = (globalThis as Record<string, unknown>).MediaRecorder;

  let stoppedTracks = 0;
  const fakeTrack = {
    enabled: true,
    stop: () => {
      stoppedTracks += 1;
    },
  };
  const fakeStream = {
    getAudioTracks: () => [fakeTrack],
    getTracks: () => [fakeTrack],
  } as unknown as MediaStream;

  const constructorMimes: Array<string | undefined> = [];
  class MockMediaRecorder {
    static isTypeSupported = (m: string) => m === 'audio/webm;codecs=opus';
    mimeType: string;
    state: 'inactive' | 'recording' = 'inactive';
    ondataavailable: ((ev: { data: Blob }) => void) | null = null;
    onerror: (() => void) | null = null;
    onstop: (() => void) | null = null;

    constructor(_stream: MediaStream, opts?: { mimeType?: string }) {
      constructorMimes.push(opts?.mimeType);
      this.mimeType = opts?.mimeType || 'audio/webm';
    }

    start() {
      if (this.mimeType === 'audio/webm;codecs=opus') {
        throw new Error('Unsupported codec on start');
      }
      this.state = 'recording';
    }

    stop() {
      this.state = 'inactive';
      this.ondataavailable?.({ data: new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/webm' }) });
      this.onstop?.();
    }
  }

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      mediaDevices: {
        getUserMedia: async () => fakeStream,
      },
    },
  });
  (globalThis as Record<string, unknown>).MediaRecorder = MockMediaRecorder;

  try {
    const session = await startResilientAudioCapture();
    assert.deepEqual(constructorMimes, ['audio/webm;codecs=opus', undefined]);
    const captured = await session.stop();
    assert.ok(captured);
    if (!captured) throw new Error('Expected captured audio session result');
    assert.equal(captured.engine, 'media-recorder');
    assert.equal(captured.blob.size, 4);
    assert.equal(stoppedTracks, 1);
  } finally {
    if (origNav) {
      Object.defineProperty(globalThis, 'navigator', origNav);
    }
    if (origMediaRecorder === undefined) {
      delete (globalThis as Record<string, unknown>).MediaRecorder;
    } else {
      (globalThis as Record<string, unknown>).MediaRecorder = origMediaRecorder;
    }
  }
});
