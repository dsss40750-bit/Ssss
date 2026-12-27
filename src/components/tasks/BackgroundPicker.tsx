import React, { useId, useRef, useState } from 'react';
import { Check, Image as ImageIcon, X } from 'lucide-react';
import {
  BG_GRADIENTS,
  BG_PATTERNS,
  NONE_BG,
  PATTERN_COLORS,
  type BgPatternId,
  type BgPickerTab,
  type CardBackground,
} from './types.ts';
import { compressStudioImage } from './utils.ts';

export const PatternSvgLayer: React.FC<{
  patternId: BgPatternId;
  color: string;
  compact?: boolean;
}> = React.memo(({ patternId, color, compact }) => {
  const uid = useId().replace(/:/g, '');
  const patKey = `smax-pat-${patternId}-${uid}`;
  const scale = compact ? 0.78 : 1;

  return (
    <svg
      className="w-full h-full block"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        {patternId === 'dots' && (
          <pattern
            id={patKey}
            width={22 * scale}
            height={22 * scale}
            patternUnits="userSpaceOnUse"
          >
            <circle cx={6 * scale} cy={6 * scale} r={2.2 * scale} fill={color} fillOpacity="0.34" />
            <circle cx={17 * scale} cy={17 * scale} r={2.2 * scale} fill={color} fillOpacity="0.34" />
            <circle cx={17 * scale} cy={6 * scale} r={1.1 * scale} fill={color} fillOpacity="0.2" />
            <circle cx={6 * scale} cy={17 * scale} r={1.1 * scale} fill={color} fillOpacity="0.2" />
          </pattern>
        )}

        {patternId === 'grid' && (
          <pattern
            id={patKey}
            width={24 * scale}
            height={24 * scale}
            patternUnits="userSpaceOnUse"
          >
            <path
              d={`M ${24 * scale} 0 L 0 0 0 ${24 * scale}`}
              fill="none"
              stroke={color}
              strokeWidth="1"
              strokeOpacity="0.26"
            />
            <circle
              cx={12 * scale}
              cy={12 * scale}
              r={1.3 * scale}
              fill={color}
              fillOpacity="0.28"
            />
          </pattern>
        )}

        {patternId === 'waves' && (
          <pattern
            id={patKey}
            width={44 * scale}
            height={22 * scale}
            patternUnits="userSpaceOnUse"
          >
            <path
              d={`M 0 ${11 * scale} Q ${11 * scale} ${3 * scale} ${22 * scale} ${11 * scale} T ${44 * scale} ${11 * scale}`}
              fill="none"
              stroke={color}
              strokeWidth={1.6 * scale}
              strokeOpacity="0.32"
              strokeLinecap="round"
            />
            <path
              d={`M 0 ${18 * scale} Q ${11 * scale} ${12 * scale} ${22 * scale} ${18 * scale} T ${44 * scale} ${18 * scale}`}
              fill="none"
              stroke={color}
              strokeWidth={1.1 * scale}
              strokeOpacity="0.2"
              strokeLinecap="round"
            />
          </pattern>
        )}

        {patternId === 'diagonal' && (
          <pattern
            id={patKey}
            width={16 * scale}
            height={16 * scale}
            patternUnits="userSpaceOnUse"
          >
            <path
              d={`M ${-4 * scale} ${4 * scale} l ${8 * scale} ${-8 * scale} M 0 ${16 * scale} l ${16 * scale} ${-16 * scale} M ${12 * scale} ${20 * scale} l ${8 * scale} ${-8 * scale}`}
              stroke={color}
              strokeWidth={1.6 * scale}
              strokeOpacity="0.28"
              strokeLinecap="round"
            />
          </pattern>
        )}

        {patternId === 'crescent' && (
          <pattern
            id={patKey}
            width={46 * scale}
            height={46 * scale}
            patternUnits="userSpaceOnUse"
          >
            <g transform={`translate(${10 * scale}, ${10 * scale}) scale(${0.82 * scale})`}>
              <path
                d="M14 4a9.5 9.5 0 1 0 9 12.6A7.5 7.5 0 0 1 14 4z"
                fill={color}
                fillOpacity="0.34"
              />
            </g>
            <path
              d={`M ${34 * scale} ${9 * scale} l ${1.4 * scale} ${3.4 * scale} l ${3.4 * scale} ${1.4 * scale} l ${-3.4 * scale} ${1.4 * scale} l ${-1.4 * scale} ${3.4 * scale} l ${-1.4 * scale} ${-3.4 * scale} l ${-3.4 * scale} ${-1.4 * scale} l ${3.4 * scale} ${-1.4 * scale} z`}
              fill={color}
              fillOpacity="0.36"
            />
            <circle cx={34 * scale} cy={35 * scale} r={1.6 * scale} fill={color} fillOpacity="0.28" />
          </pattern>
        )}

        {patternId === 'graduation' && (
          <pattern
            id={patKey}
            width={48 * scale}
            height={44 * scale}
            patternUnits="userSpaceOnUse"
          >
            <g transform={`translate(${11 * scale}, ${10 * scale}) scale(${0.95 * scale})`}>
              <path
                d="M13 3L2 8.5L13 14L24 8.5L13 3Z"
                fill={color}
                fillOpacity="0.32"
              />
              <path
                d="M6.5 11.5V16.5C6.5 18.2 9.4 19.6 13 19.6C16.6 19.6 19.5 18.2 19.5 16.5V11.5"
                fill="none"
                stroke={color}
                strokeWidth="1.6"
                strokeOpacity="0.34"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M22.5 9.5V16"
                stroke={color}
                strokeWidth="1.5"
                strokeOpacity="0.34"
                strokeLinecap="round"
              />
            </g>
          </pattern>
        )}

        {patternId === 'stars' && (
          <pattern
            id={patKey}
            width={42 * scale}
            height={42 * scale}
            patternUnits="userSpaceOnUse"
          >
            <path
              d={`M ${13 * scale} ${6 * scale} l ${1.7 * scale} ${4.3 * scale} l ${4.3 * scale} ${1.7 * scale} l ${-4.3 * scale} ${1.7 * scale} l ${-1.7 * scale} ${4.3 * scale} l ${-1.7 * scale} ${-4.3 * scale} l ${-4.3 * scale} ${-1.7 * scale} l ${4.3 * scale} ${-1.7 * scale} z`}
              fill={color}
              fillOpacity="0.36"
            />
            <path
              d={`M ${31 * scale} ${23 * scale} l ${1.3 * scale} ${3.2 * scale} l ${3.2 * scale} ${1.3 * scale} l ${-3.2 * scale} ${1.3 * scale} l ${-1.3 * scale} ${3.2 * scale} l ${-1.3 * scale} ${-3.2 * scale} l ${-3.2 * scale} ${-1.3 * scale} l ${3.2 * scale} ${-1.3 * scale} z`}
              fill={color}
              fillOpacity="0.30"
            />
            <circle cx={12 * scale} cy={32 * scale} r={1.5 * scale} fill={color} fillOpacity="0.28" />
          </pattern>
        )}
      </defs>
      <rect width="100%" height="100%" fill={`url(#${patKey})`} />
    </svg>
  );
});

