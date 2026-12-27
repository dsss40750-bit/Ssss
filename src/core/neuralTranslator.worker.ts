/**
 * Dedicated Web Worker running Mozilla Firefox Translations (Bergamot / MarianNMT INTGEMM 8-bit)
 * 100% client-side in WebAssembly.
 *
 * - Downloads compressed .bin.gz / .s2t.bin.gz / .spm.gz assets ONCE (~25 MB per direction)
 *   using resilient HTTP Range resume + exact gzip integrity verification.
 * - Stores compressed assets in Cache Storage ("smax-bergamot-cache-v1") so disk usage stays tiny.
 * - Decompresses on demand with native streaming DecompressionStream('gzip') (~120ms, low RAM).
 * - Evaluates Emscripten Bergamot glue code inside this module worker with zero cross-origin issues
 *   and zero importScripts() calls.
 */

import { toArabicDownloadError } from './neuralDownloadResilience.ts';
import { createResilientFetch, type ResilientFetchEvent } from './neuralResumableFetch.ts';
import {
  BERGAMOT_CACHE_NAME,
  BERGAMOT_RUNTIME_ASSETS,
  getDirectionAssets,
  type NeuralDirection,
  type NeuralModelVariant,
  type NeuralQualityMode,
} from './neuralTranslator.ts';

interface EmscriptenModuleLike {
  asm?: Record<string, (...args: unknown[]) => unknown>;
  AlignedMemory: new (size: number, alignment: number) => {
    getByteArrayView: () => Int8Array;
    delete: () => void;
  };
  AlignedMemoryList: new () => {
    push_back: (item: unknown) => void;
    delete: () => void;
  };
  BlockingService: new (opts: { cacheSize: number }) => {
    translate: (model: unknown, input: unknown, options: unknown) => {
      get: (index: number) => { getTranslatedText: () => string };
      delete: () => void;
    };
    delete?: () => void;
  };
  TranslationModel: new (
    configYaml: string,
    modelMem: unknown,
    shortlistMem: unknown,
    vocabs: unknown,
    qualityModel: unknown
  ) => {
    delete: () => void;
  };
  VectorString: new () => {
    push_back: (val: string) => void;
    delete: () => void;
  };
  VectorResponseOptions: new () => {
    push_back: (val: { alignment: boolean; html: boolean; qualityScores?: boolean }) => void;
    delete: () => void;
  };
  instantiateWasm?: (
    info: Record<string, unknown>,
    accept: (instance: WebAssembly.Instance) => void
  ) => Record<string, never>;
  onRuntimeInitialized?: () => void;
  print?: (msg: string) => void;
  printErr?: (msg: string) => void;
}

const GEMM_TO_FALLBACK_MAP: Record<string, string> = {
  int8_prepare_a: 'int8PrepareAFallback',
  int8_prepare_b: 'int8PrepareBFallback',
  int8_prepare_b_from_transposed: 'int8PrepareBFromTransposedFallback',
  int8_prepare_b_from_quantized_transposed: 'int8PrepareBFromQuantizedTransposedFallback',
  int8_prepare_bias: 'int8PrepareBiasFallback',
  int8_multiply_and_add_bias: 'int8MultiplyAndAddBiasFallback',
  int8_select_columns_of_b: 'int8SelectColumnsOfBFallback',
};

function buildModelConfigYaml(qualityMode: NeuralQualityMode): string {
  const beamSize = qualityMode === 'high' ? 4 : 2;
  return [
    `beam-size: ${beamSize}`,
    'normalize: 1.0',
    'word-penalty: 0',
    'cpu-threads: 0',
    'gemm-precision: int8shiftAlphaAll',
    'skip-cost: true',
    'alignment: soft',
    'quiet: true',
    'quiet-translation: true',
    'max-length-break: 192',
    'mini-batch-words: 1024',
    `workspace: ${qualityMode === 'high' ? 192 : 160}`,
    'max-length-factor: 2.2',
    '',
  ].join('\n');
}

let activeProgressId = '';
let activeProgressPackId = '';
let activeTotalTargetBytes = 0;
const loadedByKey = new Map<string, number>();

