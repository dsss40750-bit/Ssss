# دليل بناء وتوقيع تطبيق أندرويد (APK) لتطبيق smax

يشرح هذا الدليل خطوة بخطوة كيفية تحويل تطبيق **smax** إلى ملف أندرويد (APK) باستخدام **Capacitor** على جهازك المحلي.

> **ملاحظة أمنية مهمة:** لا تضع أبداً مفتاح `GEMINI_API_KEY` داخل التطبيق أو داخل ملفات أندرويد. جميع وظائف الدراسة المحلية (المكتبة، قارئ PDF، الفهرس والبحث المحلي، المهام، الخطط، البطاقات، الحاسبة) تعمل بدون إنترنت وبدون أي مفتاح. المساعد الذكي فقط يتصل بسيرفرك السحابي حيث يُحفظ المفتاح بأمان في بيئة السيرفر.

---

## 1. المتطلبات الأساسية على جهازك

1. **Node.js** (الإصدار 20 أو أحدث): [https://nodejs.org](https://nodejs.org)
2. **Java JDK** (الإصدار 17 أو 21 — يُثبّت غالباً تلقائياً مع Android Studio).
3. **Android Studio**: [https://developer.android.com/studio](https://developer.android.com/studio)
   - أثناء التثبيت، تأكد من تفعيل:
     - **Android SDK**
     - **Android SDK Platform-Tools**
     - **Android SDK Build-Tools**

---

## 2. تجهيز المشروع وبناء نسخة الويب

افتح الطرفية (Terminal) داخل مجلد المشروع ونفّذ:

```bash
npm install
```

### ضبط عنوان السيرفر السحابي (اختياري لكن مهم للمساعد الذكي)
لأن التطبيق المثبّت يعمل من داخل WebView وليس من نفس نطاق السيرفر، عيّن رابط سيرفرك المنشور قبل البناء:

- على Linux / macOS:
  ```bash
  VITE_API_BASE_URL="https://your-smax-server.example.com" npm run build
  ```
- على Windows (PowerShell):
  ```powershell
  $env:VITE_API_BASE_URL="https://your-smax-server.example.com"
  npm run build
  ```

يمكن أيضاً للمستخدم تغيير عنوان السيرفر أو إدخاله لاحقاً من داخل التطبيق:
**الإعدادات → المساعد الذكي → عنوان السيرفر السحابي**.

---

## 3. إنشاء مجلد أندرويد ومزامنة الملفات

نفّذ الأمر التالي **مرة واحدة فقط** لإضافة منصة أندرويد:

```bash
npx cap add android
```

ثم في كل مرة تعدّل فيها الكود وتعيد البناء، نفّذ:

```bash
npm run build
npm run cap:sync
```

> ملاحظة: يعطّل التطبيق تسجيل الـ Service Worker تلقائياً عند العمل داخل Capacitor WebView لتجنب أي تعارض مع تحميل الملفات المحلية أو التخزين.

---

## 4. التحقق من وجود ملفات قارئ PDF العربية داخل التطبيق

قبل توليد ملف APK، تأكد أن ملفات `pdfjs` (وخصوصاً الخطوط وخرائط الأحرف العربية `cmaps`) نُسخت بالكامل إلى مجلد أصول أندرويد:

```bash
ls -la android/app/src/main/assets/public/pdfjs/
ls -la android/app/src/main/assets/public/pdfjs/cmaps/ | head
```

يجب أن تجد:
- `pdf.min.js` و `pdf.worker.min.js` (أو ملفات الحزمة)
- مجلد `cmaps/` (ويحتوي على ملفات `.bcmap` للخطوط العربية وCJK)
- مجلد `standard_fonts/` (إن وُجد في `dist/pdfjs/`)

إذا لم تجد `cmaps/`، تأكد من وجوده في `dist/pdfjs/cmaps/` بعد `npm run build` ثم أعد تشغيل `npm run cap:sync`.

---

## 5. فتح المشروع وبناء APK من Android Studio

افتح مشروع أندرويد:

```bash
npm run cap:open
```

انتظر حتى ينتهي Android Studio من مزامنة **Gradle**.

### أ) لبناء نسخة تجريبية (Debug APK)
1. من القائمة العلوية: **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
2. بعد الانتهاء، تجد الملف في:
   `android/app/build/outputs/apk/debug/app-debug.apk`

### ب) لإنشاء مفتاح التوقيع (Keystore) وبناء نسخة موقّعة (Release APK)
1. من القائمة العلوية: **Build → Generate Signed Bundle / APK...**
2. اختر **APK** ثم **Next**.
3. اضغط **Create new...** لإنشاء ملف Keystore جديد:
   - احفظ الملف (مثلاً `smax-release.jks`) في مكان آمن **خارج** مستودع Git.
   - أدخل كلمة مرور قوية وبيانات الشهادة (Alias، Password، Name).
   - **مهم:** احتفظ بنسخة احتياطية من ملف Keystore وكلمات المرور؛ لا يمكنك تحديث التطبيق على أجهزة المستخدمين بدون نفس المفتاح.
4. اختر **release** ثم **Create**.
5. تجد ملف APK الموقّع في:
   `android/app/build/outputs/apk/release/app-release.apk`

---

## 6. التحقق النهائي من ملفات PDF داخل الـ APK

يمكنك فحص محتوى الـ APK للتأكد من تضمين ملفات `pdfjs` قبل توزيعه:

```bash
unzip -l android/app/build/outputs/apk/release/app-release.apk | grep "assets/public/pdfjs/" | head -n 30
```

كما يُنصح بتثبيت الـ APK على هاتف حقيقي واختبار:
1. فتح ملف PDF عربي **بدون اتصال بالإنترنت** (وضع الطيران).
2. البحث داخل المستندات وفهرستها محلياً.
3. زر الرجوع (Back) في أندرويد داخل القارئ والإعدادات والنوافذ المنبثقة.
4. المساعد الذكي بعد الاتصال بالإنترنت والتأكد من عمل رابط السيرفر السحابي.

---

## 7. ملخص سريع للأوامر

| الغرض | الأمر |
|---|---|
| تثبيت الحزم | `npm install` |
| بناء نسخة الويب | `npm run build` |
| إضافة منصة أندرويد (مرة واحدة) | `npx cap add android` |
| مزامنة التغييرات مع أندرويد | `npm run cap:sync` |
| فتح Android Studio | `npm run cap:open` |
