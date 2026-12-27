import React, { useEffect, useRef, useState } from 'react';
import { Check, Compass, ImagePlus, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import type { AccentColorOption } from '../../contract/types.ts';
import { ACCENT_TOKEN_SETS } from '../../core/designTokens.ts';
import {
  CHAT_WALLPAPER_PRESETS,
  compressWallpaperFile,
  DEFAULT_APPEARANCE_CONFIG,
  getMessageBubbleClasses,
  HOME_WALLPAPER_PRESETS,
  ICON_STYLE_PRESETS,
  MESSAGE_COLOR_PRESETS,
  UI_THEME_PRESETS,
  type AppearanceStudioConfig,
} from '../../core/appearanceStudio.ts';
import {
  getSensorStatus,
  recalibrateOrientation,
  requestDeviceMotionPermission,
  subscribeSensorStatus,
  type MotionSensorStatus,
} from '../../core/spatialLighting.ts';
import { BottomSheet } from '../../ui/BottomSheet.tsx';

type StudioTab = 'home' | 'chat' | 'colors' | 'themes';

interface AppearanceStudioSheetProps {
  open: boolean;
  onClose: () => void;
  isAr: boolean;
  activeAccent: AccentColorOption;
  onSelectAccent: (accent: AccentColorOption) => void;
  config: AppearanceStudioConfig;
  onUpdateConfig: (partial: Partial<AppearanceStudioConfig>) => void;
}

export const AppearanceStudioSheet: React.FC<AppearanceStudioSheetProps> = ({
  open,
  onClose,
  isAr,
  activeAccent,
  onSelectAccent,
  config,
  onUpdateConfig,
}) => {
  const [tab, setTab] = useState<StudioTab>('themes');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sensorStatus, setSensorStatus] = useState<MotionSensorStatus>(() => getSensorStatus());
  const homeFileRef = useRef<HTMLInputElement | null>(null);
  const chatFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return subscribeSensorStatus(setSensorStatus);
  }, []);

  const handleImageUpload = async (target: 'home' | 'chat', file?: File | null) => {
    if (!file) return;
    setUploadError(null);
    setUploading(true);
    try {
      const dataUrl = await compressWallpaperFile(file, 1100);
      if (target === 'home') {
        onUpdateConfig({ homeWallpaper: 'custom', homeCustomImage: dataUrl });
      } else {
        onUpdateConfig({ chatWallpaper: 'custom', chatCustomImage: dataUrl });
      }
    } catch {
      setUploadError(isAr ? 'تعذر قراءة الصورة، جرّب صورة أخرى.' : 'Could not load image.');
    } finally {
      setUploading(false);
    }
  };

  const tabs: Array<{ id: StudioTab; label: string }> = [
    { id: 'themes', label: isAr ? 'السمات' : 'Themes' },
    { id: 'home', label: isAr ? 'الخلفيات' : 'Wallpapers' },
    { id: 'chat', label: isAr ? 'المحادثة' : 'Chat' },
    { id: 'colors', label: isAr ? 'الألوان' : 'Colors' },
  ];

  const previewBubbles = getMessageBubbleClasses(
    config.messageColor,
    config.uiTheme,
    config.customMessageHex
  );

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={isAr ? 'الخلفيات والألوان والسمات' : 'Wallpapers, Colors & Themes'}
      closeLabel={isAr ? 'إغلاق' : 'Close'}
    >
      <div className="space-y-4">
        {/* Compact Segmented Tabs */}
        <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-[var(--smax-surface-subtle)] border border-[var(--smax-border)]">
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setUploadError(null);
                }}
                className={`min-h-9 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  active
                    ? 'bg-[var(--smax-surface)] text-[var(--smax-accent)] shadow-xs'
                    : 'text-[var(--smax-text-muted)] hover:text-[var(--smax-text)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Hidden Upload Inputs */}
        <input
          ref={homeFileRef}
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            void handleImageUpload('home', file);
          }}
        />
        <input
          ref={chatFileRef}
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            void handleImageUpload('chat', file);
          }}
        />

        {uploadError && (
          <p className="text-xs text-rose-600 dark:text-rose-400 text-center">{uploadError}</p>
        )}

        {/* TAB 1: Themes, 3D Glass Icons & Moving Glow */}
        {tab === 'themes' && (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="text-xs font-bold text-[var(--smax-text-secondary)]">
                {isAr ? 'سمة التطبيق كاملة' : 'Global App Theme'}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {UI_THEME_PRESETS.map((theme) => {
                  const selected = config.uiTheme === theme.id;
                  const pair = getMessageBubbleClasses(
                    config.messageColor,
                    theme.id,
                    config.customMessageHex
                  );
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => onUpdateConfig({ uiTheme: theme.id })}
                      className={`p-2.5 rounded-2xl border text-start space-y-1.5 transition-all cursor-pointer ${
                        theme.id === 'clear_glass' ||
                        theme.id === 'crystal_glass' ||
                        theme.id === 'elevated_matte'
                          ? 'col-span-2'
                          : ''
                      } ${
                        selected
                          ? 'border-[var(--smax-accent)] ring-2 ring-[var(--smax-accent)]/20 bg-[var(--smax-accent-soft)]/35'
                          : 'border-[var(--smax-border)] bg-[var(--smax-surface)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[var(--smax-text)]">
                          {isAr ? theme.ar : theme.en}
                        </span>
                        {selected && <Check className="w-4 h-4 text-[var(--smax-accent)] shrink-0" />}
                      </div>
                      <p className="text-[10.5px] text-[var(--smax-text-muted)] leading-snug">
                        {isAr ? theme.descAr : theme.descEn}
                      </p>
                      <div className="flex items-center justify-end gap-1.5 pt-0.5 pointer-events-none">
                        <span
                          className={`h-3.5 w-11 block ${pair.aiClass}`}
                        />
                        <span
                          className={`h-3.5 w-12 block ${pair.userClass}`}
                          style={pair.userStyle}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Icon Style including Realistic 3D Glowing Glass */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-[var(--smax-text-secondary)]">
                {isAr ? 'نمط الأيقونات والرموز' : 'Icon Style'}
              </div>
              <div className="grid grid-cols-4 gap-2">
                {ICON_STYLE_PRESETS.map((st) => {
                  const selected = config.iconStyle === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => onUpdateConfig({ iconStyle: st.id })}
                      className={`p-2 rounded-2xl border flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                        selected
                          ? 'border-[var(--smax-accent)] ring-2 ring-[var(--smax-accent)]/20 bg-[var(--smax-accent-soft)]/35'
                          : 'border-[var(--smax-border)] bg-[var(--smax-surface)]'
                      }`}
                    >
                      <span
                        className={`w-10 h-10 rounded-[13px] inline-flex items-center justify-center ${
                          st.id === 'glass_3d'
                            ? 'smax-icon-glass-3d'
                            : st.id === 'filled'
                              ? 'bg-gradient-to-br from-sky-500 to-indigo-600 text-white'
                              : st.id === 'soft'
                                ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                                : 'border-2 border-sky-500/70 text-sky-600 dark:text-sky-400 bg-transparent'
                        }`}
                      >
                        <Sparkles className="w-[18px] h-[18px]" />
                      </span>
                      <span className="text-[10px] font-semibold text-[var(--smax-text)] text-center leading-tight">
                        {isAr ? st.ar : st.en}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Moving Glow & Lights Control */}
            <div className="rounded-2xl border border-[var(--smax-border)] bg-[var(--smax-surface-subtle)] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-bold text-[var(--smax-text)]">
                  {isAr ? 'حركة التوهّج والأضواء' : 'Moving Glow & Lights'}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={config.animatedGlow}
                  onClick={() => onUpdateConfig({ animatedGlow: !config.animatedGlow })}
                  dir="ltr"
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center cursor-pointer ${
                    config.animatedGlow
                      ? 'bg-[var(--smax-accent)] justify-end'
                      : 'bg-slate-300 dark:bg-slate-700 justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
                </button>
              </div>
              {config.animatedGlow && (
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'calm', ar: 'هادئ (متنفس)', en: 'Calm Breathing' },
                      { id: 'dynamic', ar: 'متحرك (حيوي)', en: 'Dynamic' },
                    ] as const
                  ).map((sp) => (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => onUpdateConfig({ glowSpeed: sp.id })}
                      className={`min-h-9 rounded-xl border text-[11px] font-semibold cursor-pointer transition-all ${
                        config.glowSpeed === sp.id
                          ? 'border-[var(--smax-accent)] bg-[var(--smax-surface)] text-[var(--smax-accent)] shadow-xs'
                          : 'border-transparent text-[var(--smax-text-muted)]'
                      }`}
                    >
                      {isAr ? sp.ar : sp.en}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Phone Motion Sensor (Gyroscope) Control */}
            <div className="rounded-2xl border border-[var(--smax-border)] bg-[var(--smax-surface-subtle)] p-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-xl bg-[var(--smax-accent-soft)] text-[var(--smax-accent)] inline-flex items-center justify-center shrink-0">
                  <Compass className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--smax-text)] truncate">
                    {isAr ? 'تفاعل حركة الهاتف' : 'Phone Motion Parallax'}
                  </div>
                  <div className="text-[10px] text-[var(--smax-text-muted)] truncate">
                    {sensorStatus === 'active'
                      ? isAr
                        ? 'مفعّل — يميل الضوء والخلفيات مع هاتفك'
                        : 'Active — lighting & 3D worlds tilt with your phone'
                      : sensorStatus === 'needs-permission'
                        ? isAr
                          ? 'اضغط للسماح بحساس الميلان'
                          : 'Tap to allow motion sensor access'
                        : sensorStatus === 'denied'
                          ? isAr
                            ? 'تم رفض الإذن — يتفاعل باللمس فقط'
                            : 'Permission denied — touch parallax active'
                          : sensorStatus === 'listening'
                            ? isAr
                              ? 'جاهز لحركة الهاتف واللمس'
                              : 'Ready for phone tilt & touch'
                            : isAr
                              ? 'يتفاعل باللمس وحركة المؤشر'
                              : 'Reacts smoothly to touch & pointer'}
                  </div>
                </div>
              </div>
              {sensorStatus === 'needs-permission' || sensorStatus === 'denied' ? (
                <button
                  type="button"
                  onClick={() => void requestDeviceMotionPermission()}
                  className="min-h-8 px-2.5 rounded-xl bg-[var(--smax-accent)] text-white text-[11px] font-bold shrink-0 cursor-pointer active:scale-95 transition-transform"
                >
                  {isAr ? 'تفعيل' : 'Enable'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => recalibrateOrientation()}
                  className="min-h-8 px-2.5 rounded-xl border border-[var(--smax-border)] bg-[var(--smax-surface)] text-[var(--smax-text-secondary)] text-[11px] font-semibold shrink-0 cursor-pointer hover:border-[var(--smax-accent)] active:scale-95 transition-all"
                >
                  {isAr ? 'معايرة' : 'Center'}
                </button>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: Global / Home Wallpapers (Static, Animated & Upload from Phone) */}
        {tab === 'home' && (
          <div className="space-y-3.5">
            {/* Apply to all pages toggle */}
            <div className="rounded-2xl border border-[var(--smax-border)] bg-[var(--smax-surface-subtle)] px-3 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--smax-text)]">
                {isAr ? 'تطبيق الخلفية على كل الصفحات' : 'Apply to all pages'}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={config.applyWallpaperGlobally}
                onClick={() =>
                  onUpdateConfig({ applyWallpaperGlobally: !config.applyWallpaperGlobally })
                }
                dir="ltr"
                className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center cursor-pointer ${
                  config.applyWallpaperGlobally
                    ? 'bg-[var(--smax-accent)] justify-end'
                    : 'bg-slate-300 dark:bg-slate-700 justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {/* Upload from Phone prominent tile */}
              <button
                type="button"
                disabled={uploading}
                onClick={() => homeFileRef.current?.click()}
                className={`rounded-2xl p-1.5 border transition-all cursor-pointer ${
                  config.homeWallpaper === 'custom'
                    ? 'border-[var(--smax-accent)] ring-2 ring-[var(--smax-accent)]/25'
                    : 'border-dashed border-[var(--smax-border-strong)]/60 hover:border-[var(--smax-accent)]'
                }`}
              >
                <div
                  className="h-14 rounded-xl relative overflow-hidden bg-[var(--smax-surface-subtle)] flex items-center justify-center bg-cover bg-center"
                  style={
                    config.homeCustomImage
                      ? { backgroundImage: `url("${config.homeCustomImage}")` }
                      : undefined
                  }
                >
                  <span className="w-8 h-8 rounded-full bg-black/45 text-white inline-flex items-center justify-center backdrop-blur-xs">
                    <ImagePlus className="w-4 h-4" />
                  </span>
                </div>
                <span className="block mt-1 text-[10.5px] font-semibold text-[var(--smax-text-secondary)] truncate">
                  {uploading ? '...' : isAr ? 'من الهاتف' : 'From Phone'}
                </span>
              </button>

              {HOME_WALLPAPER_PRESETS.map((preset) => {
                const selected = config.homeWallpaper === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onUpdateConfig({ homeWallpaper: preset.id })}
                    className={`rounded-2xl p-1.5 border transition-all cursor-pointer ${
                      selected
                        ? 'border-[var(--smax-accent)] ring-2 ring-[var(--smax-accent)]/25'
                        : 'border-[var(--smax-border)] hover:border-[var(--smax-border-strong)]'
                    }`}
                  >
                    <div
                      className={`h-14 rounded-xl relative overflow-hidden ${preset.swatchClass}`}
                    >
                      {preset.animated && (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-1.5 start-1.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-black/60 text-white backdrop-blur-xs leading-none tracking-tight"
                        >
                          {isAr ? '3D حي' : 'Live 3D'}
                        </span>
                      )}
                      {selected && (
                        <span className="absolute top-1.5 end-1.5 w-5 h-5 rounded-full smax-accent-bg inline-flex items-center justify-center shadow-xs">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                    <span className="block mt-1 text-[10.5px] font-semibold text-[var(--smax-text-secondary)] truncate">
                      {isAr ? preset.ar : preset.en}
                    </span>
                  </button>
                );
              })}
            </div>

            {config.homeWallpaper === 'custom' && config.homeCustomImage && (
              <div className="space-y-2 rounded-2xl bg-[var(--smax-surface-subtle)] p-3">
                <div className="flex items-center justify-between text-xs font-semibold text-[var(--smax-text)]">
                  <span>{isAr ? 'تعتيم الخلفية للوضوح' : 'Backdrop Dim'}</span>
                  <span className="tabular-nums">{Math.round(config.homeDimOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.75}
                  step={0.05}
                  value={config.homeDimOpacity}
                  onChange={(e) => onUpdateConfig({ homeDimOpacity: Number(e.target.value) })}
                  className="w-full accent-[var(--smax-accent)]"
                />
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ homeWallpaper: 'default', homeCustomImage: null })}
                  className="text-xs font-semibold text-rose-600 dark:text-rose-400 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {isAr ? 'إزالة الصورة' : 'Remove image'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: AI Chat Wallpaper */}
        {tab === 'chat' && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={uploading}
                onClick={() => chatFileRef.current?.click()}
                className={`rounded-2xl p-1.5 border transition-all cursor-pointer ${
                  config.chatWallpaper === 'custom'
                    ? 'border-[var(--smax-accent)] ring-2 ring-[var(--smax-accent)]/25'
                    : 'border-dashed border-[var(--smax-border-strong)]/60 hover:border-[var(--smax-accent)]'
                }`}
              >
                <div
                  className="h-14 rounded-xl relative overflow-hidden bg-[var(--smax-surface-subtle)] flex items-center justify-center bg-cover bg-center"
                  style={
                    config.chatCustomImage
                      ? { backgroundImage: `url("${config.chatCustomImage}")` }
                      : undefined
                  }
                >
                  <span className="w-8 h-8 rounded-full bg-black/45 text-white inline-flex items-center justify-center backdrop-blur-xs">
                    <ImagePlus className="w-4 h-4" />
                  </span>
                </div>
                <span className="block mt-1 text-[10.5px] font-semibold text-[var(--smax-text-secondary)] truncate">
                  {uploading ? '...' : isAr ? 'من الهاتف' : 'From Phone'}
                </span>
              </button>

              {CHAT_WALLPAPER_PRESETS.map((preset) => {
                const selected = config.chatWallpaper === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onUpdateConfig({ chatWallpaper: preset.id })}
                    className={`rounded-2xl p-1.5 border transition-all cursor-pointer ${
                      selected
                        ? 'border-[var(--smax-accent)] ring-2 ring-[var(--smax-accent)]/25'
                        : 'border-[var(--smax-border)] hover:border-[var(--smax-border-strong)]'
                    }`}
                  >
                    <div className={`h-14 rounded-xl relative overflow-hidden ${preset.swatchClass}`}>
                      {preset.animated && (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-1.5 start-1.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-black/60 text-white backdrop-blur-xs leading-none tracking-tight"
                        >
                          {isAr ? '3D حي' : 'Live 3D'}
                        </span>
                      )}
                      {selected && (
                        <span className="absolute top-1.5 end-1.5 w-5 h-5 rounded-full smax-accent-bg inline-flex items-center justify-center shadow-xs">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                    <span className="block mt-1 text-[10.5px] font-semibold text-[var(--smax-text-secondary)] truncate">
                      {isAr ? preset.ar : preset.en}
                    </span>
                  </button>
                );
              })}
            </div>

            {config.chatWallpaper === 'custom' && config.chatCustomImage && (
              <div className="space-y-2 rounded-2xl bg-[var(--smax-surface-subtle)] p-3">
                <div className="flex items-center justify-between text-xs font-semibold text-[var(--smax-text)]">
                  <span>{isAr ? 'تعتيم الخلفية للوضوح' : 'Backdrop Dim'}</span>
                  <span className="tabular-nums">{Math.round(config.chatDimOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.75}
                  step={0.05}
                  value={config.chatDimOpacity}
                  onChange={(e) => onUpdateConfig({ chatDimOpacity: Number(e.target.value) })}
                  className="w-full accent-[var(--smax-accent)]"
                />
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ chatWallpaper: 'default', chatCustomImage: null })}
                  className="text-xs font-semibold text-rose-600 dark:text-rose-400 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {isAr ? 'إزالة الصورة' : 'Remove image'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: Global Accent & Message Colors with Custom Hex Pickers */}
        {tab === 'colors' && (
          <div className="space-y-4">
            {/* Live Chat Bubble Preview */}
            <div className="rounded-2xl p-3 bg-[var(--smax-surface-subtle)] border border-[var(--smax-border)] space-y-2">
              <div className="flex justify-end">
                <span
                  className={`px-3 py-1.5 text-xs font-medium ${previewBubbles.userClass}`}
                  style={previewBubbles.userStyle}
                >
                  {isAr ? 'اشرح لي قاعدة سلسلة التفاضل' : 'Explain the chain rule'}
                </span>
              </div>
              <div className="flex justify-start">
                <span
                  className={`px-3 py-1.5 text-xs inline-flex items-center gap-1.5 ${previewBubbles.aiClass}`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-[var(--smax-accent)]" />
                  {isAr ? 'بكل بساطة، نشتق الخارجية × الداخلية.' : 'Differentiate outer × inner.'}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-[var(--smax-text-secondary)]">
                {isAr ? 'اللون المميز للتطبيق' : 'App Accent Color'}
              </div>
              <div className="flex flex-wrap gap-2">
                {Object.values(ACCENT_TOKEN_SETS).map((preset) => {
                  const selected = !config.customAccentHex && activeAccent === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        onUpdateConfig({ customAccentHex: null });
                        onSelectAccent(preset.id);
                      }}
                      className={`min-h-9 px-3 rounded-xl border inline-flex items-center gap-2 text-xs font-semibold cursor-pointer transition-all ${
                        selected
                          ? 'border-[var(--smax-accent)] bg-[var(--smax-accent-soft)] text-[var(--smax-accent)] dark:text-white'
                          : 'border-[var(--smax-border)] bg-[var(--smax-surface)] text-[var(--smax-text)]'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0 ring-1 ring-black/10"
                        style={{ backgroundColor: preset.light }}
                      />
                      {isAr ? preset.labelAr : preset.labelEn}
                    </button>
                  );
                })}

                {/* Custom Accent Color Picker */}
                <label
                  className={`min-h-9 px-3 rounded-xl border inline-flex items-center gap-2 text-xs font-semibold cursor-pointer transition-all ${
                    config.customAccentHex
                      ? 'border-[var(--smax-accent)] bg-[var(--smax-accent-soft)] text-[var(--smax-accent)] dark:text-white'
                      : 'border-dashed border-[var(--smax-border-strong)]/70 bg-[var(--smax-surface)] text-[var(--smax-text)]'
                  }`}
                >
                  <input
                    type="color"
                    value={config.customAccentHex || '#0369a1'}
                    onChange={(e) => onUpdateConfig({ customAccentHex: e.target.value })}
                    className="w-4 h-4 rounded-full cursor-pointer border-0 p-0 bg-transparent"
                  />
                  {isAr ? 'لون مخصص' : 'Custom'}
                </label>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-[var(--smax-text-secondary)]">
                {isAr ? 'لون رسائلي في المحادثة' : 'Message Bubble Color'}
              </div>
              <div className="flex flex-wrap gap-2">
                {MESSAGE_COLOR_PRESETS.map((preset) => {
                  const selected = config.messageColor === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        onUpdateConfig({ messageColor: preset.id, customMessageHex: null })
                      }
                      className={`min-h-9 px-3 rounded-xl border inline-flex items-center gap-2 text-xs font-semibold cursor-pointer transition-all ${
                        selected
                          ? 'border-[var(--smax-accent)] bg-[var(--smax-accent-soft)] text-[var(--smax-accent)] dark:text-white'
                          : 'border-[var(--smax-border)] bg-[var(--smax-surface)] text-[var(--smax-text)]'
                      }`}
                    >
                      <span className={`w-3.5 h-3.5 rounded-full shrink-0 ${preset.swatchBg}`} />
                      {isAr ? preset.ar : preset.en}
                    </button>
                  );
                })}

                <label
                  className={`min-h-9 px-3 rounded-xl border inline-flex items-center gap-2 text-xs font-semibold cursor-pointer transition-all ${
                    config.messageColor === 'custom' && config.customMessageHex
                      ? 'border-[var(--smax-accent)] bg-[var(--smax-accent-soft)] text-[var(--smax-accent)] dark:text-white'
                      : 'border-dashed border-[var(--smax-border-strong)]/70 bg-[var(--smax-surface)] text-[var(--smax-text)]'
                  }`}
                >
                  <input
                    type="color"
                    value={config.customMessageHex || '#6366f1'}
                    onChange={(e) =>
                      onUpdateConfig({
                        messageColor: 'custom',
                        customMessageHex: e.target.value,
                      })
                    }
                    className="w-4 h-4 rounded-full cursor-pointer border-0 p-0 bg-transparent"
                  />
                  {isAr ? 'لون مخصص' : 'Custom'}
                </label>
              </div>
            </div>
          </div>
        )}

        {/* Reset Footer */}
        <div className="pt-2 border-t border-[var(--smax-border)]/60 flex justify-end">
          <button
            type="button"
            onClick={() => {
              onUpdateConfig({ ...DEFAULT_APPEARANCE_CONFIG });
              onSelectAccent('sky');
            }}
            className="min-h-9 px-3 rounded-xl text-xs font-semibold text-[var(--smax-text-muted)] hover:text-[var(--smax-text)] hover:bg-black/5 dark:hover:bg-white/5 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {isAr ? 'استعادة الافتراضي' : 'Reset'}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
};

export default AppearanceStudioSheet;
