import {
  addDaysLocalIso,
  buildWeeklyScheduleLayout,
  formatHijriDateSafe,
  type PlannerLecture,
} from '../../core/plannerLogic.ts';

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export interface ExportSchedulePngOptions {
  title: string;
  weekStartIso: string;
  lectures: PlannerLecture[];
  weeklyOffDays: number[];
  showHijri?: boolean;
  dark?: boolean;
}

/**
 * Renders the weekly study schedule locally to a crisp RTL PNG image
 * and triggers Web Share (when supported) or direct download. Zero network uploads.
 */
export async function exportWeeklySchedulePng(
  options: ExportSchedulePngOptions
): Promise<'shared' | 'downloaded' | 'failed'> {
  if (typeof document === 'undefined') return 'failed';

  const layout = buildWeeklyScheduleLayout(options.lectures, {
    weeklyOffDays: options.weeklyOffDays,
    minStartHour: 7,
    minEndHour: 17,
  });

  const hoursCount = Math.max(4, layout.endHour - layout.startHour);
  const timeAxisW = 92;
  const colW = 168;
  const rowH = 62;
  const headerH = options.showHijri ? 128 : 112;
  const padX = 28;
  const padBottom = 32;
  const gridW = colW * 7;
  const gridH = hoursCount * rowH;
  const width = padX * 2 + timeAxisW + gridW;
  const height = headerH + gridH + padBottom;

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) return 'failed';

  ctx.scale(dpr, dpr);
  const dark = Boolean(options.dark);

  // Colors
  const bg = dark ? '#0f172a' : '#ffffff';
  const cardBg = dark ? '#1e293b' : '#f8fafc';
  const offBg = dark ? '#0b1220' : '#f1f5f9';
  const border = dark ? '#334155' : '#e2e8f0';
  const textPrimary = dark ? '#f8fafc' : '#0f172a';
  const textMuted = dark ? '#94a3b8' : '#64748b';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.direction = 'rtl';
  ctx.textBaseline = 'middle';

  // Title header
  ctx.fillStyle = textPrimary;
  ctx.font = 'bold 22px system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(options.title || 'جدول الخطة الأسبوعي', width - padX, 34);

  const weekEndIso = addDaysLocalIso(options.weekStartIso, 6);
  const subLabel = options.showHijri
    ? `${options.weekStartIso} → ${weekEndIso}  ·  ${formatHijriDateSafe(options.weekStartIso, { withYear: true })}`
    : `${options.weekStartIso} → ${weekEndIso}`;
  ctx.fillStyle = textMuted;
  ctx.font = '500 13px system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif';
  ctx.fillText(subLabel, width - padX, 60);

  // In RTL, time axis is on the right side
  const gridLeft = padX;
  const timeAxisLeft = gridLeft + gridW;
  const bodyTop = headerH;

  // Day column headers (RTL: Sat on rightmost column next to time axis)
  layout.days.forEach((day, idx) => {
    const dayIso = addDaysLocalIso(options.weekStartIso, idx);
    const colX = timeAxisLeft - (idx + 1) * colW;
    ctx.fillStyle = day.isOffDay ? offBg : cardBg;
    ctx.fillRect(colX, bodyTop - (options.showHijri ? 52 : 36), colW, options.showHijri ? 52 : 36);
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.strokeRect(colX, bodyTop - (options.showHijri ? 52 : 36), colW, options.showHijri ? 52 : 36);

    ctx.textAlign = 'center';
    ctx.fillStyle = day.isOffDay ? textMuted : textPrimary;
    ctx.font = 'bold 13px system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif';
    ctx.fillText(
      day.isOffDay ? `${day.dayName} (إجازة)` : day.dayName,
      colX + colW / 2,
      bodyTop - (options.showHijri ? 36 : 19)
    );

    if (options.showHijri) {
      ctx.fillStyle = textMuted;
      ctx.font = '500 11px system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif';
      ctx.fillText(
        `${dayIso.slice(5)} · ${formatHijriDateSafe(dayIso, { short: true })}`,
        colX + colW / 2,
        bodyTop - 16
      );
    }
  });

  // Grid cells & hour labels
  for (let h = 0; h <= hoursCount; h += 1) {
    const hourVal = layout.startHour + h;
    const y = bodyTop + h * rowH;

    // Horizontal line
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(gridLeft, y);
    ctx.lineTo(timeAxisLeft, y);
    ctx.stroke();

    if (h < hoursCount) {
      const label = `${String(hourVal).padStart(2, '0')}:00`;
      ctx.fillStyle = textMuted;
      ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(label, timeAxisLeft + timeAxisW / 2, y + 10);
    }
  }

  // Day vertical backgrounds & separators
  layout.days.forEach((day, idx) => {
    const colX = timeAxisLeft - (idx + 1) * colW;
    if (day.isOffDay) {
      ctx.fillStyle = offBg;
      ctx.fillRect(colX, bodyTop, colW, gridH);
    }
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.strokeRect(colX, bodyTop, colW, gridH);

    // Lecture blocks
    for (const block of day.blocks) {
      const laneW = (colW - 6) / block.laneCount;
      const bx = colX + 3 + block.laneIndex * laneW;
      const bw = Math.max(24, laneW - 3);
      const by = bodyTop + ((block.startMin - layout.startHour * 60) / 60) * rowH + 2;
      const bh = Math.max(28, ((block.endMin - block.startMin) / 60) * rowH - 4);

      roundRect(ctx, bx, by, bw, bh, 8);
      ctx.fillStyle = dark ? `${block.color.hex}44` : `${block.color.hex}22`;
      ctx.fill();
      ctx.strokeStyle = block.hasConflict ? '#d97706' : block.color.hex;
      ctx.lineWidth = block.hasConflict ? 2 : 1.5;
      ctx.stroke();

      ctx.save();
      ctx.beginPath();
      ctx.rect(bx + 4, by + 2, bw - 8, bh - 4);
      ctx.clip();

      ctx.textAlign = 'right';
      ctx.fillStyle = textPrimary;
      ctx.font = 'bold 12px system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif';
      const title = block.hasConflict ? `⚠ ${block.lecture.subjectName}` : block.lecture.subjectName;
      ctx.fillText(title, bx + bw - 8, by + 16);

      ctx.fillStyle = textMuted;
      ctx.font = '500 10.5px system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif';
      const timeTxt = `${block.lecture.startTime}–${block.lecture.endTime}`;
      ctx.fillText(timeTxt, bx + bw - 8, by + 33);

      if (block.lecture.room && bh >= 52) {
        ctx.fillText(block.lecture.room, bx + bw - 8, by + 48);
      }
      ctx.restore();
    }
  });

  // Convert canvas to PNG Blob
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png', 1)
  );
  if (!blob) return 'failed';

  const filename = `smax-schedule-${options.weekStartIso}.png`;

  try {
    const file = new File([blob], filename, { type: 'image/png' });
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      await navigator.share({
        title: options.title || 'جدول الخطة الأسبوعي',
        files: [file],
      });
      return 'shared';
    }
  } catch (err) {
    // User cancelled share or share unavailable -> fallback to download unless aborted
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'shared';
    }
  }

  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    return 'downloaded';
  } catch {
    return 'failed';
  }
}
