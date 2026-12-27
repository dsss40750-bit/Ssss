export interface CapturedAudioResult {
  blob: Blob;
  mimeType: string;
  durationSec: number;
  engine: 'media-recorder' | 'pcm-wav';
}

export interface MicErrorDiagnostic {
  kind: 'permission' | 'not_found' | 'busy' | 'unsupported' | 'empty' | 'unknown';
  blockedByPermission: boolean;
  message: string;
}

export interface ResilientAudioSession {
  stop: () => Promise<CapturedAudioResult | null>;
  cancel: () => void;
}

export interface DirectCaptureAvailability {
  hasGetUserMedia: boolean;
  policyBlocked: boolean;
  shouldUseNativeCaptureDirectly: boolean;
}

export function isEmbeddedIframeContext(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export function detectDirectCaptureAvailability(
  feature: 'microphone' | 'camera' = 'microphone'
): DirectCaptureAvailability {
  const hasGetUserMedia =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices) &&
    typeof navigator.mediaDevices.getUserMedia === 'function';

  let policyBlocked = false;
  if (typeof document !== 'undefined') {
    try {
      const docAny = document as unknown as {
        permissionsPolicy?: { allowsFeature?: (name: string) => boolean };
        featurePolicy?: { allowsFeature?: (name: string) => boolean };
      };
      const allowsPermissions = docAny.permissionsPolicy?.allowsFeature?.(feature);
      const allowsFeature = docAny.featurePolicy?.allowsFeature?.(feature);
      if (allowsPermissions === false || allowsFeature === false) {
        policyBlocked = true;
      }
    } catch {
      // ignore non-standard policy query errors
    }
  }

  return {
    hasGetUserMedia,
    policyBlocked,
    shouldUseNativeCaptureDirectly: !hasGetUserMedia || policyBlocked,
  };
}