const baseGlobalFetch = globalThis.fetch.bind(globalThis);
const resilientFetch = createResilientFetch(baseGlobalFetch, (ev: ResilientFetchEvent) => {
  if (!activeProgressId) return;
  loadedByKey.set(ev.url, ev.loadedBytes);
  let sumLoaded = 0;
  for (const val of loadedByKey.values()) {
    sumLoaded += val;
  }
  const total = Math.max(activeTotalTargetBytes, sumLoaded);
  const pct = total > 0 ? Math.max(0, Math.min(99, Math.round((sumLoaded / total) * 100))) : 0;

  self.postMessage({
    id: activeProgressId,
    type: 'progress',
    packId: activeProgressPackId,
    status: ev.status,
    file: ev.file,
    loaded: sumLoaded,
    total,
    percent: pct,
    attempt: ev.attempt,
    maxAttempts: ev.maxAttempts,
  });
});

let bergamotModulePromise: Promise<EmscriptenModuleLike> | null = null;
let bergamotService: InstanceType<EmscriptenModuleLike['BlockingService']> | null = null;
const loadedModels = new Map<string, InstanceType<EmscriptenModuleLike['TranslationModel']>>();

function isGzipBuffer(buf: Uint8Array): boolean {
  return buf.byteLength >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
}

async function gunzipArrayBuffer(compressed: ArrayBuffer): Promise<ArrayBuffer> {
  const bytes = new Uint8Array(compressed);
  if (!isGzipBuffer(bytes)) {
    // Already decompressed (e.g., if a proxy transparently stripped Content-Encoding)
    return compressed;
  }
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('متصفحك قديم ولا يدعم فك ضغط الحزم (DecompressionStream). حدّث المتصفح ثم أعد المحاولة.');
  }
  const stream = new Response(compressed).body!.pipeThrough(new DecompressionStream('gzip'));
  return await new Response(stream).arrayBuffer();
}

async function cacheFileIfMissing(
  cache: Cache,
  cacheKey: string,
  candidateUrls: ReadonlyArray<string>,
  expectedBytes: number,
  displayLabel: string,
  requireGzipHeader: boolean
): Promise<void> {
  const existing = await cache.match(cacheKey);
  if (existing) {
    loadedByKey.set(cacheKey, expectedBytes);
    return;
  }

  let lastErr: unknown = null;
  for (const url of candidateUrls) {
    try {
      const res = await resilientFetch(url, { method: 'GET' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const rawBuf = await res.arrayBuffer();
      if (rawBuf.byteLength === 0) {
        throw new Error('Empty response body');
      }
      if (requireGzipHeader && !isGzipBuffer(new Uint8Array(rawBuf))) {
        throw new Error('ملف الحزمة تالف أو غير مكتمل');
      }
      // Make sure Content-Length is preserved for fast size reporting
      const contentType = res.headers.get('content-type') || 'application/octet-stream';
      const toStore = new Response(rawBuf, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Content-Length': String(rawBuf.byteLength),
        },
      });
      await cache.put(cacheKey, toStore);
      // Sync final byte count under cacheKey and clear any transient candidate key
      loadedByKey.delete(url);
      loadedByKey.set(cacheKey, Math.max(expectedBytes, rawBuf.byteLength));
      if (activeProgressId) {
        let sumLoaded = 0;
        for (const val of loadedByKey.values()) sumLoaded += val;
        const total = Math.max(activeTotalTargetBytes, sumLoaded);
        self.postMessage({
          id: activeProgressId,
          type: 'progress',
          packId: activeProgressPackId,
          status: 'progress',
          file: displayLabel,
          loaded: sumLoaded,
          total,
          percent: total > 0 ? Math.max(0, Math.min(99, Math.round((sumLoaded / total) * 100))) : 0,
        });
      }
      return;
    } catch (err) {
      lastErr = err;
      loadedByKey.delete(url);
    }
  }
  throw lastErr ?? new Error(`تعذر تحميل ${displayLabel}`);
}

