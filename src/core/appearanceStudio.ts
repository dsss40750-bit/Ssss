import type React from 'react';
import { useEffect, useState } from 'react';

export const FEEDBACK_EMAIL = 'sda774214@gmail.com';
export const APPEARANCE_STORAGE_KEY = 'smax_appearance_studio_v1';
export const APPEARANCE_UPDATED_EVENT = 'smax-appearance-updated';
export const APP_RATING_STORAGE_KEY = 'smax_app_rating_v1';

export type HomeWallpaperId =
  | 'default'
  | 'aurora'
  | 'ocean'
  | 'sunset'
  | 'emerald'
  | 'dotgrid'
  | 'anim_aurora'
  | 'anim_nebula'
  | 'anim_ocean'
  | 'anim_fireflies'
  | 'anim_geometry'
  | 'custom';

export type ChatWallpaperId =
  | 'default'
  | 'mesh'
  | 'paper'
  | 'nebula'
  | 'dots'
  | 'anim_aurora'
  | 'anim_nebula'
  | 'anim_ocean'
  | 'anim_geometry'
  | 'custom';

export type MessageBubbleColorId =
  | 'accent'
  | 'sky'
  | 'indigo'
  | 'emerald'
  | 'rose'
  | 'amber'
  | 'slate'
  | 'custom';

export type UiThemeStyleId =
  | 'clear_glass'
  | 'crystal_glass'
  | 'elevated_matte'
  | 'balanced'
  | 'soft'
  | 'compact'
  | 'classic';
export type IconPackStyleId = 'filled' | 'glass_3d' | 'soft' | 'outlined';
export type GlowSpeedId = 'calm' | 'dynamic';

export interface AppearanceStudioConfig {
  homeWallpaper: HomeWallpaperId;
  homeCustomImage: string | null;
  homeDimOpacity: number; // 0.0 to 0.75
  applyWallpaperGlobally: boolean;
  chatWallpaper: ChatWallpaperId;
  chatCustomImage: string | null;
  chatDimOpacity: number; // 0.0 to 0.75
  messageColor: MessageBubbleColorId;
  customMessageHex: string | null;
  customAccentHex: string | null;
  uiTheme: UiThemeStyleId;
  iconStyle: IconPackStyleId;
  animatedGlow: boolean;
  glowSpeed: GlowSpeedId;
}

export const DEFAULT_APPEARANCE_CONFIG: AppearanceStudioConfig = {
  homeWallpaper: 'default',
  homeCustomImage: null,
  homeDimOpacity: 0.28,
  applyWallpaperGlobally: true,
  chatWallpaper: 'default',
  chatCustomImage: null,
  chatDimOpacity: 0.3,
  messageColor: 'accent',
  customMessageHex: null,
  customAccentHex: null,
  uiTheme: 'elevated_matte',
  iconStyle: 'filled',
  animatedGlow: true,
  glowSpeed: 'calm',
};

const VALID_HOME_WALLPAPERS = new Set<HomeWallpaperId>([
  'default',
  'aurora',
  'ocean',
  'sunset',
  'emerald',
  'dotgrid',
  'anim_aurora',
  'anim_nebula',
  'anim_ocean',
  'anim_fireflies',
  'anim_geometry',
  'custom',
]);
const VALID_CHAT_WALLPAPERS = new Set<ChatWallpaperId>([
  'default',
  'mesh',
  'paper',
  'nebula',
  'dots',
  'anim_aurora',
  'anim_nebula',
  'anim_ocean',
  'anim_geometry',
  'custom',
]);
const VALID_MESSAGE_COLORS = new Set<MessageBubbleColorId>([
  'accent',
  'sky',
  'indigo',
  'emerald',
  'rose',
  'amber',
  'slate',
  'custom',
]);
const VALID_UI_THEMES = new Set<UiThemeStyleId>([
  'clear_glass',
  'crystal_glass',
  'elevated_matte',
  'balanced',
  'soft',
  'compact',
  'classic',
]);
const VALID_ICON_STYLES = new Set<IconPackStyleId>(['filled', 'glass_3d', 'soft', 'outlined']);
const VALID_GLOW_SPEEDS = new Set<GlowSpeedId>(['calm', 'dynamic']);