export const CardBackgroundSurface: React.FC<{ bg: CardBackground | null; compact?: boolean }> =
  React.memo(({ bg, compact }) => {
    if (!bg || bg.kind === 'none') return null;

    if (bg.kind === 'gradient') {
      const grad = BG_GRADIENTS.find((g) => g.id === bg.gradientId) || BG_GRADIENTS[0];
      return (
        <>
          <div
            aria-hidden="true"
            style={{ background: grad.css }}
            className="absolute inset-0 pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none bg-white/25 dark:bg-slate-950/30"
          />
        </>
      );
    }

    if (bg.kind === 'pattern') {
      const tint = bg.color || '#2563eb';
      const patternId = bg.patternId || 'dots';
      return (
        <>
          <div
            aria-hidden="true"
            style={{
              background: `linear-gradient(135deg, ${tint}1e 0%, ${tint}0c 55%, ${tint}24 100%)`,
            }}
            className="absolute inset-0 pointer-events-none"
          />
          <div aria-hidden="true" className="absolute inset-0 pointer-events-none">
            <PatternSvgLayer patternId={patternId} color={tint} compact={compact} />
          </div>
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none bg-white/30 dark:bg-slate-950/30"
          />
        </>
      );
    }

    if (bg.kind === 'image' && bg.imageDataUrl) {
      return (
        <>
          <img
            src={bg.imageDataUrl}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none bg-white/62 dark:bg-slate-950/65 backdrop-blur-[1px]"
          />
        </>
      );
    }

    return null;
  });