async function ensureBergamotRuntime(): Promise<EmscriptenModuleLike> {
  if (bergamotModulePromise) return bergamotModulePromise;

  bergamotModulePromise = (async () => {
    const cache = await caches.open(BERGAMOT_CACHE_NAME);
    const [jsRes, wasmRes] = await Promise.all([
      cache.match(BERGAMOT_RUNTIME_ASSETS.jsKey),
      cache.match(BERGAMOT_RUNTIME_ASSETS.wasmKey),
    ]);
    if (!jsRes || !wasmRes) {
      throw new Error('محرك الترجمة المحلية غير محمّل بعد. نزّل الحزمة من تبويب «حزمة الأوفلاين».');
    }
    const [glueCode, wasmBytes] = await Promise.all([jsRes.text(), wasmRes.arrayBuffer()]);

    return await new Promise<EmscriptenModuleLike>((resolve, reject) => {
      const moduleObj: EmscriptenModuleLike = {
        print: () => {},
        printErr: () => {},
      } as unknown as EmscriptenModuleLike;

      const fallbackGemm = Object.fromEntries(
        Object.entries(GEMM_TO_FALLBACK_MAP).map(([key, fallbackName]) => [
          key,
          (...args: unknown[]) => {
            const fn = moduleObj.asm?.[fallbackName];
            if (typeof fn !== 'function') {
              throw new Error(`Missing WASM fallback export: ${fallbackName}`);
            }
            return fn(...args);
          },
        ])
      );

      moduleObj.instantiateWasm = (info, accept) => {
        WebAssembly.instantiate(
          wasmBytes,
          { ...info, wasm_gemm: fallbackGemm } as WebAssembly.Imports
        )
          .then((result) => {
            const instance = 'instance' in result ? result.instance : result;
            accept(instance as WebAssembly.Instance);
          })
          .catch(reject);
        return {};
      };

      moduleObj.onRuntimeInitialized = () => {
        resolve(moduleObj);
      };

      try {
        // Execute Emscripten glue code isolated from module worker importScripts restrictions
        const initFn = new Function('Module', `${glueCode}\nreturn Module;`);
        initFn(moduleObj);
      } catch (err) {
        reject(err);
      }
    });
  })();

  try {
    return await bergamotModulePromise;
  } catch (err) {
    bergamotModulePromise = null;
    throw err;
  }
}

function bufferToAlignedMemory(
  mod: EmscriptenModuleLike,
  buffer: ArrayBuffer,
  alignment: number
) {
  const bytes = new Int8Array(buffer);
  const mem = new mod.AlignedMemory(bytes.byteLength, alignment);
  mem.getByteArrayView().set(bytes);
  return mem;
}

async function ensureDirectionModel(
  direction: NeuralDirection,
  variant: NeuralModelVariant = 'compact',
  qualityMode: NeuralQualityMode = 'balanced'
) {
  const mod = await ensureBergamotRuntime();
  if (!bergamotService) {
    bergamotService = new mod.BlockingService({ cacheSize: 16384 });
  }
  const cacheKey = `${variant}:${direction}:${qualityMode}`;
  const existing = loadedModels.get(cacheKey);
  if (existing) {
    return { mod, service: bergamotService, model: existing };
  }

  const assets = getDirectionAssets(direction, variant);
  const cache = await caches.open(BERGAMOT_CACHE_NAME);
  const [modelRes, shortlistRes, vocabRes] = await Promise.all([
    cache.match(assets.modelUrl),
    cache.match(assets.shortlistUrl),
    cache.match(assets.vocabUrl),
  ]);

  if (!modelRes || !shortlistRes || !vocabRes) {
    throw new Error(
      `حزمة الترجمة (${assets.labelAr}) غير مثبّتة بالكامل على جهازك. افتح قائمة المزيد ← الترجمة ونزّلها مرة واحدة.`
    );
  }

  const [modelRaw, shortlistRaw, vocabRaw] = await Promise.all([
    modelRes.arrayBuffer(),
    shortlistRes.arrayBuffer(),
    vocabRes.arrayBuffer(),
  ]);

  const [modelBin, shortlistBin, vocabBin] = await Promise.all([
    gunzipArrayBuffer(modelRaw),
    gunzipArrayBuffer(shortlistRaw),
    gunzipArrayBuffer(vocabRaw),
  ]);

  const modelMem = bufferToAlignedMemory(mod, modelBin, 256);
  const shortlistMem = bufferToAlignedMemory(mod, shortlistBin, 64);
  const vocabMem = bufferToAlignedMemory(mod, vocabBin, 64);
  const vocabs = new mod.AlignedMemoryList();
  vocabs.push_back(vocabMem);

  const model = new mod.TranslationModel(
    buildModelConfigYaml(qualityMode),
    modelMem,
    shortlistMem,
    vocabs,
    null
  );
  loadedModels.set(cacheKey, model);
  return { mod, service: bergamotService, model };
}