function clampDim(val: unknown, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(0.75, Math.round(n * 100) / 100));
}

function sanitizeImageDataUrl(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed.startsWith('data:image/')) return null;
  if (trimmed.length > 1_800_000) return null;
  return trimmed;
}

export function sanitizeHexColor(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const cleaned = val.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(cleaned)) return cleaned;
  return null;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const valid = sanitizeHexColor(hex);
  if (!valid) return null;
  const num = Number.parseInt(valid.slice(1), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function hexToRgba(hex: string, alpha: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return `rgba(3, 105, 161, ${alpha})`;
  const clamped = Math.max(0, Math.min(1, alpha));
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${clamped})`;
}

export function getContrastTextColor(hex: string): '#FFFFFF' | '#0B1220' {
  const rgb = hexToRgb(hex);
  if (!rgb) return '#FFFFFF';
  // Relative luminance per WCAG
  const lum = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return lum > 0.62 ? '#0B1220' : '#FFFFFF';
}

export function computeCustomAccentTokens(hex: string, isDark: boolean) {
  const valid = sanitizeHexColor(hex);
  if (!valid) return null;
  const rgb = hexToRgb(valid)!;
  const shift = isDark ? 24 : -22;
  const hoverR = Math.max(0, Math.min(255, rgb.r + shift));
  const hoverG = Math.max(0, Math.min(255, rgb.g + shift));
  const hoverB = Math.max(0, Math.min(255, rgb.b + shift));
  const hover = `#${hoverR.toString(16).padStart(2, '0')}${hoverG.toString(16).padStart(2, '0')}${hoverB.toString(16).padStart(2, '0')}`;
  return {
    accent: valid,
    hover,
    contrast: getContrastTextColor(valid),
    soft: hexToRgba(valid, isDark ? 0.24 : 0.14),
    glowPrimary: hexToRgba(valid, isDark ? 0.52 : 0.45),
    glowSecondary: hexToRgba(hover, isDark ? 0.34 : 0.28),
  };
}

export function sanitizeAppearanceConfig(raw: unknown): AppearanceStudioConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_APPEARANCE_CONFIG };
  }
  const obj = raw as Partial<Record<keyof AppearanceStudioConfig, unknown>>;
  const homeCustomImage = sanitizeImageDataUrl(obj.homeCustomImage);
  const chatCustomImage = sanitizeImageDataUrl(obj.chatCustomImage);
  const customMessageHex = sanitizeHexColor(obj.customMessageHex);
  const customAccentHex = sanitizeHexColor(obj.customAccentHex);

  let homeWallpaper = VALID_HOME_WALLPAPERS.has(obj.homeWallpaper as HomeWallpaperId)
    ? (obj.homeWallpaper as HomeWallpaperId)
    : DEFAULT_APPEARANCE_CONFIG.homeWallpaper;
  if (homeWallpaper === 'custom' && !homeCustomImage) {
    homeWallpaper = 'default';
  }

  let chatWallpaper = VALID_CHAT_WALLPAPERS.has(obj.chatWallpaper as ChatWallpaperId)
    ? (obj.chatWallpaper as ChatWallpaperId)
    : DEFAULT_APPEARANCE_CONFIG.chatWallpaper;
  if (chatWallpaper === 'custom' && !chatCustomImage) {
    chatWallpaper = 'default';
  }

  let messageColor = VALID_MESSAGE_COLORS.has(obj.messageColor as MessageBubbleColorId)
    ? (obj.messageColor as MessageBubbleColorId)
    : DEFAULT_APPEARANCE_CONFIG.messageColor;
  if (messageColor === 'custom' && !customMessageHex) {
    messageColor = 'accent';
  }

  return {
    homeWallpaper,
    homeCustomImage,
    homeDimOpacity: clampDim(obj.homeDimOpacity, DEFAULT_APPEARANCE_CONFIG.homeDimOpacity),
    applyWallpaperGlobally:
      typeof obj.applyWallpaperGlobally === 'boolean'
        ? obj.applyWallpaperGlobally
        : DEFAULT_APPEARANCE_CONFIG.applyWallpaperGlobally,
    chatWallpaper,
    chatCustomImage,
    chatDimOpacity: clampDim(obj.chatDimOpacity, DEFAULT_APPEARANCE_CONFIG.chatDimOpacity),
    messageColor,
    customMessageHex,
    customAccentHex,
    uiTheme: VALID_UI_THEMES.has(obj.uiTheme as UiThemeStyleId)
      ? (obj.uiTheme as UiThemeStyleId)
      : DEFAULT_APPEARANCE_CONFIG.uiTheme,
    iconStyle: VALID_ICON_STYLES.has(obj.iconStyle as IconPackStyleId)
      ? (obj.iconStyle as IconPackStyleId)
      : DEFAULT_APPEARANCE_CONFIG.iconStyle,
    animatedGlow:
      typeof obj.animatedGlow === 'boolean'
        ? obj.animatedGlow
        : DEFAULT_APPEARANCE_CONFIG.animatedGlow,
    glowSpeed: VALID_GLOW_SPEEDS.has(obj.glowSpeed as GlowSpeedId)
      ? (obj.glowSpeed as GlowSpeedId)
      : DEFAULT_APPEARANCE_CONFIG.glowSpeed,
  };
}