export const BackgroundPickerPanel: React.FC<{
  value: CardBackground;
  onChange: (next: CardBackground) => void;
}> = ({ value, onChange }) => {
  const [tab, setTab] = useState<BgPickerTab>(() => {
    if (value.kind === 'pattern') return 'patterns';
    if (value.kind === 'image') return 'image';
    return 'gradients';
  });
  const [loadingImg, setLoadingImg] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeColor = value.color || PATTERN_COLORS[0].color;

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLoadingImg(true);
    try {
      const dataUrl = await compressStudioImage(file);
      onChange({ kind: 'image', imageDataUrl: dataUrl });
    } catch {
      // ignore invalid image
    } finally {
      setLoadingImg(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/70 p-2.5 space-y-2.5">
      <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-900/80">
        {(
          [
            { id: 'gradients', label: 'ألوان وتدرجات' },
            { id: 'patterns', label: 'أشكال زخرفية' },
            { id: 'image', label: 'صورة من الاستوديو' },
          ] as { id: BgPickerTab; label: string }[]
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`min-h-9 py-1.5 px-1 rounded-md text-[10px] font-bold transition truncate cursor-pointer ${
              tab === item.id
                ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'gradients' && (
        <div className="grid grid-cols-4 gap-1.5">
          {BG_GRADIENTS.map((grad) => {
            const selected = value.kind === 'gradient' && value.gradientId === grad.id;
            return (
              <button
                key={grad.id}
                type="button"
                aria-label={`خلفية ${grad.label}`}
                onClick={() =>
                  onChange({ kind: 'gradient', gradientId: grad.id, color: grad.color })
                }
                style={{ background: grad.css }}
                className={`h-11 rounded-xl border text-[10px] font-semibold text-slate-800 dark:text-slate-100 flex items-center justify-center relative overflow-hidden transition cursor-pointer ${
                  selected
                    ? 'border-blue-600 ring-2 ring-blue-500/40'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
                title={grad.label}
              >
                <span className="truncate px-1">{grad.label.split(' ')[0]}</span>
                {selected && (
                  <span className="absolute top-1 left-1 w-3.5 h-3.5 rounded-full bg-blue-600 text-white flex items-center justify-center">
                    <Check className="w-2.5 h-2.5" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {tab === 'patterns' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
              صبغة اللون:
            </span>
            <div className="flex items-center gap-1.5">
              {PATTERN_COLORS.map((c) => {
                const isSelected = activeColor === c.color;
                return (
                  <button
                    key={c.color}
                    type="button"
                    onClick={() =>
                      onChange({
                        kind: 'pattern',
                        patternId: value.patternId || 'dots',
                        color: c.color,
                      })
                    }
                    style={{ backgroundColor: c.color }}
                    className={`w-7 h-7 rounded-full transition cursor-pointer ${
                      isSelected ? 'ring-2 ring-blue-600 ring-offset-1 scale-105' : 'opacity-85'
                    }`}
                    aria-label={c.label}
                    title={c.label}
                  />
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {BG_PATTERNS.map((pat) => {
              const selected = value.kind === 'pattern' && value.patternId === pat.id;
              const previewBg: CardBackground = {
                kind: 'pattern',
                patternId: pat.id,
                color: activeColor,
              };
              return (
                <button
                  key={pat.id}
                  type="button"
                  aria-label={`نمط ${pat.label}`}
                  onClick={() => onChange(previewBg)}
                  className={`relative h-12 rounded-xl border overflow-hidden flex items-end justify-center p-1 transition cursor-pointer ${
                    selected
                      ? 'border-blue-600 ring-2 ring-blue-500/40'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                  }`}
                >
                  <CardBackgroundSurface bg={previewBg} compact />
                  <span className="relative z-10 text-[9.5px] font-bold text-slate-800 dark:text-slate-100 bg-white/85 dark:bg-slate-900/85 px-1 rounded truncate max-w-full">
                    {pat.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'image' && (
        <div className="space-y-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleImagePick}
            className="hidden"
          />

          {value.kind === 'image' && value.imageDataUrl && (
            <div className="relative h-16 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
              <img
                src={value.imageDataUrl}
                alt="معاينة الخلفية"
                className="w-full h-full object-cover"
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={loadingImg}
            className="w-full min-h-11 rounded-xl border border-dashed border-blue-400 dark:border-blue-600 bg-blue-50/60 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ImageIcon className="w-4 h-4" />
            <span>{loadingImg ? 'جاري تجهيز الصورة...' : 'اختيار صورة من الاستوديو'}</span>
          </button>
        </div>
      )}

      {value.kind !== 'none' && (
        <button
          type="button"
          onClick={() => onChange(NONE_BG)}
          className="w-full min-h-9 rounded-lg bg-slate-200/80 dark:bg-slate-700/70 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          <span>إزالة الخلفية</span>
        </button>
      )}
    </div>
  );
};