type WorkerRequest =
  | {
      id: string;
      type: 'download';
      packId: string;
      variant?: NeuralModelVariant;
      directions: NeuralDirection[];
    }
  | {
      id: string;
      type: 'translate';
      direction: NeuralDirection;
      variant?: NeuralModelVariant;
      qualityMode?: NeuralQualityMode;
      chunks: string[];
    }
  | {
      id: string;
      type: 'unload';
    };

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (!msg) return;

  try {
    if (msg.type === 'unload') {
      for (const model of loadedModels.values()) {
        try {
          model.delete();
        } catch {
          // ignore
        }
      }
      loadedModels.clear();
      self.postMessage({ id: msg.id, type: 'done' });
      return;
    }

    if (msg.type === 'download') {
      activeProgressId = msg.id;
      activeProgressPackId = msg.packId;
      loadedByKey.clear();

      const variant: NeuralModelVariant = msg.variant === 'extended' ? 'extended' : 'compact';
      let totalBytes =
        BERGAMOT_RUNTIME_ASSETS.jsBytes + BERGAMOT_RUNTIME_ASSETS.wasmTransferBytes;
      for (const dir of msg.directions) {
        const a = getDirectionAssets(dir, variant);
        totalBytes += a.modelBytes + a.shortlistBytes + a.vocabBytes;
      }
      activeTotalTargetBytes = totalBytes;

      const cache = await caches.open(BERGAMOT_CACHE_NAME);

      // 1. Download shared lightweight Bergamot WASM runtime (~1.1 MB compressed transfer)
      await cacheFileIfMissing(
        cache,
        BERGAMOT_RUNTIME_ASSETS.jsKey,
        BERGAMOT_RUNTIME_ASSETS.jsUrls,
        BERGAMOT_RUNTIME_ASSETS.jsBytes,
        'محرك الترجمة (JS)',
        false
      );
      await cacheFileIfMissing(
        cache,
        BERGAMOT_RUNTIME_ASSETS.wasmKey,
        BERGAMOT_RUNTIME_ASSETS.wasmUrls,
        BERGAMOT_RUNTIME_ASSETS.wasmTransferBytes,
        'محرك الترجمة (WASM)',
        false
      );

      // 2. Download each requested direction pack sequentially (keeps RAM ultra-low on mobile!)
      for (const dir of msg.directions) {
        const a = getDirectionAssets(dir, variant);
        await cacheFileIfMissing(
          cache,
          a.vocabUrl,
          [a.vocabUrl],
          a.vocabBytes,
          `مفردات ${a.labelAr}`,
          a.gzipped
        );
        await cacheFileIfMissing(
          cache,
          a.shortlistUrl,
          [a.shortlistUrl],
          a.shortlistBytes,
          `قاموس مسرّع ${a.labelAr}`,
          a.gzipped
        );
        await cacheFileIfMissing(
          cache,
          a.modelUrl,
          [a.modelUrl],
          a.modelBytes,
          `نموذج ${a.labelAr}`,
          a.gzipped
        );
      }

      self.postMessage({
        id: msg.id,
        type: 'progress',
        packId: msg.packId,
        status: 'progress',
        file: 'اكتمل التثبيت!',
        loaded: totalBytes,
        total: totalBytes,
        percent: 100,
      });

      activeProgressId = '';
      activeProgressPackId = '';
      loadedByKey.clear();
      self.postMessage({ id: msg.id, type: 'done', packId: msg.packId });
      return;
    }

    if (msg.type === 'translate') {
      const variant: NeuralModelVariant = msg.variant === 'extended' ? 'extended' : 'compact';
      const qualityMode: NeuralQualityMode = msg.qualityMode === 'high' ? 'high' : 'balanced';
      const { mod, service, model } = await ensureDirectionModel(
        msg.direction,
        variant,
        qualityMode
      );
      const outputs: string[] = [];

      // Translate chunk-by-chunk so progress updates live and peak memory stays tiny
      for (let i = 0; i < msg.chunks.length; i += 1) {
        const chunk = msg.chunks[i];
        if (!chunk.trim()) {
          outputs.push(chunk);
          continue;
        }
        const input = new mod.VectorString();
        input.push_back(chunk);
        const options = new mod.VectorResponseOptions();
        options.push_back({ alignment: false, html: false, qualityScores: false });

        const responses = service.translate(model, input, options);
        const translated = responses.get(0).getTranslatedText();

        input.delete();
        options.delete();
        responses.delete();

        outputs.push(translated.trim() || chunk);

        self.postMessage({
          id: msg.id,
          type: 'translate_progress',
          done: i + 1,
          total: msg.chunks.length,
        });
      }

      self.postMessage({ id: msg.id, type: 'translated', outputs });
    }
  } catch (err) {
    activeProgressId = '';
    activeProgressPackId = '';
    loadedByKey.clear();
    const isAbort = err instanceof Error && err.name === 'AbortError';
    self.postMessage({
      id: msg.id,
      type: 'error',
      aborted: isAbort,
      error: isAbort ? 'DOWNLOAD_CANCELLED' : toArabicDownloadError(err),
    });
  }
};