export function loadAppearanceConfig(): AppearanceStudioConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_APPEARANCE_CONFIG };
  try {
    const raw = window.localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_APPEARANCE_CONFIG };
    return sanitizeAppearanceConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_APPEARANCE_CONFIG };
  }
}

const APPEARANCE_IMAGES_KV_KEY = 'smax_appearance_custom_images_v1';

interface StoredCustomImages {
  homeCustomImage?: string | null;
  chatCustomImage?: string | null;
  homeWallpaper?: HomeWallpaperId;
  chatWallpaper?: ChatWallpaperId;
}

async function persistCustomImagesToIdb(clean: AppearanceStudioConfig): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const { setKvValue } = await import('./db.ts');
    await setKvValue<StoredCustomImages>(APPEARANCE_IMAGES_KV_KEY, {
      homeCustomImage: clean.homeCustomImage,
      chatCustomImage: clean.chatCustomImage,
      homeWallpaper: clean.homeWallpaper,
      chatWallpaper: clean.chatWallpaper,
    });
  } catch {
    // ignore IDB errors
  }
}

async function hydrateCustomImagesFromIdb(): Promise<StoredCustomImages | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const { getKvValue } = await import('./db.ts');
    return await getKvValue<StoredCustomImages>(APPEARANCE_IMAGES_KV_KEY);
  } catch {
    return null;
  }
}

export function saveAppearanceConfig(next: AppearanceStudioConfig): AppearanceStudioConfig {
  const clean = sanitizeAppearanceConfig(next);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // QuotaExceededError on mobile: save slim config without large base64 images so theme/presets still persist
      try {
        const slim: AppearanceStudioConfig = {
          ...clean,
          homeCustomImage: null,
          chatCustomImage: null,
          homeWallpaper: clean.homeWallpaper === 'custom' ? 'default' : clean.homeWallpaper,
          chatWallpaper: clean.chatWallpaper === 'custom' ? 'default' : clean.chatWallpaper,
        };
        window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(slim));
      } catch {
        // ignore if storage is completely unavailable
      }
    }
    void persistCustomImagesToIdb(clean);
    window.dispatchEvent(new CustomEvent(APPEARANCE_UPDATED_EVENT, { detail: clean }));
  }
  return clean;
}

export function updateAppearanceConfig(
  partial: Partial<AppearanceStudioConfig>
): AppearanceStudioConfig {
  const current = loadAppearanceConfig();
  return saveAppearanceConfig({ ...current, ...partial });
}

