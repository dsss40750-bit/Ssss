import React, { useEffect, useRef, useState } from 'react';
import { Check, PenLine, RotateCcw, Trash2, X } from 'lucide-react';

interface SigStroke {
  color: string;
  width: number;
  points: { x: number; y: number }[];
}

const INK_COLORS = [
  { id: 'black', label: 'أسود', hex: '#0f172a' },
  { id: 'blue', label: 'أزرق', hex: '#1d4ed8' },
  { id: 'red', label: 'أحمر', hex: '#b91c1c' },
];

export const PdfSignaturePad: React.FC<{
  open: boolean;
  onClose: () => void;
  onSaveSignature: (blob: Blob, width: number, height: number) => void;
}> = ({ open, onClose, onSaveSignature }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [strokes, setStrokes] = useState<SigStroke[]>([]);
  const [activeStroke, setActiveStroke] = useState<SigStroke | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [inkColor, setInkColor] = useState(INK_COLORS[0].hex);
  const [inkWidth, setInkWidth] = useState(3);

  const canvasW = 560;
  const canvasH = 220;

  useEffect(() => {
    if (!open) return;
    setStrokes([]);
    setActiveStroke(null);
  }, [open]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !open) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const drawList = activeStroke ? [...strokes, activeStroke] : strokes;
    for (const s of drawList) {
      if (s.points.length === 0) continue;
      if (s.points.length === 1) {
        ctx.beginPath();
        ctx.fillStyle = s.color;
        ctx.arc(s.points[0].x, s.points[0].y, Math.max(1.2, s.width * 0.7), 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.beginPath();
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width * 1.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (let i = 1; i < s.points.length; i += 1) {
        ctx.lineTo(s.points[i].x, s.points[i].y);
      }
      ctx.stroke();
    }
  }, [strokes, activeStroke, open]);

  if (!open) return null;

  const getPt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvasW,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvasH,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const pt = getPt(e);
    setActiveStroke({ color: inkColor, width: inkWidth, points: [pt] });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeStroke) return;
    e.preventDefault();
    const pt = getPt(e);
    setActiveStroke((prev) => (prev ? { ...prev, points: [...prev.points, pt] } : null));
  };

  const handlePointerUp = () => {
    if (!activeStroke) return;
    if (activeStroke.points.length > 0) {
      setStrokes((prev) => [...prev, activeStroke]);
    }
    setActiveStroke(null);
  };

  const handleConfirm = () => {
    const canvas = canvasRef.current;
    if (!canvas || strokes.length === 0) return;
    setSaveError(null);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setSaveError('تعذّر حفظ صورة التوقيع. حاول مرة أخرى.');
          return;
        }
        onSaveSignature(blob, canvasW, canvasH);
      },
      'image/png'
    );
  };

  return (
    <div
      dir="rtl"
      data-floating-card="true"
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#191c22] border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PenLine className="w-4 h-4 text-sky-600" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">إنشاء توقيع رقمي</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              {INK_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setInkColor(c.hex)}
                  aria-label={c.label}
                  style={{ backgroundColor: c.hex }}
                  className={`w-7 h-7 rounded-full border-2 cursor-pointer transition ${
                    inkColor === c.hex
                      ? 'border-sky-500 scale-110 shadow-sm'
                      : 'border-white dark:border-slate-700 opacity-80'
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              {[2, 3, 5].map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setInkWidth(w)}
                  className={`h-8 px-2.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    inkWidth === w
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {w === 2 ? 'رفيع' : w === 3 ? 'متوسط' : 'عريض'}
                </button>
              ))}
            </div>
          </div>

          <div className="relative rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 bg-white overflow-hidden">
            <canvas
              ref={canvasRef}
              width={canvasW}
              height={canvasH}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="w-full h-44 touch-none cursor-crosshair block"
            />
            {strokes.length === 0 && !activeStroke && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400">
                ارسم توقيعك هنا بإصبعك أو القلم
              </div>
            )}
            <div className="pointer-events-none absolute bottom-6 inset-x-8 border-b border-slate-200" />
          </div>

          {saveError && (
            <p role="alert" className="text-[11px] font-bold text-rose-600 dark:text-rose-400 text-center">
              {saveError}
            </p>
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={strokes.length === 0}
                onClick={() => {
                  setSaveError(null);
                  setStrokes((prev) => prev.slice(0, -1));
                }}
                className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>تراجع</span>
              </button>
              <button
                type="button"
                disabled={strokes.length === 0}
                onClick={() => {
                  setSaveError(null);
                  setStrokes([]);
                }}
                className="h-10 px-3 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>مسح</span>
              </button>
            </div>

            <button
              type="button"
              disabled={strokes.length === 0}
              onClick={handleConfirm}
              className="h-10 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-45 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>تثبيت التوقيع على الصفحة</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PdfSignaturePad;