export async function probeMediaPermissionState(
  feature: 'microphone' | 'camera' = 'microphone'
): Promise<'granted' | 'prompt' | 'denied' | 'unknown'> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
    return 'unknown';
  }
  try {
    const status = await navigator.permissions.query({ name: feature as PermissionName });
    if (status.state === 'granted' || status.state === 'prompt' || status.state === 'denied') {
      return status.state;
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

export function pickSupportedAudioMimeType(): string {
  if (
    typeof MediaRecorder === 'undefined' ||
    typeof MediaRecorder.isTypeSupported !== 'function'
  ) {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/aac',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // ignore invalid MIME queries on strict browsers
    }
  }
  return '';
}

export function classifyMicrophoneError(
  err: unknown,
  options?: { isAr?: boolean; embedded?: boolean }
): MicErrorDiagnostic {
  const isAr = options?.isAr ?? true;
  const embedded = options?.embedded ?? isEmbeddedIframeContext();
  const rawName =
    err && typeof err === 'object' && 'name' in err
      ? String((err as { name?: unknown }).name || '')
      : '';
  const rawMessage = err instanceof Error ? err.message : String(err || '');
  const lowerMsg = rawMessage.toLowerCase();

  if (rawName === 'UnsupportedMediaDevices' || lowerMsg.includes('mediadevices')) {
    return {
      kind: 'unsupported',
      blockedByPermission: true,
      message: isAr
        ? 'اضغط على زر التسجيل لفتح مسجل الهاتف مباشرة بدون مغادرة الصفحة، أو أرفق ملفاً صوتياً.'
        : 'Tap Record to launch your device audio recorder directly without leaving this page, or upload an audio file.',
    };
  }

  if (
    rawName === 'NotAllowedError' ||
    rawName === 'PermissionDeniedError' ||
    rawName === 'SecurityError' ||
    lowerMsg.includes('permission denied') ||
    lowerMsg.includes('not allowed')
  ) {
    return {
      kind: 'permission',
      blockedByPermission: true,
      message: isAr
        ? embedded
          ? 'المعاينة المدمجة لا تسمح بالميكروفون المباشر؛ اضغط على «تسجيل عبر مسجل الهاتف» للتسجيل فوراً في نفس الصفحة.'
          : 'تم حظر إذن الميكروفون في المتصفح؛ اضغط على «تسجيل عبر مسجل الهاتف» للتسجيل فوراً أو فعّل الإذن من إعدادات الموقع.'
        : embedded
          ? 'Embedded preview blocks direct mic capture; tap Record with device app to record immediately without leaving.'
          : 'Microphone permission was denied; tap Record with device app to record immediately or enable permission in site settings.',
    };
  }

  if (rawName === 'NotFoundError' || rawName === 'DevicesNotFoundError') {
    return {
      kind: 'not_found',
      blockedByPermission: false,
      message: isAr
        ? 'لم يتم العثور على ميكروفون متصل بهذا الجهاز؛ يمكنك إرفاق ملف صوتي من جهازك.'
        : 'No microphone was found on this device; you can attach an audio file instead.',
    };
  }

  if (
    rawName === 'NotReadableError' ||
    rawName === 'TrackStartError' ||
    rawName === 'AbortError'
  ) {
    return {
      kind: 'busy',
      blockedByPermission: false,
      message: isAr
        ? 'الميكروفون قيد الاستخدام من تطبيق آخر أو تعذر تشغيله حالياً. أغلق التطبيقات الأخرى التي تستخدم الصوت ثم حاول مرة أخرى.'
        : 'Microphone is busy or unavailable in another app. Close other audio apps and try again.',
    };
  }

  return {
    kind: 'unknown',
    blockedByPermission: embedded,
    message: isAr
      ? 'اضغط على «تسجيل عبر مسجل الهاتف» للتسجيل فوراً في نفس الصفحة أو اختر ملفاً صوتياً.'
      : 'Tap Record with device app to record immediately without leaving, or choose an audio file.',
  };
}

export function formatInAppMicError(
  err: unknown,
  options?: { isAr?: boolean; embedded?: boolean }
): { kind: MicErrorDiagnostic['kind']; embedded: boolean; insecureContext: boolean; message: string } {
  const isAr = options?.isAr ?? true;
  const embedded = options?.embedded ?? isEmbeddedIframeContext();
  const insecureContext =
    typeof window !== 'undefined' && window.isSecureContext === false;
  const base = classifyMicrophoneError(err, { isAr, embedded });

  if (insecureContext) {
    return {
      kind: 'unsupported',
      embedded,
      insecureContext: true,
      message: isAr
        ? 'تسجيل الصوت المباشر يتطلب فتح التطبيق عبر رابط آمن (HTTPS). يمكنك فتحه بالرابط الآمن أو إرفاق ملف صوتي.'
        : 'Direct microphone recording requires a secure (HTTPS) connection. Open via HTTPS or attach an audio file.',
    };
  }

  if (base.kind === 'permission' || base.kind === 'unsupported') {
    return {
      kind: base.kind,
      embedded,
      insecureContext: false,
      message: isAr
        ? embedded
          ? 'المعاينة المدمجة لا تمنح إذن الميكروفون. افتح التطبيق في نافذة مستقلة أو اسمح بالميكروفون من إعدادات المتصفح ثم أعد المحاولة.'
          : 'المتصفح أو التطبيق منع تشغيل الميكروفون. فعّل إذن الميكروفون من إعدادات الموقع/التطبيق ثم اضغط إعادة المحاولة، أو أرفق ملفاً صوتياً.'
        : embedded
          ? 'Embedded preview blocks direct microphone access. Open in a standalone window or allow mic permission, then retry.'
          : 'Microphone access was blocked. Allow microphone permission in browser/app settings and retry, or attach an audio file.',
    };
  }

  return {
    kind: base.kind,
    embedded,
    insecureContext: false,
    message: base.message,
  };
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

export function encodePcm16ChunksToWavBytes(
  chunks: readonly Float32Array[],
  sampleRate: number
): Uint8Array {
  const safeRate = Math.max(8000, Math.min(96000, Math.round(sampleRate || 16000)));
  let totalSamples = 0;
  for (const chunk of chunks) {
    totalSamples += chunk.length;
  }

  const dataByteLength = totalSamples * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // PCM format = 1
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, safeRate, true);
  view.setUint32(28, safeRate * 2, true); // Byte rate = sampleRate * numChannels * bitsPerSample/8
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      const s = Math.max(-1, Math.min(1, chunk[i] || 0));
      const int16 = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
      view.setInt16(offset, int16, true);
      offset += 2;
    }
  }

  return new Uint8Array(buffer);
}

export function encodePcm16ChunksToWavBlob(
  chunks: readonly Float32Array[],
  sampleRate: number
): Blob {
  const bytes = encodePcm16ChunksToWavBytes(chunks, sampleRate);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], { type: 'audio/wav' });
}

interface PcmTapHandle {
  stopAndRead: () => { chunks: Float32Array[]; sampleRate: number };
  dispose: () => void;
}

const MAX_PCM_SAMPLES = 16_000_000; // ~5.5 min @ 48kHz safety cap

function createAndResumeAudioContext(): AudioContext | null {
  try {
    const AudioCtx =
      typeof window !== 'undefined'
        ? window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    return ctx;
  } catch {
    return null;
  }
}