export function useAppearanceConfig(): [
  AppearanceStudioConfig,
  (partial: Partial<AppearanceStudioConfig>) => void,
] {
  const [config, setConfig] = useState<AppearanceStudioConfig>(() => loadAppearanceConfig());

  useEffect(() => {
    let active = true;
    // Hydrate custom wallpapers from IndexedDB if localStorage dropped them due to quota pressure
    void hydrateCustomImagesFromIdb().then((stored) => {
      if (!active || !stored) return;
      setConfig((prev) => {
        const nextHomeImg = prev.homeCustomImage ?? sanitizeImageDataUrl(stored.homeCustomImage);
        const nextChatImg = prev.chatCustomImage ?? sanitizeImageDataUrl(stored.chatCustomImage);
        const nextHomeWp =
          prev.homeWallpaper === 'default' && stored.homeWallpaper === 'custom' && nextHomeImg
            ? 'custom'
            : prev.homeWallpaper;
        const nextChatWp =
          prev.chatWallpaper === 'default' && stored.chatWallpaper === 'custom' && nextChatImg
            ? 'custom'
            : prev.chatWallpaper;
        if (
          nextHomeImg === prev.homeCustomImage &&
          nextChatImg === prev.chatCustomImage &&
          nextHomeWp === prev.homeWallpaper &&
          nextChatWp === prev.chatWallpaper
        ) {
          return prev;
        }
        return sanitizeAppearanceConfig({
          ...prev,
          homeCustomImage: nextHomeImg,
          chatCustomImage: nextChatImg,
          homeWallpaper: nextHomeWp,
          chatWallpaper: nextChatWp,
        });
      });
    });

    const onUpdated = (e: Event) => {
      const custom = e as CustomEvent<AppearanceStudioConfig>;
      if (custom.detail) {
        setConfig(sanitizeAppearanceConfig(custom.detail));
      } else {
        setConfig(loadAppearanceConfig());
      }
    };
    window.addEventListener(APPEARANCE_UPDATED_EVENT, onUpdated);
    return () => {
      active = false;
      window.removeEventListener(APPEARANCE_UPDATED_EVENT, onUpdated);
    };
  }, []);

  const update = (partial: Partial<AppearanceStudioConfig>) => {
    const next = updateAppearanceConfig(partial);
    setConfig(next);
  };

  return [config, update];
}

export const HOME_WALLPAPER_PRESETS: Array<{
  id: Exclude<HomeWallpaperId, 'custom'>;
  ar: string;
  en: string;
  animated?: boolean;
  swatchClass: string;
}> = [
  { id: 'default', ar: 'افتراضي', en: 'Default', swatchClass: 'bg-[#f6f5f1] dark:bg-[#0c0f14]' },
  {
    id: 'anim_geometry',
    ar: 'الشعاب المرجانية',
    en: 'Coral Reef',
    animated: true,
    swatchClass:
      'bg-[radial-gradient(circle_at_50%_18%,#67e8f9_0%,#0284c7_38%,#854d0e_78%,#0b2e3c_100%)]',
  },
  {
    id: 'anim_ocean',
    ar: 'الفضاء والمجرات',
    en: 'Deep Space',
    animated: true,
    swatchClass:
      'bg-[radial-gradient(ellipse_at_50%_50%,#fcd34d_0%,#a855f7_22%,#1e3a8a_52%,#030712_100%)]',
  },
  {
    id: 'anim_aurora',
    ar: 'فوق السحاب',
    en: 'Above Clouds',
    animated: true,
    swatchClass:
      'bg-[linear-gradient(180deg,#0369a1_0%,#7dd3fc_36%,#fef3c7_58%,#e2e8f0_100%)]',
  },
  {
    id: 'aurora',
    ar: 'شفق ثابت',
    en: 'Aurora',
    swatchClass:
      'bg-gradient-to-br from-sky-200 via-indigo-200 to-cyan-100 dark:from-sky-950 dark:via-indigo-950 dark:to-slate-900',
  },
  {
    id: 'ocean',
    ar: 'محيط',
    en: 'Ocean',
    swatchClass:
      'bg-gradient-to-b from-sky-100 via-blue-100 to-teal-100 dark:from-slate-900 dark:via-sky-950 dark:to-teal-950',
  },
  {
    id: 'sunset',
    ar: 'غروب دافئ',
    en: 'Sunset',
    swatchClass:
      'bg-gradient-to-br from-rose-100 via-amber-100 to-violet-100 dark:from-rose-950 dark:via-slate-900 dark:to-indigo-950',
  },
  {
    id: 'emerald',
    ar: 'زمردي',
    en: 'Emerald',
    swatchClass:
      'bg-gradient-to-br from-emerald-100 via-teal-50 to-sky-100 dark:from-emerald-950 dark:via-slate-900 dark:to-cyan-950',
  },
  {
    id: 'dotgrid',
    ar: 'نقاط',
    en: 'Dot Grid',
    swatchClass: 'bg-slate-100 dark:bg-slate-900 smax-wp-dotgrid-swatch',
  },
];

