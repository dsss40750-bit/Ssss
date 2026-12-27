# دليل التصميم — smax

هذا الدليل يلخص نظام التصميم الموحّد لتطبيق **smax** (عربي RTL أولاً للجوال، مع دعم كامل للإنجليزية والوضعين الفاتح والداكن).

## 1. مصدر الحقيقة للألوان والمتغيرات (Design Tokens)
- الملف المرجعي في الكود: `src/core/designTokens.ts`
- متغيرات CSS وربط Tailwind v4: `src/index.css` (على `:root` و`.dark` مع `@theme`).
- **الوضع الفاتح:** خلفية `#F4F7FB`، سطح البطاقات `#FFFFFF`، نص أساسي `#0F172A`، نص ثانوي `#334155`، نص خافت `#475569`.
- **الوضع الداكن (Dark Slate مريح وليس أسود خالصاً):** خلفية `#0F172A`، سطح البطاقات `#162033`، سطح مرتفع `#1E293B`، نص أساسي `#F1F5F9`.
- **ألوان التمييز الخمسة (Accents):** `sky`، `emerald`، `violet`، `amber`، `rose` — جميعها مهيأة في الوضعين الفاتح والداكن عبر `ACCENT_TOKEN_SETS` وتُستمد منها الإعدادات تلقائياً (`src/core/settingsMigration.ts`).
- **ألوان المواد الدراسية (عمى الألوان):** لوحة Okabe-Ito ثابتة (`SUBJECT_COLOR_PALETTE`) مع دالة حتمية `getAccessibleSubjectColor(key)`.

## 2. الخطوط والأرقام (Offline-First)
- خطوط مدمجة محلياً داخل الحزمة عبر `@fontsource/*` (بدون اعتماد على CDN خارجي، مع `font-display: swap`):
  - **العربية:** `IBM Plex Sans Arabic` (الأوزان 400–700).
  - **اللاتينية:** `Plus Jakarta Sans` (الأوزان 500–700).
  - **الرياضيات والأكواد:** `IBM Plex Mono` (الأوزان 400–600).
- راحة القراءة العربية: `line-height: 1.65` و`letter-spacing: 0`.
- نمط الأرقام: يدعم القياسية (`123`) والعربية الهندية (`١٢٣`) من الإعدادات عبر `formatLocaleNumber`.

## 3. المسافات وRTL والتجاوب
- سلم المسافات: `4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 / 48px` (`SPACING_SCALE`).
- **الخصائص المنطقية فقط:** استخدم `ms-`, `me-`, `ps-`, `pe-`, `border-e`, `border-s`, `text-start`, `text-end` بدلاً من `left/right`.
- **الهوامش الآمنة:** `viewport-fit=cover` مع `.pt-safe` و`.pb-safe` و`.pb-safe-nav`.
- **التنقل:** شريط سفلي من 5 عناصر على الجوال (`lg:hidden`) مع شارة عدد البطاقات المستحقة وورقة `"المزيد"`، وقائمة جانبية ثابتة على الشاشات الكبيرة (`lg:flex`).

## 4. المكونات المشتركة
- `src/ui/UiPrimitives.tsx`: `UiButton`, `UiCard`, `UiBadge`, `UiInput`, `UiEmptyState`, `UiSkeletonRow` (أهداف لمس `min-h-12` = 48px وحالات كاملة: عادي، نشط، تركيز مرئي، معطّل، تحميل، خطأ).
- `src/ui/BottomSheet.tsx`: ورقة سفلية بمقبض سحب وإغلاق بالسحب للأسفل (`swipe-down`) ومفتاح `Escape` وزر الرجوع في أندرويد.
- `src/ui/SegmentedTabs.tsx`: تبويبات أفقية قابلة للتمرير مع دعم أسهم لوحة المفاتيح باتجاه RTL وحفظ آخر تبويب نشط.
- `src/ui/SimpleCharts.tsx`: رسوم SVG خفيفة بدون مكتبات ثقيلة (`SimpleBarChart`, `SimpleProgressRing`) مع `role="img"` و`aria-label` ونص مرافق.
- `src/ui/ConfirmDialog.tsx` و`src/ui/ErrorBoundary.tsx`: متغيرات موحّدة ودعم لوحة المفاتيح وزر `"إعادة تحميل"`.

## 5. الوصول والأداء
- **WCAG 2.2 AA:** جميع أزواج النصوص >= 4.5:1 وحدود عناصر الواجهة >= 3:1 في الوضعين الفاتح والداكن ولجميع ألوان التمييز الخمسة.
- **الاختبار الآلي:** `src/contract/__tests__/designTokensAndContrast.test.ts` يفشل عند هبوط أي تباين عن الحد.
- **التنقل والحركة:** مدد `150/200/300ms` مع احترام `prefers-reduced-motion` وإعداد `"تقليل الحركة"`.
- **تقسيم الكود (Code Splitting):** الشاشات الثقيلة محمّلة بـ `React.lazy` + `Suspense` مع `ErrorBoundary` لكل شاشة.

## 6. كيف تضيف واجهة جديدة بشكل متسق؟
1. استخدم `var(--smax-*)` أو أصناف `smax-surface` و`smax-accent-bg` بدلاً من كتابة ألوان صلبة.
2. التزم بـ `min-h-12` (`48px`) وتباعد `gap-2` (`8px`) للأزرار وأهداف اللمس، وأضف `aria-label` لأزرار الأيقونات فقط.
3. استخدم الخصائص المنطقية (`text-start`, `ms-`, `me-`) واختبر في الوضعين الفاتح والداكن.
4. شغّل التدقيق بعد التعديلات:
   ```bash
   npx tsx scripts/design-audit.ts
   npm run lint && npm test && npm run build
   ```
