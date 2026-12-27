import { getMediaBlob } from './db.ts';

export interface ScopedMediaObject {
  url: string;
  mimeType: string;
  sizeBytes: number;
  durationSec?: number;
  width?: number;
  height?: number;
}

/**
 * Loads a media Blob from IndexedDB and creates a scoped ObjectURL strictly
 * when opening a sticker modal. The caller MUST revoke `url` via URL.revokeObjectURL
 * as soon as the modal closes.
 */
export async function createScopedMediaObjectUrl(
  mediaId: string
): Promise<ScopedMediaObject | null> {
  if (!mediaId) return null;
  const record = await getMediaBlob(mediaId);
  if (!record) return null;
  const url = URL.createObjectURL(record.blob);
  return {
    url,
    mimeType: record.mimeType,
    sizeBytes: record.sizeBytes ?? record.blob.size,
    durationSec: record.durationSec,
    width: record.width,
    height: record.height,
  };
}

export function revokeScopedMediaUrl(url: string | null | undefined): void {
  if (url && url.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }
}

export function getSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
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
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

export function formatDurationSeconds(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

export function formatMediaBytes(bytes: number | undefined): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function probeMediaMetadata(
  file: Blob,
  kind: 'audio' | 'video'
): Promise<{ durationSec: number; width?: number; height?: number }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    return await new Promise((resolve) => {
      const el = document.createElement(kind);
      el.preload = 'metadata';

      const finish = (meta: { durationSec: number; width?: number; height?: number }) => {
        el.onloadedmetadata = null;
        el.onerror = null;
        el.removeAttribute('src');
        el.load();
        resolve(meta);
      };

      const timeoutId = window.setTimeout(() => finish({ durationSec: 0 }), 2500);

      el.onloadedmetadata = () => {
        window.clearTimeout(timeoutId);
        const rawDur = Number.isFinite(el.duration) ? Math.max(0, Math.round(el.duration)) : 0;
        if (kind === 'video') {
          const vid = el as HTMLVideoElement;
          finish({
            durationSec: rawDur,
            width: vid.videoWidth || undefined,
            height: vid.videoHeight || undefined,
          });
        } else {
          finish({ durationSec: rawDur });
        }
      };

      el.onerror = () => {
        window.clearTimeout(timeoutId);
        finish({ durationSec: 0 });
      };

      el.src = objectUrl;
    });
  } catch {
    return { durationSec: 0 };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function compressAndReadImageFile(
  file: File,
  options?: {
    maxWidth?: number;
    maxDim?: number;
    quality?: number;
    alwaysCompress?: boolean;
  }
): Promise<{
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
}> {
  const fallbackMime = file.type && file.type.startsWith('image/') ? file.type : 'image/jpeg';
  const maxWidth = options?.maxWidth;
  const maxDim = options?.maxDim ?? 1400;
  const quality = options?.quality ?? 0.86;
  const alwaysCompress = Boolean(options?.alwaysCompress);

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objectUrl;
    });

    const natW = Math.max(1, img.naturalWidth || 400);
    const natH = Math.max(1, img.naturalHeight || 300);
    const needsResize =
      alwaysCompress ||
      (maxWidth ? natW > maxWidth : Math.max(natW, natH) > maxDim) ||
      file.size > 1_200_000;

    if (!needsResize) {
      return {
        blob: file,
        mimeType: fallbackMime,
        width: natW,
        height: natH,
      };
    }

    const scale = maxWidth
      ? Math.min(1, maxWidth / natW)
      : Math.min(1, maxDim / Math.max(natW, natH));
    const targetW = Math.max(1, Math.round(natW * scale));
    const targetH = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { blob: file, mimeType: fallbackMime, width: natW, height: natH };
    }

    const outMime = alwaysCompress
      ? 'image/jpeg'
      : fallbackMime === 'image/png'
        ? 'image/png'
        : 'image/jpeg';

    if (outMime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, outMime, outMime === 'image/jpeg' ? quality : undefined)
    );
    if (!blob || blob.size === 0) {
      return { blob: file, mimeType: fallbackMime, width: natW, height: natH };
    }
    return {
      blob,
      mimeType: outMime,
      width: targetW,
      height: targetH,
    };
  } catch {
    return {
      blob: file,
      mimeType: fallbackMime,
      width: 400,
      height: 300,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