export const CHAT_WALLPAPER_PRESETS: Array<{
  id: Exclude<ChatWallpaperId, 'custom'>;
  ar: string;
  en: string;
  animated?: boolean;
  swatchClass: string;
}> = [
  { id: 'default', ar: 'افتراضي', en: 'Default', swatchClass: 'bg-[#f6f5f1] dark:bg-[#0c0f14]' },
  {
    id: 'anim_geometry',
    ar: 'الشعاب المرجانية',
    en: 'Coral Reef',
    animated: true,
    swatchClass:
      'bg-[radial-gradient(circle_at_50%_18%,#67e8f9_0%,#0284c7_38%,#854d0e_78%,#0b2e3c_100%)]',
  },
  {
    id: 'anim_ocean',
    ar: 'الفضاء والمجرات',
    en: 'Deep Space',
    animated: true,
    swatchClass:
      'bg-[radial-gradient(ellipse_at_50%_50%,#fcd34d_0%,#a855f7_22%,#1e3a8a_52%,#030712_100%)]',
  },
  {
    id: 'anim_aurora',
    ar: 'فوق السحاب',
    en: 'Above Clouds',
    animated: true,
    swatchClass:
      'bg-[linear-gradient(180deg,#0369a1_0%,#7dd3fc_36%,#fef3c7_58%,#e2e8f0_100%)]',
  },
  {
    id: 'mesh',
    ar: 'ضبابي',
    en: 'Soft Mesh',
    swatchClass:
      'bg-gradient-to-br from-sky-100/90 via-white to-indigo-100/80 dark:from-sky-950/70 dark:via-slate-950 dark:to-indigo-950/70',
  },
  {
    id: 'paper',
    ar: 'ورقي دافئ',
    en: 'Warm Paper',
    swatchClass: 'bg-[#f6f1e6] dark:bg-[#1a1815]',
  },
  {
    id: 'nebula',
    ar: 'ليلي هادئ',
    en: 'Nebula',
    swatchClass:
      'bg-gradient-to-tr from-indigo-100 via-sky-50 to-violet-100 dark:from-slate-950 dark:via-indigo-950 dark:to-sky-950',
  },
  {
    id: 'dots',
    ar: 'شبكة نقاط',
    en: 'Dotted',
    swatchClass: 'bg-slate-100 dark:bg-slate-900 smax-wp-dotgrid-swatch',
  },
];