function attachOptionalPcmTap(
  stream: MediaStream,
  existingCtx?: AudioContext | null
): PcmTapHandle | null {
  let ctx: AudioContext | null = existingCtx || null;
  try {
    if (!ctx || ctx.state === 'closed') {
      ctx = createAndResumeAudioContext();
    }
    if (!ctx) return null;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const source = ctx.createMediaStreamSource(stream);
    // ScriptProcessorNode remains the widest cross-browser capture fallback without custom AudioWorklet blobs
    const processor = ctx.createScriptProcessor(4096, 1, 1);
    const silentGain = ctx.createGain();
    silentGain.gain.value = 0;

    const chunks: Float32Array[] = [];
    let collectedSamples = 0;
    let disposed = false;

    processor.onaudioprocess = (event: AudioProcessingEvent) => {
      if (disposed || collectedSamples >= MAX_PCM_SAMPLES) return;
      const input = event.inputBuffer.getChannelData(0);
      if (!input || input.length === 0) return;
      const copy = new Float32Array(input.length);
      copy.set(input);
      chunks.push(copy);
      collectedSamples += copy.length;
    };

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(ctx.destination);

    const sampleRate = ctx.sampleRate || 44100;

    const dispose = () => {
      if (disposed) return;
      disposed = true;
      try {
        processor.onaudioprocess = null;
        source.disconnect();
        processor.disconnect();
        silentGain.disconnect();
      } catch {
        // ignore disconnect failures
      }
      if (ctx && ctx.state !== 'closed') {
        void ctx.close().catch(() => {});
      }
    };

    return {
      stopAndRead: () => {
        const snapshot = chunks.slice();
        dispose();
        return { chunks: snapshot, sampleRate };
      },
      dispose,
    };
  } catch {
    if (ctx && ctx.state !== 'closed') {
      void ctx.close().catch(() => {});
    }
    return null;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, timeoutError: Error): Promise<T> {
  if (typeof window === 'undefined') return promise;
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(timeoutError), ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export async function acquireMicrophoneStream(): Promise<MediaStream> {
  const timeoutErr = new Error('Microphone request timed out');
  timeoutErr.name = 'NotReadableError';

  if (
    typeof navigator !== 'undefined' &&
    navigator.mediaDevices &&
    typeof navigator.mediaDevices.getUserMedia === 'function'
  ) {
    try {
      return await withTimeout(
        navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        }),
        20_000,
        timeoutErr
      );
    } catch (err) {
      const name =
        err && typeof err === 'object' && 'name' in err
          ? String((err as { name?: unknown }).name)
          : '';
      if (
        name === 'NotAllowedError' ||
        name === 'PermissionDeniedError' ||
        name === 'SecurityError' ||
        name === 'NotFoundError' ||
        name === 'DevicesNotFoundError'
      ) {
        throw err;
      }
      return await withTimeout(
        navigator.mediaDevices.getUserMedia({ audio: true }),
        20_000,
        timeoutErr
      );
    }
  }

  // Legacy prefixed getUserMedia fallback for older WebViews
  if (typeof navigator !== 'undefined') {
    type LegacyGetUserMedia = (
      constraints: MediaStreamConstraints,
      success: (stream: MediaStream) => void,
      failure: (err: unknown) => void
    ) => void;
    const legacyNav = navigator as unknown as {
      getUserMedia?: LegacyGetUserMedia;
      webkitGetUserMedia?: LegacyGetUserMedia;
      mozGetUserMedia?: LegacyGetUserMedia;
    };
    const legacyFn =
      legacyNav.getUserMedia || legacyNav.webkitGetUserMedia || legacyNav.mozGetUserMedia;
    if (typeof legacyFn === 'function') {
      return await withTimeout(
        new Promise<MediaStream>((resolve, reject) => {
          legacyFn.call(navigator, { audio: true }, resolve, reject);
        }),
        20_000,
        timeoutErr
      );
    }
  }

  const unsupportedErr = new Error('MediaDevices getUserMedia unavailable');
  unsupportedErr.name = 'UnsupportedMediaDevices';
  throw unsupportedErr;
}