export const MESSAGE_COLOR_PRESETS: Array<{
  id: Exclude<MessageBubbleColorId, 'custom'>;
  ar: string;
  en: string;
  swatchBg: string;
  userBubbleClass: string;
}> = [
  {
    id: 'accent',
    ar: 'لون التطبيق',
    en: 'App Accent',
    swatchBg: 'bg-[var(--smax-accent)]',
    userBubbleClass: 'smax-accent-bg shadow-sm',
  },
  {
    id: 'sky',
    ar: 'أزرق سماوي',
    en: 'Sky',
    swatchBg: 'bg-sky-600',
    userBubbleClass: 'bg-sky-600 text-white shadow-sm',
  },
  {
    id: 'indigo',
    ar: 'نيلي',
    en: 'Indigo',
    swatchBg: 'bg-indigo-600',
    userBubbleClass: 'bg-indigo-600 text-white shadow-sm',
  },
  {
    id: 'emerald',
    ar: 'زمردي',
    en: 'Emerald',
    swatchBg: 'bg-emerald-600',
    userBubbleClass: 'bg-emerald-600 text-white shadow-sm',
  },
  {
    id: 'rose',
    ar: 'وردي',
    en: 'Rose',
    swatchBg: 'bg-rose-600',
    userBubbleClass: 'bg-rose-600 text-white shadow-sm',
  },
  {
    id: 'amber',
    ar: 'كهرماني',
    en: 'Amber',
    swatchBg: 'bg-amber-600',
    userBubbleClass: 'bg-amber-600 text-white shadow-sm',
  },
  {
    id: 'slate',
    ar: 'داكن هادئ',
    en: 'Slate',
    swatchBg: 'bg-slate-700',
    userBubbleClass: 'bg-slate-800 dark:bg-slate-700 text-white shadow-sm',
  },
];

export const UI_THEME_PRESETS: Array<{
  id: UiThemeStyleId;
  ar: string;
  en: string;
  descAr: string;
  descEn: string;
  userShapeClass: string;
  aiShapeClass: string;
}> = [
  {
    id: 'clear_glass',
    ar: 'السائل الزجاجي المضيء',
    en: 'Luminous Liquid Glass',
    descAr: 'ألواح سائل زجاجي شفاف متوهّجة تتفاعل مع إضاءة الخلفية في كل الشاشات مع أيقونات زجاجية لامعة',
    descEn: 'Fluid luminous translucent glass panes reacting to live wallpaper lighting across every screen',
    userShapeClass: 'rounded-[22px] rounded-be-md smax-clear-bubble-user',
    aiShapeClass: 'rounded-[22px] rounded-bs-md smax-clear-bubble-ai',
  },
  {
    id: 'crystal_glass',
    ar: 'فضاء ثلاثي الأبعاد 4K',
    en: 'Spatial Glass 3D 4K',
    descAr: 'ألواح زجاجية عائمة في الفضاء تعكس الإضاءة والظلال الحية بدقة عالية',
    descEn: 'Floating optical slabs reacting to live light, tilt, and directional shadows',
    userShapeClass: 'rounded-[20px] rounded-be-md smax-crystal-bubble-user',
    aiShapeClass: 'rounded-[20px] rounded-bs-md smax-crystal-bubble-ai',
  },
  {
    id: 'elevated_matte',
    ar: 'طبقي هادئ + زجاج',
    en: 'Elevated Matte',
    descAr: 'سطوح نظيفة حادة مع زجاج عائم وتوهج حي',
    descEn: 'Clean crisp matte surfaces + floating glass',
    userShapeClass: 'rounded-[20px] rounded-be-md border border-white/25',
    aiShapeClass: 'rounded-[20px] rounded-bs-md',
  },
  {
    id: 'balanced',
    ar: 'متوازن',
    en: 'Balanced',
    descAr: 'زوايا ناعمة وتباين نظيف',
    descEn: 'Clean neutral surfaces',
    userShapeClass: 'rounded-2xl rounded-be-sm',
    aiShapeClass: 'rounded-2xl rounded-bs-sm',
  },
  {
    id: 'soft',
    ar: 'ناعم',
    en: 'Soft Pill',
    descAr: 'بطاقات ورسائل مستديرة جداً',
    descEn: 'Extra-rounded bubbles',
    userShapeClass: 'rounded-[26px] rounded-be-md',
    aiShapeClass: 'rounded-[26px] rounded-bs-md',
  },
  {
    id: 'compact',
    ar: 'حاد وعصري',
    en: 'Sharp',
    descAr: 'خطوط هندسية دقيقة',
    descEn: 'Crisp compact corners',
    userShapeClass: 'rounded-lg rounded-be-none',
    aiShapeClass: 'rounded-lg rounded-bs-none',
  },
  {
    id: 'classic',
    ar: 'كلاسيكي',
    en: 'Classic',
    descAr: 'ظلال دافئة وإطارات خفيفة',
    descEn: 'Warm classic frames',
    userShapeClass: 'rounded-xl rounded-be-xs border border-white/15',
    aiShapeClass: 'rounded-xl rounded-bs-xs shadow-sm',
  },
];