export async function startResilientAudioCapture(): Promise<ResilientAudioSession> {
  // Pre-unlock AudioContext synchronously during user gesture before awaiting getUserMedia
  const preUnlockedCtx = createAndResumeAudioContext();
  let stream: MediaStream;
  try {
    stream = await acquireMicrophoneStream();
  } catch (err) {
    if (preUnlockedCtx && preUnlockedCtx.state !== 'closed') {
      void preUnlockedCtx.close().catch(() => {});
    }
    throw err;
  }

  for (const track of stream.getAudioTracks()) {
    try {
      track.enabled = true;
    } catch {
      // ignore read-only track errors
    }
  }

  const startedAtMs = Date.now();
  const extraStreams: MediaStream[] = [];
  let pcmTap: PcmTapHandle | null = null;

  const stopAllTracks = () => {
    for (const s of [stream, ...extraStreams]) {
      for (const track of s.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
    }
  };

  let recorder: MediaRecorder | null = null;
  let preferredMime = pickSupportedAudioMimeType();
  const chunks: BlobPart[] = [];
  let recorderFailed = false;
  let cleanedUp = false;

  const cleanupResources = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    stopAllTracks();
    pcmTap?.dispose();
    if (!pcmTap && preUnlockedCtx && preUnlockedCtx.state !== 'closed') {
      void preUnlockedCtx.close().catch(() => {});
    }
  };

  const tryCreateAndStartRecorder = (mime: string): MediaRecorder | null => {
    try {
      const candidate = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);

      candidate.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
        }
      };

      candidate.onerror = () => {
        recorderFailed = true;
        if (!pcmTap) {
          pcmTap = attachOptionalPcmTap(stream, preUnlockedCtx);
        }
      };

      try {
        candidate.start(250);
        return candidate;
      } catch {
        try {
          candidate.start();
          return candidate;
        } catch {
          candidate.ondataavailable = null;
          candidate.onerror = null;
          return null;
        }
      }
    } catch {
      return null;
    }
  };

  if (typeof MediaRecorder !== 'undefined') {
    if (preferredMime) {
      recorder = tryCreateAndStartRecorder(preferredMime);
    }
    if (!recorder) {
      preferredMime = '';
      recorder = tryCreateAndStartRecorder('');
    }
    if (!recorder) {
      recorderFailed = true;
    }
  }

  // Parallel PCM WAV tap on a cloned stream prevents single-consumer contention while guaranteeing audio capture
  if (!recorder || recorderFailed) {
    pcmTap = attachOptionalPcmTap(stream, preUnlockedCtx);
  } else if (typeof stream.clone === 'function') {
    try {
      const cloned = stream.clone();
      extraStreams.push(cloned);
      pcmTap = attachOptionalPcmTap(cloned, preUnlockedCtx);
    } catch {
      // Ignore clone failures; MediaRecorder handles capture
    }
  }

  if (!pcmTap && preUnlockedCtx && preUnlockedCtx.state !== 'closed') {
    void preUnlockedCtx.close().catch(() => {});
  }

  if (!recorder && !pcmTap) {
    cleanupResources();
    const unsupportedErr = new Error('MediaRecorder and AudioContext unavailable');
    unsupportedErr.name = 'UnsupportedMediaDevices';
    throw unsupportedErr;
  }

  const cancel = () => {
    if (recorder) {
      recorder.onstop = null;
      recorder.onerror = null;
      recorder.ondataavailable = null;
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
    }
    cleanupResources();
  };

  const stop = async (): Promise<CapturedAudioResult | null> => {
    const durationSec = Math.max(1, Math.round((Date.now() - startedAtMs) / 1000));

    if (!recorder || recorderFailed || recorder.state === 'inactive') {
      if (recorder && !recorderFailed && chunks.length > 0) {
        const finalMime =
          (recorder.mimeType || preferredMime || 'audio/webm').split(';')[0].trim() ||
          'audio/webm';
        const blob = new Blob(chunks, { type: finalMime });
        if (blob.size > 0) {
          cleanupResources();
          return {
            blob,
            mimeType: finalMime,
            durationSec,
            engine: 'media-recorder',
          };
        }
      }
      const pcm = pcmTap?.stopAndRead();
      cleanupResources();
      if (pcm && pcm.chunks.length > 0) {
        const wavBlob = encodePcm16ChunksToWavBlob(pcm.chunks, pcm.sampleRate);
        if (wavBlob.size > 44) {
          return {
            blob: wavBlob,
            mimeType: 'audio/wav',
            durationSec,
            engine: 'pcm-wav',
          };
        }
      }
      return null;
    }

    const activeRecorder = recorder;
    return await new Promise<CapturedAudioResult | null>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        globalThis.clearTimeout(safetyTimer);
        activeRecorder.onstop = null;

        if (!recorderFailed && chunks.length > 0) {
          const finalMime =
            (activeRecorder.mimeType || preferredMime || 'audio/webm').split(';')[0].trim() ||
            'audio/webm';
          const blob = new Blob(chunks, { type: finalMime });
          if (blob.size > 0) {
            cleanupResources();
            resolve({
              blob,
              mimeType: finalMime,
              durationSec,
              engine: 'media-recorder',
            });
            return;
          }
        }

        const pcm = pcmTap?.stopAndRead();
        cleanupResources();
        if (pcm && pcm.chunks.length > 0) {
          const wavBlob = encodePcm16ChunksToWavBlob(pcm.chunks, pcm.sampleRate);
          if (wavBlob.size > 44) {
            resolve({
              blob: wavBlob,
              mimeType: 'audio/wav',
              durationSec,
              engine: 'pcm-wav',
            });
            return;
          }
        }
        resolve(null);
      };

      const safetyTimer = globalThis.setTimeout(() => {
        finish();
      }, 2000);

      activeRecorder.onstop = () => finish();

      try {
        activeRecorder.stop();
      } catch {
        finish();
      }
    });
  };

  return { stop, cancel };
}