export const ICON_STYLE_PRESETS: Array<{
  id: IconPackStyleId;
  ar: string;
  en: string;
}> = [
  { id: 'glass_3d', ar: 'زجاج متوهّج', en: '3D Glass' },
  { id: 'filled', ar: 'ملوّنة', en: 'Filled' },
  { id: 'soft', ar: 'زجاجية ناعمة', en: 'Soft Tint' },
  { id: 'outlined', ar: 'مفرّغة', en: 'Outlined' },
];

export function getMessageBubbleClasses(
  colorId: MessageBubbleColorId,
  themeId: UiThemeStyleId,
  customMessageHex?: string | null
): { userClass: string; aiClass: string; userStyle?: React.CSSProperties } {
  const theme = UI_THEME_PRESETS.find((th) => th.id === themeId) ?? UI_THEME_PRESETS[0];
  const isCrystal = themeId === 'crystal_glass' || themeId === 'clear_glass';
  const aiBase = isCrystal
    ? `${theme.aiShapeClass} text-[var(--smax-text)]`
    : `${theme.aiShapeClass} bg-[var(--smax-surface)]/92 text-[var(--smax-text)] border border-[var(--smax-border)] shadow-xs`;
  if (colorId === 'custom' && customMessageHex && sanitizeHexColor(customMessageHex)) {
    const cleanHex = sanitizeHexColor(customMessageHex)!;
    return {
      userClass: `${theme.userShapeClass} shadow-sm`,
      aiClass: aiBase,
      userStyle: {
        backgroundColor: isCrystal ? hexToRgba(cleanHex, themeId === 'clear_glass' ? 0.72 : 0.84) : cleanHex,
        color: getContrastTextColor(cleanHex),
      },
    };
  }
  const color =
    MESSAGE_COLOR_PRESETS.find((c) => c.id === colorId) ?? MESSAGE_COLOR_PRESETS[0];
  return {
    userClass: `${theme.userShapeClass} ${color.userBubbleClass}`,
    aiClass: aiBase,
  };
}

export function buildFeedbackMailto(
  category: 'suggestion' | 'bug' | 'question',
  message: string,
  contact?: string,
  recipient = FEEDBACK_EMAIL
): string {
  const categoryLabel =
    category === 'bug'
      ? 'بلاغ خطأ — smax'
      : category === 'question'
        ? 'استفسار — smax'
        : 'اقتراح / ملاحظة — smax';
  const lines = [
    message.trim(),
    contact?.trim() ? `\nللتواصل: ${contact.trim()}` : '',
    '\n---',
    'تطبيق smax',
  ].filter(Boolean);
  const subject = encodeURIComponent(categoryLabel);
  const body = encodeURIComponent(lines.join('\n'));
  return `mailto:${recipient}?subject=${subject}&body=${body}`;
}

export function compressWallpaperFile(file: File, maxDimension = 1200): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('Empty image data'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        try {
          resolve(canvas.toDataURL('image/jpeg', 0.72));
        } catch (err) {
          reject(err);
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export function loadSavedAppRating(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const v = Number(window.localStorage.getItem(APP_RATING_STORAGE_KEY) ?? '0');
    return v >= 1 && v <= 5 ? Math.round(v) : 0;
  } catch {
    return 0;
  }
}

export function saveAppRating(stars: number): number {
  const clean = Math.max(1, Math.min(5, Math.round(stars)));
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(APP_RATING_STORAGE_KEY, String(clean));
    } catch {
      // Ignore storage errors
    }
  }
  return clean;
}
