export interface UnitDef {
  id: string;
  labelAr: string;
  labelEn: string;
  symbol: string;
  toBase: (v: number) => number;
  fromBase: (v: number) => number;
}

export interface UnitCategory {
  id: string;
  labelAr: string;
  labelEn: string;
  units: UnitDef[];
}

const linear = (id: string, labelAr: string, labelEn: string, symbol: string, factor: number): UnitDef => ({
  id,
  labelAr,
  labelEn,
  symbol,
  toBase: (v) => v * factor,
  fromBase: (v) => v / factor,
});

export const UNIT_CATEGORIES: UnitCategory[] = [
  {
    id: 'length',
    labelAr: 'الطول',
    labelEn: 'Length',
    units: [
      linear('m', 'متر', 'Meter', 'm', 1),
      linear('km', 'كيلومتر', 'Kilometer', 'km', 1000),
      linear('cm', 'سنتيمتر', 'Centimeter', 'cm', 0.01),
      linear('mm', 'مليمتر', 'Millimeter', 'mm', 0.001),
      linear('um', 'ميكرومتر', 'Micrometer', 'μm', 1e-6),
      linear('nm', 'نانومتر', 'Nanometer', 'nm', 1e-9),
      linear('in', 'بوصة', 'Inch', 'in', 0.0254),
      linear('ft', 'قدم', 'Foot', 'ft', 0.3048),
      linear('yd', 'ياردة', 'Yard', 'yd', 0.9144),
      linear('mi', 'ميل', 'Mile', 'mi', 1609.344),
      linear('nmi', 'ميل بحري', 'Nautical mile', 'nmi', 1852),
    ],
  },
  {
    id: 'mass',
    labelAr: 'الكتلة',
    labelEn: 'Mass',
    units: [
      linear('kg', 'كيلوجرام', 'Kilogram', 'kg', 1),
      linear('g', 'جرام', 'Gram', 'g', 0.001),
      linear('mg', 'مليجرام', 'Milligram', 'mg', 1e-6),
      linear('t', 'طن متري', 'Metric ton', 't', 1000),
      linear('lb', 'رطل (باوند)', 'Pound', 'lb', 0.45359237),
      linear('oz', 'أونصة', 'Ounce', 'oz', 0.028349523125),
      linear('amu', 'وحدة كتلة ذرية', 'Atomic mass unit', 'u', 1.6605390666e-27),
    ],
  },
  {
    id: 'temp',
    labelAr: 'الحرارة',
    labelEn: 'Temperature',
    units: [
      {
        id: 'C',
        labelAr: 'مئوية (سيلزيوس)',
        labelEn: 'Celsius',
        symbol: '°C',
        toBase: (v) => v,
        fromBase: (v) => v,
      },
      {
        id: 'F',
        labelAr: 'فهرنهايت',
        labelEn: 'Fahrenheit',
        symbol: '°F',
        toBase: (v) => ((v - 32) * 5) / 9,
        fromBase: (v) => (v * 9) / 5 + 32,
      },
      {
        id: 'K',
        labelAr: 'كلفن',
        labelEn: 'Kelvin',
        symbol: 'K',
        toBase: (v) => v - 273.15,
        fromBase: (v) => v + 273.15,
      },
      {
        id: 'R',
        labelAr: 'رانكن',
        labelEn: 'Rankine',
        symbol: '°R',
        toBase: (v) => ((v - 491.67) * 5) / 9,
        fromBase: (v) => ((v + 273.15) * 9) / 5,
      },
    ],
  },
  {
    id: 'time',
    labelAr: 'الزمن',
    labelEn: 'Time',
    units: [
      linear('s', 'ثانية', 'Second', 's', 1),
      linear('ms', 'مللي ثانية', 'Millisecond', 'ms', 0.001),
      linear('us', 'ميكروثانية', 'Microsecond', 'μs', 1e-6),
      linear('min', 'دقيقة', 'Minute', 'min', 60),
      linear('h', 'ساعة', 'Hour', 'h', 3600),
      linear('d', 'يوم', 'Day', 'd', 86400),
      linear('wk', 'أسبوع', 'Week', 'wk', 604800),
      linear('yr', 'سنة (365 يوم)', 'Year', 'yr', 31536000),
    ],
  },
  {
    id: 'area',
    labelAr: 'المساحة',
    labelEn: 'Area',
    units: [
      linear('m2', 'متر مربع', 'Square meter', 'm²', 1),
      linear('km2', 'كيلومتر مربع', 'Square km', 'km²', 1e6),
      linear('cm2', 'سنتيمتر مربع', 'Square cm', 'cm²', 1e-4),
      linear('ha', 'هكتار', 'Hectare', 'ha', 1e4),
      linear('acre', 'فدان إنجليزي', 'Acre', 'ac', 4046.8564224),
      linear('ft2', 'قدم مربع', 'Square foot', 'ft²', 0.09290304),
    ],
  },
  {
    id: 'volume',
    labelAr: 'الحجم',
    labelEn: 'Volume',
    units: [
      linear('L', 'لتر', 'Liter', 'L', 1),
      linear('mL', 'مليلتر', 'Milliliter', 'mL', 0.001),
      linear('m3', 'متر مكعب', 'Cubic meter', 'm³', 1000),
      linear('cm3', 'سنتيمتر مكعب', 'Cubic cm', 'cm³', 0.001),
      linear('gal', 'غالون أمريكي', 'US Gallon', 'gal', 3.785411784),
      linear('pt', 'باينت أمريكي', 'US Pint', 'pt', 0.473176473),
    ],
  },
  {
    id: 'speed',
    labelAr: 'السرعة',
    labelEn: 'Speed',
    units: [
      linear('mps', 'متر/ثانية', 'm/s', 'm/s', 1),
      linear('kmh', 'كيلومتر/ساعة', 'km/h', 'km/h', 1 / 3.6),
      linear('mph', 'ميل/ساعة', 'mph', 'mph', 0.44704),
      linear('kn', 'عقدة بحرية', 'Knot', 'kn', 0.514444444),
      linear('c', 'سرعة الضوء', 'Speed of light', 'c', 299792458),
    ],
  },
  {
    id: 'energy',
    labelAr: 'الطاقة',
    labelEn: 'Energy',
    units: [
      linear('J', 'جول', 'Joule', 'J', 1),
      linear('kJ', 'كيلوجول', 'Kilojoule', 'kJ', 1000),
      linear('cal', 'سعرة حرارية', 'Calorie', 'cal', 4.184),
      linear('kcal', 'كيلو سعرة', 'Kilocalorie', 'kcal', 4184),
      linear('Wh', 'واط ساعة', 'Watt-hour', 'Wh', 3600),
      linear('kWh', 'كيلوواط ساعة', 'kWh', 'kWh', 3.6e6),
      linear('eV', 'إلكترون فولت', 'Electron volt', 'eV', 1.602176634e-19),
    ],
  },
  {
    id: 'pressure',
    labelAr: 'الضغط',
    labelEn: 'Pressure',
    units: [
      linear('Pa', 'باسكال', 'Pascal', 'Pa', 1),
      linear('kPa', 'كيلوباسكال', 'Kilopascal', 'kPa', 1000),
      linear('bar', 'بار', 'Bar', 'bar', 1e5),
      linear('atm', 'ضغط جوي', 'Atmosphere', 'atm', 101325),
      linear('mmHg', 'مليمتر زئبق', 'mmHg / Torr', 'mmHg', 133.322387415),
      linear('psi', 'رطل/بوصة²', 'PSI', 'psi', 6894.757293168),
    ],
  },
  {
    id: 'power',
    labelAr: 'القدرة',
    labelEn: 'Power',
    units: [
      linear('W', 'واط', 'Watt', 'W', 1),
      linear('kW', 'كيلوواط', 'Kilowatt', 'kW', 1000),
      linear('MW', 'ميجاواط', 'Megawatt', 'MW', 1e6),
      linear('hp', 'حصان ميكانيكي', 'Horsepower', 'hp', 745.699872),
    ],
  },
  {
    id: 'force',
    labelAr: 'القوة',
    labelEn: 'Force',
    units: [
      linear('N', 'نيوتن', 'Newton', 'N', 1),
      linear('kN', 'كيلونيوتن', 'Kilonewton', 'kN', 1000),
      linear('dyn', 'داين', 'Dyne', 'dyn', 1e-5),
      linear('lbf', 'باوند قوة', 'Pound-force', 'lbf', 4.4482216152605),
      linear('kgf', 'كيلوجرام قوة', 'Kilogram-force', 'kgf', 9.80665),
    ],
  },
  {
    id: 'data',
    labelAr: 'البيانات الرقمية',
    labelEn: 'Data',
    units: [
      linear('B', 'بايت', 'Byte', 'B', 1),
      linear('KB', 'كيلوبايت (1000)', 'Kilobyte', 'KB', 1e3),
      linear('MB', 'ميجابايت (1000)', 'Megabyte', 'MB', 1e6),
      linear('GB', 'جيجابايت (1000)', 'Gigabyte', 'GB', 1e9),
      linear('TB', 'تيرابايت (1000)', 'Terabyte', 'TB', 1e12),
      linear('KiB', 'كيبيبايت (1024)', 'Kibibyte', 'KiB', 1024),
      linear('MiB', 'ميبيبايت (1024)', 'Mebibyte', 'MiB', 1048576),
      linear('GiB', 'جيبيبايت (1024)', 'Gibibyte', 'GiB', 1073741824),
      linear('bit', 'بت', 'Bit', 'b', 0.125),
    ],
  },
  {
    id: 'angle',
    labelAr: 'الزوايا',
    labelEn: 'Angle',
    units: [
      linear('deg', 'درجة', 'Degree', '°', 1),
      linear('rad', 'راديان', 'Radian', 'rad', 180 / Math.PI),
      linear('grad', 'غراد', 'Gradian', 'grad', 0.9),
      linear('rev', 'دورة كاملة', 'Revolution', 'rev', 360),
    ],
  },
];

export interface CurrencyRate {
  code: string;
  nameAr: string;
  nameEn: string;
  symbol: string;
  /** Units of currency per 1 USD (offline reference rates, user-editable) */
  perUsd: number;
}

export const DEFAULT_CURRENCY_RATES: CurrencyRate[] = [
  { code: 'USD', nameAr: 'دولار أمريكي', nameEn: 'US Dollar', symbol: '$', perUsd: 1 },
  { code: 'EUR', nameAr: 'يورو', nameEn: 'Euro', symbol: '€', perUsd: 0.92 },
  { code: 'GBP', nameAr: 'جنيه إسترليني', nameEn: 'British Pound', symbol: '£', perUsd: 0.79 },
  { code: 'SAR', nameAr: 'ريال سعودي', nameEn: 'Saudi Riyal', symbol: 'ر.س', perUsd: 3.75 },
  { code: 'AED', nameAr: 'درهم إماراتي', nameEn: 'UAE Dirham', symbol: 'د.إ', perUsd: 3.6725 },
  { code: 'QAR', nameAr: 'ريال قطري', nameEn: 'Qatari Riyal', symbol: 'ر.ق', perUsd: 3.64 },
  { code: 'KWD', nameAr: 'دينار كويتي', nameEn: 'Kuwaiti Dinar', symbol: 'د.ك', perUsd: 0.307 },
  { code: 'BHD', nameAr: 'دينار بحريني', nameEn: 'Bahraini Dinar', symbol: 'د.ب', perUsd: 0.376 },
  { code: 'OMR', nameAr: 'ريال عماني', nameEn: 'Omani Rial', symbol: 'ر.ع', perUsd: 0.3845 },
  { code: 'JOD', nameAr: 'دينار أردني', nameEn: 'Jordanian Dinar', symbol: 'د.أ', perUsd: 0.709 },
  { code: 'EGP', nameAr: 'جنيه مصري', nameEn: 'Egyptian Pound', symbol: 'ج.م', perUsd: 49.5 },
  { code: 'YER', nameAr: 'ريال يمني (مرجعي)', nameEn: 'Yemeni Rial', symbol: 'ر.ي', perUsd: 250 },
  { code: 'MAD', nameAr: 'درهم مغربي', nameEn: 'Moroccan Dirham', symbol: 'د.م', perUsd: 9.9 },
  { code: 'TRY', nameAr: 'ليرة تركية', nameEn: 'Turkish Lira', symbol: '₺', perUsd: 34.5 },
  { code: 'JPY', nameAr: 'ين ياباني', nameEn: 'Japanese Yen', symbol: '¥', perUsd: 152 },
  { code: 'CNY', nameAr: 'يوان صيني', nameEn: 'Chinese Yuan', symbol: '¥', perUsd: 7.22 },
  { code: 'INR', nameAr: 'روبية هندية', nameEn: 'Indian Rupee', symbol: '₹', perUsd: 84.5 },
  { code: 'CHF', nameAr: 'فرنك سويسري', nameEn: 'Swiss Franc', symbol: 'CHF', perUsd: 0.88 },
  { code: 'CAD', nameAr: 'دولار كندي', nameEn: 'Canadian Dollar', symbol: 'C$', perUsd: 1.39 },
  { code: 'AUD', nameAr: 'دولار أسترالي', nameEn: 'Australian Dollar', symbol: 'A$', perUsd: 1.53 },
];

export interface FormulaItem {
  category: string;
  title: string;
  formula: string;
  description?: string;
  variables?: string;
  unit?: string;
  conditions?: string;
  example?: string;
  note?: string;
  insert?: string;
}

export const MATH_FORMULAS: FormulaItem[] = [
  // الجبر
  {
    category: 'الجبر',
    title: 'القانون العام للمعادلة التربيعية',
    formula: 'x = (−b ± √(b² − 4ac)) / 2a',
    description: 'يُستخدم لإيجاد جذري أي معادلة من الدرجة الثانية على الصورة ax² + bx + c = 0. يحدد المميّز Δ = b² − 4ac عدد الجذور ونوعها.',
    variables: 'a معامل x² (a ≠ 0)، b معامل x، c الحد الثابت.',
    conditions: 'Δ > 0 جذران حقيقيان مختلفان · Δ = 0 جذر حقيقي مكرر · Δ < 0 جذران مركبان مترافقان.',
    example: 'لـ x² − 5x + 6 = 0: x = (5 ± √(25−24))/2 ⇒ x = 3 أو 2.',
    insert: '(-b+sqrt(b^2-4*a*c))/(2*a)',
  },
  {
    category: 'الجبر',
    title: 'الفرق بين مربعين',
    formula: 'a² − b² = (a − b)(a + b)',
    description: 'متطابقة أساسية للتحليل السريع وتبسيط الكسور الجبرية وإنطاق المقام.',
    variables: 'a, b أي عددين أو تعبيرين جبريين.',
    example: '98² − 2² = (96)(100) = 9600.',
  },
  {
    category: 'الجبر',
    title: 'مربع مجموع حدين والفرق بينهما',
    formula: '(a ± b)² = a² ± 2ab + b²',
    description: 'مفكوك المربع الكامل، مهم جداً في إكمال المربع وحل المعادلات التربيعية.',
    example: '(x + 3)² = x² + 6x + 9.',
  },
  {
    category: 'الجبر',
    title: 'مجموع وفرق مكعبين',
    formula: 'a³ ± b³ = (a ± b)(a² ∓ ab + b²)',
    description: 'قاعدة تحليل كثيرات الحدود من الدرجة الثالثة إلى عامل خطي وعامل تربيعي غير قابل للتحليل في ℝ.',
    example: 'x³ − 8 = (x − 2)(x² + 2x + 4).',
  },
  {
    category: 'الجبر',
    title: 'نظرية ذات الحدين',
    formula: '(a + b)ⁿ = Σ C(n, k) · aⁿ⁻ᵏ · bᵏ',
    description: 'توسيع قوة مجموع حدين لأي عدد صحيح غير سالب n باستخدام التوافيق (مثلث باسكال).',
    variables: 'C(n,k) = n! / (k!(n−k)!)، k من 0 إلى n.',
    example: '(x+1)³ = x³ + 3x² + 3x + 1.',
  },
  {
    category: 'الجبر',
    title: 'قوانين الأسس',
    formula: 'aᵐ·aⁿ = aᵐ⁺ⁿ · (aᵐ)ⁿ = aᵐⁿ · a⁻ⁿ = 1/aⁿ',
    description: 'القواعد الجوهرية للتعامل مع القوى والجذور النونية في جميع فروع الرياضيات والعلوم.',
    conditions: 'a > 0 عند التعامل مع أسس غير صحيحة حقيقية.',
  },
  {
    category: 'الجبر',
    title: 'تغيير أساس اللوغاريتم',
    formula: 'log_b(x) = ln(x) / ln(b) = log₁₀(x) / log₁₀(b)',
    description: 'يحوّل اللوغاريتم من أي أساس b إلى اللوغاريتم الطبيعي أو العشري لحسابه بسهولة.',
    variables: 'x > 0، b > 0، b ≠ 1.',
    example: 'log₂(32) = ln(32)/ln(2) = 5.',
    insert: 'logbase(b,x)',
  },
  {
    category: 'الجبر',
    title: 'خواص اللوغاريتمات',
    formula: 'log(xy) = log x + log y · log(x/y) = log x − log y · log(xⁿ) = n·log x',
    description: 'تحوّل عمليات الضرب والقسمة والرفع لقوى إلى جمع وطرح وضرب بسيط.',
    conditions: 'x > 0، y > 0.',
  },
  // المتتاليات والمتسلسلات
  {
    category: 'المتتاليات',
    title: 'الحد النوني ومجموع المتتابعة الحسابية',
    formula: 'aₙ = a₁ + (n−1)d · Sₙ = n(a₁ + aₙ) / 2',
    description: 'المتتابعة الحسابية يزيد فيها كل حد بمقدار ثابت d عن سابقه.',
    variables: 'a₁ الحد الأول، d الأساس، n عدد الحدود.',
    example: 'مجموع الأعداد 1 إلى 100 = 100(1+100)/2 = 5050.',
    insert: 'n*(a+b)/2',
  },
  {
    category: 'المتتاليات',
    title: 'مجموع المتتابعة الهندسية (المنتهية واللانهائية)',
    formula: 'Sₙ = a₁(1 − rⁿ)/(1 − r) · S∞ = a₁/(1 − r)',
    description: 'في المتتابعة الهندسية يُضرب كل حد في نسبة ثابتة r.',
    conditions: 'تتقارب المتسلسلة اللانهائية فقط إذا كان |r| < 1.',
    example: '1 + 1/2 + 1/4 + ... = 1/(1 − 0.5) = 2.',
  },
  {
    category: 'المتتاليات',
    title: 'متسلسلة تايلور وماكلورين',
    formula: 'eˣ = Σ xⁿ/n! · sin x = x − x³/3! + x⁵/5! − ... · cos x = 1 − x²/2! + x⁴/4! − ...',
    description: 'تمثيل الدوال الملساء كمجموع لانهائي لكثيرات الحدود حول الصفر لتقريب قيمها بدقة عالية.',
    conditions: 'الزاوية x في sin و cos بالراديان.',
  },
  // المثلثات
  {
    category: 'المثلثات',
    title: 'المتطابقة الفيثاغورية الأساسية',
    formula: 'sin²θ + cos²θ = 1 · 1 + tan²θ = sec²θ · 1 + cot²θ = csc²θ',
    description: 'تربط بين الدوال المثلثية وتنتج مباشرة من نظرية فيثاغورس على دائرة الوحدة.',
    example: 'إذا كان sinθ = 3/5 (ربع أول) فإن cosθ = 4/5.',
  },
  {
    category: 'المثلثات',
    title: 'جيب وجيب تمام مجموع وفرق زاويتين',
    formula: 'sin(A±B) = sinA·cosB ± cosA·sinB · cos(A±B) = cosA·cosB ∓ sinA·sinB',
    description: 'تسمح بحساب نسب الزوايا المركبة (مثل 75° = 45° + 30°) وتبسيط الإشارات الموجية.',
  },
  {
    category: 'المثلثات',
    title: 'متطابقات ضعف الزاوية',
    formula: 'sin(2θ) = 2sinθ·cosθ · cos(2θ) = cos²θ − sin²θ = 2cos²θ − 1',
    description: 'محورية في تبسيط التكاملات المثلثية وتحليل الحركة التوافقية والتيار المتردد.',
  },
  {
    category: 'المثلثات',
    title: 'قانون الجيب (Sine Law)',
    formula: 'a / sinA = b / sinB = c / sinC = 2R',
    description: 'يربط أطوال أضلاع أي مثلث بجيوب الزوايا المقابلة لها وبنصف قطر الدائرة المحيطة R.',
  },
  {
    category: 'المثلثات',
    title: 'قانون جيب التمام (Cosine Law)',
    formula: 'c² = a² + b² − 2ab·cosC',
    description: 'تعميم لنظرية فيثاغورس على جميع المثلثات لإيجاد ضلع أو زاوية مجهولة.',
    example: 'عندما C = 90° فإن cos90° = 0 فيعود إلى c² = a² + b².',
    insert: 'sqrt(a^2+b^2-2*a*b*cos(c))',
  },
  // الهندسة
  {
    category: 'الهندسة',
    title: 'مساحة ومحيط الدائرة',
    formula: 'A = πr² · C = 2πr',
    variables: 'r نصف القطر، π ≈ 3.14159265.',
    example: 'لدائرة نصف قطرها 5 cm: المساحة ≈ 78.54 cm² والمحيط ≈ 31.42 cm.',
    insert: 'pi*r^2',
  },
  {
    category: 'الهندسة',
    title: 'مساحة المثلث وصيغة هيرون',
    formula: 'A = ½b·h = ½ab·sinC = √(s(s−a)(s−b)(s−c))',
    description: 'صيغة هيرون تحسب مساحة أي مثلث بمعلومية أطوال أضلاعه الثلاثة فقط.',
    variables: 's = (a + b + c) / 2 نصف المحيط.',
    example: 'لمثلث أضلاعه 3, 4, 5: s = 6 ⇒ A = √(6·3·2·1) = 6.',
  },
  {
    category: 'الهندسة',
    title: 'حجم ومساحة سطح الكرة',
    formula: 'V = (4/3)πr³ · A = 4πr²',
    description: 'تمتاز الكرة بأقل مساحة سطحية تحيط بحجم معيّن بين جميع المجسمات.',
    insert: '(4/3)*pi*r^3',
  },
  {
    category: 'الهندسة',
    title: 'حجم الأسطوانة والمخروط والهرم',
    formula: 'V_cyl = πr²h · V_cone = (1/3)πr²h · V_pyr = (1/3)B·h',
    description: 'حجم المخروط أو الهرم يساوي تماماً ثلث حجم الأسطوانة أو المنشور المشترك معه في القاعدة والارتفاع.',
  },
  {
    category: 'الهندسة',
    title: 'المسافة ومنتصف القطعة وميل المستقيم',
    formula: 'd = √((x₂−x₁)² + (y₂−y₁)²) · m = (y₂−y₁)/(x₂−x₁)',
    description: 'أساسيات الهندسة التحليلية في المستوى الإحداثي.',
    conditions: 'مستقيمان متعامدان إذا كان m₁·m₂ = −1 ومتوازيان إذا m₁ = m₂.',
  },
  // التفاضل والتكامل
  {
    category: 'التفاضل والتكامل',
    title: 'قاعدة مشتقة القوى والسلسلة',
    formula: 'd/dx(xⁿ) = n·xⁿ⁻¹ · d/dx[f(g(x))] = f′(g(x))·g′(x)',
    description: 'قاعدتا القوى والسلسلة هما أساس حساب معدلات التغير الفورية والدوال المركبة.',
    example: 'مشتقة sin(3x²) هي 6x·cos(3x²).',
    insert: 'deriv(x^2,1)',
  },
  {
    category: 'التفاضل والتكامل',
    title: 'قاعدة الضرب والقسمة في التفاضل',
    formula: '(uv)′ = u′v + uv′ · (u/v)′ = (u′v − uv′)/v²',
    description: 'تُطبقان عند اشتقاق حاصل ضرب دالتين أو قسمتهما (مع v ≠ 0).',
  },
  {
    category: 'التفاضل والتكامل',
    title: 'مشتقات الدوال الأسية واللوغاريتمية والمثلثية',
    formula: '(eˣ)′=eˣ · (ln x)′=1/x · (sin x)′=cos x · (cos x)′=−sin x · (tan x)′=sec²x',
    conditions: 'الدوال المثلثية تُشتق بالراديان فقط.',
  },
  {
    category: 'التفاضل والتكامل',
    title: 'تكامل القوى والنظرية الأساسية للتكامل',
    formula: '∫ xⁿ dx = xⁿ⁺¹/(n+1) + C · ∫ₐᵇ f(x)dx = F(b) − F(a)',
    description: 'يربط التكامل المحدود المساحة تحت المنحنى بالدالة الأصلية F حيث F′ = f.',
    conditions: 'عند n = −1 يكون التكامل ln|x| + C.',
    insert: 'integ(x^2,0,1)',
  },
  {
    category: 'التفاضل والتكامل',
    title: 'التكامل بالتجزئة',
    formula: '∫ u dv = uv − ∫ v du',
    description: 'مناظرة لقاعدة الضرب في التفاضل؛ تُختار u عادةً بقاعدة LIATE (لوغاريتم، معكوس مثلثي، جبري، مثلثي، أسي).',
  },
  {
    category: 'التفاضل والتكامل',
    title: 'قاعدة لوبيتال للنهايات غير المعينة',
    formula: 'lim f(x)/g(x) = lim f′(x)/g′(x)',
    conditions: 'تُطبق فقط عند الحصول على صيغة غير معينة 0/0 أو ∞/∞.',
  },
  // الاحتمالات والإحصاء
  {
    category: 'الاحتمالات والإحصاء',
    title: 'التباديل والتوافيق',
    formula: 'nPr = n!/(n−r)! · nCr = n!/(r!(n−r)!)',
    description: 'التباديل للترتيب المهم (كلمات مرور/سباق)، والتوافيق عندما لا يهم الترتيب (لجان/سحب عشوائي).',
    example: '5C2 = 10 بينما 5P2 = 20.',
    insert: 'ncr(n,r)',
  },
  {
    category: 'الاحتمالات والإحصاء',
    title: 'المتوسط والتباين والانحراف المعياري (عينة)',
    formula: 'x̄ = Σxᵢ/n · s² = Σ(xᵢ−x̄)²/(n−1) · s = √s²',
    description: 'تقيس النزعة المركزية (المتوسط) ومقدار تشتت البيانات حوله (الانحراف المعياري).',
  },
  {
    category: 'الاحتمالات والإحصاء',
    title: 'مبرهنة بايز (Bayes’ Theorem)',
    formula: 'P(A|B) = P(B|A)·P(A) / P(B)',
    description: 'تحديث احتمال وقوع فرضية A بعد رصد دليل جديد B. أساس التشخيص الطبي والذكاء الاصطناعي.',
  },
  {
    category: 'الاحتمالات والإحصاء',
    title: 'التوزيع الطبيعي القياسي (Z-Score)',
    formula: 'Z = (x − μ) / σ',
    description: 'يحدد عدد الانحرافات المعيارية التي يبعدها الرصد x عن المتوسط μ. قاعدة 68-95-99.7% تنطبق ضمن 1σ, 2σ, 3σ.',
  },
  // المصفوفات والأعداد المركبة
  {
    category: 'المصفوفات',
    title: 'محدد ومعكوس مصفوفة 2×2',
    formula: 'det(A) = ad − bc · A⁻¹ = (1/det(A))·[d,−b; −c,a]',
    conditions: 'لا يوجد معكوس إلا إذا كان det(A) ≠ 0 (مصفوفة غير شاذة).',
  },
  {
    category: 'الأعداد المركبة',
    title: 'صيغة أويلر ومبرهنة دي موافر',
    formula: 'e^(iθ) = cosθ + i·sinθ · (r·e^(iθ))ⁿ = rⁿ·(cos nθ + i·sin nθ)',
    description: 'أجمل معادلة في الرياضيات تربط e و π و i و 1 و 0 معاً: e^(iπ) + 1 = 0.',
  },
];

export const PHYSICS_FORMULAS: FormulaItem[] = [
  // الميكانيكا والحركة
  {
    category: 'الميكانيكا',
    title: 'معادلات الحركة بتسارع ثابت (SUVAT)',
    formula: 'v = v₀ + at · x = v₀t + ½at² · v² = v₀² + 2ax',
    description: 'المعادلات الذهبية لوصف حركة جسم في خط مستقيم تحت تسارع منتظم مثل السقوط الحر.',
    variables: 'v₀ السرعة الابتدائية، v النهائية، a التسارع، t الزمن، x الإزاحة.',
    unit: 'm/s · m · m/s²',
    conditions: 'التسارع a ثابت ومقاومة الهواء مهملة.',
    example: 'جسم يسقط من السكون (g=9.8): بعد 2s سرعته 19.6 m/s ومسافته 19.6 m.',
  },
  {
    category: 'الميكانيكا',
    title: 'حركة المقذوفات (المدى وأقصى ارتفاع)',
    formula: 'H = v₀²sin²θ / (2g) · R = v₀²sin(2θ) / g',
    description: 'أقصى مدى أفقي R يتحقق عند زاوية إطلاق 45° في غياب مقاومة الهواء.',
    variables: 'v₀ سرعة الإطلاق، θ زاوية الإطلاق مع الأفقي، g = 9.81 m/s².',
    unit: 'm',
  },
  {
    category: 'الميكانيكا',
    title: 'قانون نيوتن الثاني للتحريك',
    formula: 'F_net = m·a = dp/dt',
    description: 'تسارع الجسم يتناسب طردياً مع القوة المحصلة وعكسياً مع كتلته، ويأخذ اتجاه القوة.',
    variables: 'F القوة (N)، m الكتلة (kg)، a التسارع (m/s²)، p الزخم.',
    unit: 'N (نيوتن = kg·m/s²)',
    example: 'قوة 20 N على كتلة 4 kg تُكسبها تسارعاً قدره 5 m/s².',
  },
  {
    category: 'الميكانيكا',
    title: 'قوة الاحتكاك (السكوني والحركي)',
    formula: 'f_s ≤ μ_s·N · f_k = μ_k·N',
    description: 'قوة تعارض الحركة النسبية بين سطحين متلامسين. معامل الاحتكاك السكوني μ_s أكبر دائماً من الحركي μ_k.',
    variables: 'N القوة العمودية (N)، μ معامل الاحتكاك (بلا وحدة).',
    unit: 'N',
  },
  {
    category: 'الميكانيكا',
    title: 'قانون الجذب العام لنيوتن وسرعة الإفلات',
    formula: 'F = G·m₁m₂ / r² · v_esc = √(2GM / R)',
    description: 'كل جسمين في الكون يجذبان بعضهما بقوة تتناسب طردياً مع جداء كتلتيهما وعكسياً مع مربع المسافة بينهما.',
    variables: 'G = 6.674×10⁻¹¹ N·m²/kg²، سرعة الإفلات من الأرض ≈ 11.2 km/s.',
    unit: 'N · m/s',
  },
  {
    category: 'الميكانيكا',
    title: 'الحركة الدائرية المنتظمة والقوة المركزية',
    formula: 'a_c = v²/r = ω²r · F_c = mv²/r',
    description: 'التسارع المركزي يتجه دائماً نحو مركز المسار الدائري ويغيّر اتجاه السرعة لا مقدارها.',
    unit: 'm/s² · N',
  },
  // الطاقة والزخم
  {
    category: 'الطاقة والزخم',
    title: 'الشغل الميكانيكي والقدرة',
    formula: 'W = F·d·cosθ · P = W/t = F·v',
    description: 'الشغل هو الطاقة المنقولة بقوة خلال إزاحة. يكون الشغل صفراً إذا كانت القوة عمودية على الإزاحة (θ=90°).',
    unit: 'J (جول) · W (واط = J/s)',
    example: 'رفع 10 kg لمسافة 2 m يتطلب شغلاً ≈ 196 J.',
  },
  {
    category: 'الطاقة والزخم',
    title: 'الطاقة الحركية وطاقة الوضع الجاذبية',
    formula: 'KE = ½mv² · PE = m·g·h · E_mech = KE + PE',
    description: 'في غياب القوى غير المحافظة (كالاحتكاك) تبقى الطاقة الميكانيكية الكلية محفوظة.',
    unit: 'J (جول)',
  },
  {
    category: 'الطاقة والزخم',
    title: 'قانون هوك وطاقة النابض المرن',
    formula: 'F = −k·x · U_s = ½k·x²',
    description: 'قوة الإرجاع في النابض تتناسب طردياً مع مقدار الاستطالة أو الانضغاط x ومعاكسة له في الاتجاه.',
    variables: 'k ثابت صلابة النابض (N/m).',
    unit: 'N · J',
  },
  {
    category: 'الطاقة والزخم',
    title: 'الزخم الخطي والدفع وحفظ الزخم',
    formula: 'p = m·v · J = F·Δt = Δp · Σp_before = Σp_after',
    description: 'في التصادمات المعزولة يبقى الزخم الكلي محفوظاً؛ وتكون الطاقة الحركية محفوظة أيضاً في التصادم المرن فقط.',
    unit: 'kg·m/s (N·s)',
  },
  // الدورانية والاهتزازات
  {
    category: 'الاهتزازات والدوران',
    title: 'العزم وعزم القصور الذاتي',
    formula: 'τ = r·F·sinθ = I·α · KE_rot = ½I·ω²',
    description: 'المناظر الدوراني لقانون نيوتن الثاني؛ يعبّر I عن مقاومة الجسم للتغير في حالته الدورانية.',
    unit: 'N·m · kg·m² · J',
  },
  {
    category: 'الاهتزازات والدوران',
    title: 'الزمن الدوري للبندول البسيط والنابض',
    formula: 'T_pend = 2π√(L/g) · T_spring = 2π√(m/k)',
    description: 'الزمن الدوري للبندول الصغير الزاوية لا يعتمد على كتلته بل على طوله L فقط!',
    unit: 's (ثانية)',
    conditions: 'زاوية تأرجح صغيرة (θ < 15°).',
  },
  // الموائع
  {
    category: 'الموائع',
    title: 'الكثافة والضغط والضغط الهيدروستاتيكي',
    formula: 'ρ = m/V · P = F/A · P = P₀ + ρ·g·h',
    description: 'يزداد ضغط المائع الساكن خطياً مع العمق h ولا يعتمد على شكل الوعاء.',
    unit: 'kg/m³ · Pa (باسكال = N/m²)',
    example: 'كل عمق 10 m في الماء يضيف نحو 1 atm (101.3 kPa) من الضغط.',
  },
  {
    category: 'الموائع',
    title: 'قاعدة أرخميدس (قوة الطفو)',
    formula: 'F_b = ρ_fluid · V_displaced · g',
    description: 'قوة الطفو إلى الأعلى تساوي تماماً وزن المائع المزاح بواسطة الجسم المغمور.',
    unit: 'N',
  },
  {
    category: 'الموائع',
    title: 'معادلة الاستمرارية ومعادلة برنولي',
    formula: 'A₁v₁ = A₂v₂ · P + ½ρv² + ρgh = const',
    description: 'تفسر كيف يرفع جناح الطائرة الهواء: كلما زادت سرعة المائع في منطقة انخفض ضغطه.',
    conditions: 'مائع مثالي (غير لزج وغير قابل للانضغاط وجريان صفائحي).',
  },
  // الديناميكا الحرارية
  {
    category: 'الديناميكا الحرارية',
    title: 'كمية الحرارة والحرارة الكامنة',
    formula: 'Q = m·c·ΔT · Q_latent = m·L',
    description: 'الأولى لتغيّر درجة الحرارة، والثانية لتغيّر الطور (انصهار/غليان) عند درجة حرارة ثابتة.',
    variables: 'c الحرارة النوعية (للماء 4186 J/kg·K)، L الحرارة الكامنة.',
    unit: 'J (جول)',
  },
  {
    category: 'الديناميكا الحرارية',
    title: 'قانون الغاز المثالي',
    formula: 'P·V = n·R·T',
    description: 'يربط ضغط الغاز وحجمه وعدد مولاته ودرجة حرارته المطلقة.',
    variables: 'R = 8.314 J/(mol·K) أو 0.08206 L·atm/(mol·K)، T بالكلفن دائماً!',
    conditions: 'ضغط منخفض ودرجة حرارة عالية نسبياً.',
  },
  {
    category: 'الديناميكا الحرارية',
    title: 'القانون الأول والثاني وكفاءة كارنو',
    formula: 'ΔU = Q − W · ΔS ≥ 0 · η_max = 1 − T_c/T_h',
    description: 'الطاقة محفوظة، والإنتروبيا في نظام معزول لا تتناقص أبداً، ولا يمكن لأي آلة حرارية تجاوز كفاءة كارنو.',
    conditions: 'T_c و T_h بوحدة كلفن (K).',
  },
  {
    category: 'الديناميكا الحرارية',
    title: 'إشعاع الجسم الأسود (ستيفان-بولتزمان وفين)',
    formula: 'P = e·σ·A·T⁴ · λ_max·T = 2.898×10⁻³ m·K',
    description: 'تحدد الطاقة الإشعاعية المنبعثة من النجوم والأجسام الساخنة ولونها الأبرز.',
    variables: 'σ = 5.67×10⁻⁸ W/(m²·K⁴).',
  },
  // الكهرومغناطيسية
  {
    category: 'الكهرومغناطيسية',
    title: 'قانون كولوم والمجال الكهربائي',
    formula: 'F = k·|q₁q₂|/r² · E = F/q = k·Q/r²',
    variables: 'k = 8.988×10⁹ N·m²/C² = 1/(4πε₀).',
    unit: 'N · N/C (أو V/m)',
  },
  {
    category: 'الكهرومغناطيسية',
    title: 'قانون أوم والمقاومة المكافئة',
    formula: 'V = I·R · R_series = ΣRᵢ · 1/R_par = Σ(1/Rᵢ)',
    description: 'التيار المار في موصل أومي يتناسب طردياً مع فرق الجهد وعكسياً مع المقاومة.',
    unit: 'V (فولت) · A (أمبير) · Ω (أوم)',
  },
  {
    category: 'الكهرومغناطيسية',
    title: 'القدرة الكهربائية وقانون جول للتسخين',
    formula: 'P = V·I = I²R = V²/R · E = P·t',
    unit: 'W (واط) · kWh للاستخدام المنزلي',
  },
  {
    category: 'الكهرومغناطيسية',
    title: 'المكثف والسعة الكهربائية وطاقته',
    formula: 'C = Q/V = ε₀A/d · U = ½C·V² = Q²/(2C)',
    unit: 'F (فاراد) · J',
  },
  {
    category: 'الكهرومغناطيسية',
    title: 'قوة لورنتز المغناطيسية',
    formula: 'F = q(v × B) = qvB·sinθ · F_wire = ILB·sinθ',
    description: 'القوة المغناطيسية عمودية دائماً على السرعة والمجال، لذا تغير اتجاه الشحنة ولا تبذل عليها شغلاً.',
    unit: 'N · T (تسلا)',
  },
  {
    category: 'الكهرومغناطيسية',
    title: 'قانون فاراداي للحث الكهرومغناطيسي',
    formula: 'ε = −N·(dΦ_B / dt)',
    description: 'تغير التدفق المغناطيسي يولّد قوة دافعة كهربائية تعاكس سبب التغير (قاعدة لنز). مبدأ المولدات والمحولات.',
    unit: 'V (فولت)',
  },
  // الأمواج والبصريات
  {
    category: 'الأمواج والبصريات',
    title: 'سرعة الموجة وتأثير دوبلر',
    formula: 'v = f·λ · f′ = f·(v ± v_o) / (v ∓ v_s)',
    description: 'سرعة الموجة تعتمد على الوسط فقط؛ وعند اقتراب المصدر يزداد التردد المسموع (تزاح الطيف نحو الأزرق).',
    unit: 'm/s · Hz',
  },
  {
    category: 'الأمواج والبصريات',
    title: 'قانون سنل للانكسار والزاوية الحرجة',
    formula: 'n₁·sinθ₁ = n₂·sinθ₂ · sinθ_c = n₂/n₁',
    description: 'يفسّر انحناء الضوء عند انتقاله بين وسطين، ومبدأ الانعكاس الكلي الداخلي في الألياف البصرية.',
    conditions: 'للانعكاس الكلي الداخلي يجب أن يكون n₁ > n₂.',
  },
  {
    category: 'الأمواج والبصريات',
    title: 'معادلة العدسة الرقيقة والتكبير',
    formula: '1/f = 1/dₒ + 1/dᵢ · M = −dᵢ/dₒ = hᵢ/hₒ',
    description: 'f موجب للعدسة المحدبة (المجمّعة) وسالب للمقعرة (المفرّقة).',
    unit: 'm (أو cm بنفس الوحدة للجميع)',
  },
  // الفيزياء الحديثة والنووية
  {
    category: 'الفيزياء الحديثة',
    title: 'طاقة الفوتون والتأثير الكهروضوئي',
    formula: 'E = h·f = h·c/λ · KE_max = h·f − φ',
    description: 'الضوء مكمّم في فوتونات؛ لا يتحرر الإلكترون مهما زادت شدة الضوء إلا إذا تجاوز تردده تردد العتبة.',
    variables: 'h = 6.626×10⁻³⁴ J·s، c = 2.998×10⁸ m/s، φ دالة الشغل.',
    unit: 'J أو eV (1 eV = 1.602×10⁻¹⁹ J)',
  },
  {
    category: 'الفيزياء الحديثة',
    title: 'تكافؤ الكتلة والطاقة (أينشتاين)',
    formula: 'E = m·c² · E² = (pc)² + (m₀c²)²',
    description: 'الكتلة شكل مركّز من الطاقة؛ أساس فهم التفاعلات النووية وطاقة النجوم.',
    example: 'تحويل 1 g فقط من الكتلة يطلق 9×10¹³ J (≈ 25 مليون kWh)!',
  },
  {
    category: 'الفيزياء الحديثة',
    title: 'طول موجة دي برولي ومبدأ عدم اليقين لهايزنبرغ',
    formula: 'λ = h/(m·v) · Δx·Δp ≥ ħ/2',
    description: 'يُثبت الطبيعة المزدوجة (الموجية-الجسيمية) للمادة والحد الأساسي لدقة قياس الموضع والزخم معاً.',
  },
  {
    category: 'الفيزياء الحديثة',
    title: 'قانون الاضمحلال الإشعاعي وعمر النصف',
    formula: 'N(t) = N₀·e^(−λt) · t½ = ln(2)/λ',
    description: 'يُستخدم في التأريخ الكربوني (C-14 عمر نصفه 5730 سنة) وفي الطب النووي.',
    example: 'بعد مرور 3 أنصاف أعمار يبقى 1/8 = 12.5% من العينة الأصلية.',
  },
  {
    category: 'الفيزياء الحديثة',
    title: 'تمدد الزمن وانكماش الطول النسبي',
    formula: 'γ = 1/√(1 − v²/c²) · Δt = γ·Δt₀ · L = L₀/γ',
    description: 'الزمن يتباطأ والأطوال تنكمش في اتجاه الحركة عند الاقتراب من سرعة الضوء c (مأخوذ بها في نظام GPS).',
  },
];

export interface ChemEquation {
  category: string;
  name: string;
  equation: string;
  type?: string;
  conditions?: string;
  note: string;
  explanation?: string;
  realWorldUse?: string;
  safetyNote?: string;
}

export const CHEMISTRY_EQUATIONS: ChemEquation[] = [
  {
    category: 'الاحتراق والطاقة',
    name: 'احتراق الميثان (الغاز الطبيعي)',
    equation: 'CH₄ + 2O₂ → CO₂ + 2H₂O',
    type: 'احتراق كامل · طارد للحرارة',
    conditions: 'ΔH = −890.4 kJ/mol',
    note: 'أكسدة كاملة للهيدروكربون بوفرة الأكسجين',
    explanation: 'عند نقص الأكسجين يحدث احتراق غير كامل ينتج أول أكسيد الكربون CO السام والسخام.',
    realWorldUse: 'التدفئة المنزلية وتوليد الكهرباء في محطات الغاز.',
    safetyNote: 'يجب ضمان التهوية الجيدة لمنع تراكم CO السام.',
  },
  {
    category: 'الاحتراق والطاقة',
    name: 'تكوين الماء من عنصريه',
    equation: '2H₂(g) + O₂(g) → 2H₂O(l)',
    type: 'اتحاد مباشر · طارد بشدة',
    conditions: 'ΔH = −571.6 kJ',
    note: 'ينطلق مقدار هائل من الطاقة النظيفة',
    realWorldUse: 'وقود الصواريخ السائل وخلايا الوقود للسيارات الهيدروجينية (دون انبعاث CO₂).',
  },
  {
    category: 'الاحتراق والطاقة',
    name: 'احتراق الإيثانول',
    equation: 'C₂H₅OH + 3O₂ → 2CO₂ + 3H₂O',
    type: 'احتراق عضوي',
    conditions: 'ΔH = −1367 kJ/mol',
    note: 'وقود حيوي أنظف من البنزين',
    realWorldUse: 'وقود السيارات الحيوي ومواقد المختبر الكحولية.',
  },
  {
    category: 'الأحماض والقواعد',
    name: 'تعادل حمض قوي وقاعدة قوية',
    equation: 'HCl + NaOH → NaCl + H₂O',
    type: 'إحلال مزدوج (تعادل)',
    conditions: 'ΔH ≈ −57.3 kJ/mol',
    note: 'حمض + قاعدة → ملح + ماء (pH النهائي = 7)',
    explanation: 'المعادلة الأيونية الصافية لأي تعادل قوي هي: H⁺(aq) + OH⁻(aq) → H₂O(l).',
    realWorldUse: 'المعايرة التحليلية ومعالجة الانسكابات الحمضية.',
  },
  {
    category: 'الأحماض والقواعد',
    name: 'حمض الكبريتيك مع هيدروكسيد الصوديوم',
    equation: 'H₂SO₄ + 2NaOH → Na₂SO₄ + 2H₂O',
    type: 'تعادل ثنائي البروتون',
    note: 'نسبة مولية 1:2 لأن الحمض يمنح بروتونين H⁺',
    safetyNote: 'يُضاف الحمض للماء تدريجياً (وليس العكس) لتجنب الغليان المفاجئ.',
  },
  {
    category: 'الأحماض والقواعد',
    name: 'تفاعل الخل مع بيكربونات الصوديوم',
    equation: 'CH₃COOH + NaHCO₃ → CH₃COONa + H₂O + CO₂↑',
    type: 'حمض + كربونات (فوران)',
    note: 'ينطلق غاز CO₂ ماصاً للحرارة قليلاً',
    realWorldUse: 'الخبز (رفع العجين)، التنظيف المنزلي، وتجربة البركان التعليمية.',
  },
  {
    category: 'الأحماض والقواعد',
    name: 'قوانين الرقم الهيدروجيني ومعادلة هندرسون',
    equation: 'pH = −log[H⁺] · pH + pOH = 14 · pH = pKₐ + log([A⁻]/[HA])',
    type: 'اتزان أيوني ومحاليل منظمة',
    conditions: 'عند 25°C',
    note: 'دم الإنسان يُنظّم بدقة بين pH 7.35 و 7.45',
    explanation: 'كل تغير بمقدار 1 في pH يمثل تغيراً بمقدار 10 أضعاف في تركيز أيون الهيدروجين!',
  },
  {
    category: 'الأكسدة والاختزال',
    name: 'تفاعل الثرميت',
    equation: '2Al + Fe₂O₃ → 2Fe + Al₂O₃',
    type: 'إحلال مفرد / أكسدة واختزال',
    conditions: 'حرارة اشتعال مرتفعة · يصل إلى 2500°C',
    note: 'الألمنيوم عامل مختزل شديد القوة',
    realWorldUse: 'لحام قضبان السكك الحديدية في المواقع النائية.',
    safetyNote: 'شديد الخطورة ولا يُطفأ بالماء.',
  },
  {
    category: 'الأكسدة والاختزال',
    name: 'تآكل وصدأ الحديد',
    equation: '4Fe + 3O₂ + xH₂O → 2Fe₂O₃·xH₂O',
    type: 'أكسدة بطيئة (تآكل كهروكيميائي)',
    note: 'يُسرّعه وجود الرطوبة والأملاح',
    realWorldUse: 'يُمنع بالطلاء أو الجلفنة بالخارصين (حماية مهبطية).',
  },
  {
    category: 'الكيمياء الكهربائية',
    name: 'التحليل الكهربائي للماء',
    equation: '2H₂O(l) → 2H₂(g) + O₂(g)',
    type: 'تحلل كهربائي · ماص للطاقة',
    conditions: 'جهد نظري ≥ 1.23 V',
    note: 'حجم H₂ الناتج عند المهبط ضعف حجم O₂ عند المصعد',
    realWorldUse: 'إنتاج الهيدروجين الأخضر باستخدام الطاقة الشمسية والرياح.',
  },
  {
    category: 'الكيمياء الكهربائية',
    name: 'معادلة نيرنست وجهد الخلية',
    equation: 'E = E° − (RT / nF)·ln(Q) · ΔG° = −nFE°',
    type: 'كيمياء كهربائية / ديناميكا',
    note: 'F ثابت فاراداي = 96,485 C/mol',
    explanation: 'تحدد جهد البطارية تحت أي تراكيز غير قياسية.',
  },
  {
    category: 'الكيمياء الحيوية',
    name: 'البناء الضوئي',
    equation: '6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂',
    type: 'بنائي · ماص للطاقة الضوئية',
    conditions: 'بوجود الضوء والكلوروفيل',
    note: 'أساس السلاسل الغذائية والأكسجين على الأرض',
    explanation: 'تحوّل النباتات والطحالب الطاقة الضوئية إلى طاقة كيميائية مخزنة في الجلوكوز.',
  },
  {
    category: 'الكيمياء الحيوية',
    name: 'التنفس الخلوي الهوائي',
    equation: 'C₆H₁₂O₆ + 6O₂ → 6CO₂ + 6H₂O + (~30–32 ATP)',
    type: 'هدمي · طارد للطاقة',
    conditions: 'في الميتوكوندريا بمساعدة الإنزيمات',
    note: 'المعادلة العكسية للبناء الضوئي',
  },
  {
    category: 'الكيمياء الحيوية',
    name: 'التخمر الكحولي (اللاهوائي)',
    equation: 'C₆H₁₂O₆ → 2C₂H₅OH + 2CO₂ + طاقة',
    type: 'تفاعل إنزيمي لا هوائي',
    note: 'تنفذه الخميرة بغياب الأكسجين',
    realWorldUse: 'صناعة الخبز (CO₂ ينفخ العجين) وإنتاج الإيثانول الحيوي.',
  },
  {
    category: 'الصناعة والبيئة',
    name: 'عملية هابر-بوش لإنتاج الأمونيا',
    equation: 'N₂(g) + 3H₂(g) ⇌ 2NH₃(g)',
    type: 'تفاعل انعكاسي · ΔH = −92.4 kJ',
    conditions: '450°C · 200 atm · عامل حفاز Fe',
    note: 'من أهم التفاعلات في تاريخ البشرية',
    realWorldUse: 'إنتاج الأسمدة النيتروجينية التي تساهم في إطعام نصف سكان العالم.',
  },
  {
    category: 'الصناعة والبيئة',
    name: 'التفكك الحراري للحجر الجيري',
    equation: 'CaCO₃(s) → CaO(s) + CO₂(g)',
    type: 'تفكك حراري · ماص للحرارة',
    conditions: 'حوالي 900°C',
    note: 'إنتاج الجير الحي CaO المستخدم في الإسمنت والزجاج',
  },
  {
    category: 'الصناعة والبيئة',
    name: 'عملية استخلاص الحديد في الفرن العالي',
    equation: 'Fe₂O₃ + 3CO → 2Fe + 3CO₂',
    type: 'اختزال صناعي',
    conditions: 'حوالي 1200–1500°C',
    note: 'تحويل خام الهيماتيت إلى حديد منصهر',
  },
  {
    category: 'المحاليل والاتزان',
    name: 'حسابات المولات والمولارية والتخفيف',
    equation: 'n = m/M · M = n/V(L) · C₁V₁ = C₂V₂',
    type: 'حسابات قياسية (ستوكيومتري)',
    note: 'أساس تحضير المحاليل المخبرية بدقة',
  },
  {
    category: 'المحاليل والاتزان',
    name: 'ثابت الاتزان الكيميائي (مبدأ لوشاتلييه)',
    equation: 'K_c = ([C]ᶜ[D]ᵈ) / ([A]ᵃ[B]ᵇ)',
    type: 'اتزان ديناميكي',
    note: 'لا تدخل المواد الصلبة أو السوائل النقية في التعبير',
    explanation: 'عند التأثير على نظام متزن بضغط أو حرارة أو تركيز ينزاح الاتزان للتقليل من هذا التأثير.',
  },
  {
    category: 'الديناميكا والحركية',
    name: 'طاقة جيبس الحرة (تلقائية التفاعل)',
    equation: 'ΔG = ΔH − T·ΔS',
    type: 'ديناميكا كيميائية',
    note: 'ΔG < 0 تلقائي · ΔG = 0 اتزان · ΔG > 0 غير تلقائي',
    explanation: 'تحدد ما إذا كان التفاعل سيحدث من تلقاء نفسه عند درجة الحرارة المطلقة T بالكلفن.',
  },
  {
    category: 'الديناميكا والحركية',
    name: 'معادلة أرهينيوس لسرعة التفاعل',
    equation: 'k = A · e^(−Eₐ / RT)',
    type: 'حركية كيميائية',
    note: 'زيادة الحرارة أو خفض طاقة التنشيط Eₐ بعامل حفاز يُسرّع التفاعل أسّياً',
  },
];

export interface ChemicalSubstance {
  formula: string;
  nameAr: string;
  nameEn: string;
  molarMass: number;
  density: string;
  meltingC: string;
  boilingC: string;
  state: string;
  category?: string;
  pHOrSolubility?: string;
  hazardLevel?: 'آمن' | 'متوسط' | 'خطير';
  usesAr?: string;
  descriptionAr?: string;
}

export const CHEMICAL_SUBSTANCES: ChemicalSubstance[] = [
  { formula: 'H₂O', nameAr: 'الماء', nameEn: 'Water', molarMass: 18.015, density: '1.00 g/cm³', meltingC: '0', boilingC: '100', state: 'سائل', category: 'مذيب قطبي', pHOrSolubility: 'pH = 7 (متعادل)', hazardLevel: 'آمن', usesAr: 'أساس الحياة والمذيب العام في الكيمياء والصناعة.', descriptionAr: 'روابطه الهيدروجينية تمنحه حرارة نوعية عالية وكثافة صلبة أقل من السائلة (يطفو الجليد!).' },
  { formula: 'CO₂', nameAr: 'ثاني أكسيد الكربون', nameEn: 'Carbon dioxide', molarMass: 44.01, density: '1.98 g/L', meltingC: '−78.5', boilingC: '−56.6', state: 'غاز', category: 'غاز وأكسيد', pHOrSolubility: 'حمضي ضعيف في الماء', hazardLevel: 'آمن', usesAr: 'البناء الضوئي، طفايات الحريق، المشروبات الغازية، والثلج الجاف.', descriptionAr: 'غاز دفيئة مهم لتوازن حرارة الأرض لكن زيادته المفرطة تسبب الاحتباس الحراري.' },
  { formula: 'O₂', nameAr: 'الأكسجين', nameEn: 'Oxygen', molarMass: 31.998, density: '1.429 g/L', meltingC: '−218.8', boilingC: '−183', state: 'غاز', category: 'عنصر غازي', pHOrSolubility: 'شحيح الذوبان بالماء', hazardLevel: 'آمن', usesAr: 'التنفس، الاحتراق، الطب، صناعة الصلب.', descriptionAr: 'يمثل 21% من الهواء الجاف وجزيئه ثنائي الذرة بارامغناطيسي.' },
  { formula: 'N₂', nameAr: 'النيتروجين', nameEn: 'Nitrogen', molarMass: 28.014, density: '1.251 g/L', meltingC: '−210', boilingC: '−195.8', state: 'غاز', category: 'عنصر غازي', pHOrSolubility: 'قليل الذوبان', hazardLevel: 'آمن', usesAr: 'الأجواء الخاملة، التبريد السائل، وصناعة الأسمدة.', descriptionAr: 'يشكل 78% من الغلاف الجوي برابطة ثلاثية شديدة القوة.' },
  { formula: 'H₂', nameAr: 'الهيدروجين', nameEn: 'Hydrogen', molarMass: 2.016, density: '0.0899 g/L', meltingC: '−259.1', boilingC: '−252.9', state: 'غاز', category: 'عنصر غازي', pHOrSolubility: 'ضعيف الذوبان', hazardLevel: 'خطير', usesAr: 'وقود الصواريخ وخلايا الوقود وصناعة الأمونيا.', descriptionAr: 'أخف غاز على الإطلاق وشديد القابلية للاشتعال مع الهواء.' },
  { formula: 'NaCl', nameAr: 'كلوريد الصوديوم', nameEn: 'Sodium chloride', molarMass: 58.44, density: '2.16 g/cm³', meltingC: '801', boilingC: '1413', state: 'صلب', category: 'ملح أيوني', pHOrSolubility: 'pH = 7 · 360 g/L', hazardLevel: 'آمن', usesAr: 'الطعام وحفظه، الصناعة الكيميائية، والمحلول الملحي الطبي.', descriptionAr: 'بلورات مكعبة نموذجية لمركب أيوني شديد الثبات.' },
  { formula: 'HCl', nameAr: 'حمض الهيدروكلوريك', nameEn: 'Hydrochloric acid', molarMass: 36.46, density: '1.18 g/cm³', meltingC: '−114.2', boilingC: '−85.1', state: 'غاز/محلول', category: 'حمض قوي', pHOrSolubility: 'pH ≈ 0 (1M)', hazardLevel: 'خطير', usesAr: 'تنظيف المعادن، التحليل المخبري، ويُفرز في المعدة للهضم.', descriptionAr: 'حمض أحادي البروتون يتأين كلياً في الماء ومسبب للتآكل.' },
  { formula: 'H₂SO₄', nameAr: 'حمض الكبريتيك', nameEn: 'Sulfuric acid', molarMass: 98.079, density: '1.83 g/cm³', meltingC: '10.3', boilingC: '337', state: 'سائل', category: 'حمض قوي', pHOrSolubility: 'شديد الذوبان (طارد)', hazardLevel: 'خطير', usesAr: 'بطاريات الرصاص، الأسمدة، تكرير البترول.', descriptionAr: 'أكثر المركبات الصناعية إنتاجاً عالمياً ومادة مجففة قوية.' },
  { formula: 'HNO₃', nameAr: 'حمض النيتريك', nameEn: 'Nitric acid', molarMass: 63.012, density: '1.51 g/cm³', meltingC: '−42', boilingC: '83', state: 'سائل', category: 'حمض ومؤكسد', pHOrSolubility: 'يذوب كلياً', hazardLevel: 'خطير', usesAr: 'الأسمدة النتراتية، النقش على المعادن، وصناعة الأصباغ.', descriptionAr: 'حمض قوي وعامل مؤكسد يذيب حتى النحاس والفضة.' },
  { formula: 'NaOH', nameAr: 'هيدروكسيد الصوديوم', nameEn: 'Sodium hydroxide', molarMass: 39.997, density: '2.13 g/cm³', meltingC: '318', boilingC: '1388', state: 'صلب', category: 'قاعدة قوية', pHOrSolubility: 'pH ≈ 14 (1M)', hazardLevel: 'خطير', usesAr: 'صناعة الصابون، الورق، المنظفات القلوية ومعالجة المياه.', descriptionAr: 'المعروف بالصودا الكاوية، يمتص الرطوبة وCO₂ من الهواء.' },
  { formula: 'NH₃', nameAr: 'الأمونيا', nameEn: 'Ammonia', molarMass: 17.031, density: '0.73 g/L', meltingC: '−77.7', boilingC: '−33.3', state: 'غاز', category: 'قاعدة ضعيفة', pHOrSolubility: 'شديدة الذوبان · pH ≈ 11.6', hazardLevel: 'متوسط', usesAr: 'الأسمدة الزراعية، مواد التنظيف، والتبريد الصناعي.', descriptionAr: 'غاز ذو رائحة نفاذة وجزيئه هرمي ثلاثي القاعدة.' },
  { formula: 'CH₄', nameAr: 'الميثان', nameEn: 'Methane', molarMass: 16.043, density: '0.657 g/L', meltingC: '−182.5', boilingC: '−161.5', state: 'غاز', category: 'عضوي (ألكان)', pHOrSolubility: 'غير قطبي/لا يذوب', hazardLevel: 'متوسط', usesAr: 'المكوّن الرئيسي للغاز الطبيعي والتدفئة وتوليد الطاقة.', descriptionAr: 'أبسط هيدروكربون رباعي الأوجه (زاوية الرابطة 109.5°).' },
  { formula: 'C₂H₅OH', nameAr: 'الإيثانول', nameEn: 'Ethanol', molarMass: 46.069, density: '0.789 g/cm³', meltingC: '−114.1', boilingC: '78.4', state: 'سائل', category: 'مذيب عضوي', pHOrSolubility: 'يمتزج كلياً بالماء', hazardLevel: 'متوسط', usesAr: 'المعقّمات الطبية، المذيبات، والوقود الحيوي.', descriptionAr: 'كحول أولي قابل للاشتعال وذو رائحة مميزة.' },
  { formula: 'CH₃COOH', nameAr: 'حمض الأسيتيك (الخل)', nameEn: 'Acetic acid', molarMass: 60.052, density: '1.049 g/cm³', meltingC: '16.6', boilingC: '117.9', state: 'سائل', category: 'حمض عضوي ضعيف', pHOrSolubility: 'pH ≈ 2.4 (1M)', hazardLevel: 'متوسط', usesAr: 'الأغذية (تركيز 5%)، حفظ الطعام، وصناعة البوليمرات.', descriptionAr: 'يتجمد الحمض النقي (الثلجي) عند 16.6°C ليكوّن بلورات تشبه الثلج.' },
  { formula: 'C₆H₁₂O₆', nameAr: 'الجلوكوز', nameEn: 'Glucose', molarMass: 180.156, density: '1.54 g/cm³', meltingC: '146', boilingC: '—', state: 'صلب', category: 'حيوي (سكر أحادي)', pHOrSolubility: '909 g/L بالماء', hazardLevel: 'آمن', usesAr: 'مصدر الطاقة الأول لخلايا الإنسان والدماغ والمحاليل الوريدية.', descriptionAr: 'سكر سداسي يُنتج في البناء الضوئي ويُهدم في التنفس الخلوي.' },
  { formula: 'CaCO₃', nameAr: 'كربونات الكالسيوم', nameEn: 'Calcium carbonate', molarMass: 100.087, density: '2.71 g/cm³', meltingC: '825 (يتفكك)', boilingC: '—', state: 'صلب', category: 'ملح/معدن', pHOrSolubility: 'شحيح جداً بالماء', hazardLevel: 'آمن', usesAr: 'الإسمنت، الرخام، الطباشير، ومضادات الحموضة.', descriptionAr: 'المكوّن الرئيسي للأصداف البحرية والحجر الجيري.' },
  { formula: 'NaHCO₃', nameAr: 'بيكربونات الصوديوم', nameEn: 'Sodium bicarbonate', molarMass: 84.007, density: '2.20 g/cm³', meltingC: '50 (يتفكك)', boilingC: '—', state: 'صلب', category: 'ملح متردد', pHOrSolubility: 'pH ≈ 8.4 (قلوي ضعيف)', hazardLevel: 'آمن', usesAr: 'الخبز، إطفاء الحرائق، ومضاد حموضة وتنظيف.', descriptionAr: 'تُعرف بصودا الخبز وتتفاعل مع الأحماض محررة CO₂.' },
  { formula: 'Ca(OH)₂', nameAr: 'هيدروكسيد الكالسيوم', nameEn: 'Calcium hydroxide', molarMass: 74.093, density: '2.21 g/cm³', meltingC: '580 (يفقد ماء)', boilingC: '—', state: 'صلب', category: 'قاعدة متوسطة', pHOrSolubility: 'pH ≈ 12.4 (ماء الجير)', hazardLevel: 'متوسط', usesAr: 'ملاط البناء، معالجة التربة الحمضية، والكشف عن CO₂.', descriptionAr: 'يتعكر محلوله الصافي (ماء الجير) عند إمرار CO₂.' },
  { formula: 'H₂O₂', nameAr: 'فوق أكسيد الهيدروجين', nameEn: 'Hydrogen peroxide', molarMass: 34.015, density: '1.45 g/cm³', meltingC: '−0.43', boilingC: '150.2', state: 'سائل', category: 'مؤكسد', pHOrSolubility: 'يمتزج بالماء', hazardLevel: 'متوسط', usesAr: 'تطهير الجروح (3%)، تبييض الأقمشة والورق.', descriptionAr: 'يتفكك ببطء إلى ماء وأكسجين ويسرّع ذلك الضوء أو MnO₂.' },
  { formula: 'Fe₂O₃', nameAr: 'أكسيد الحديد III', nameEn: 'Iron(III) oxide', molarMass: 159.69, density: '5.24 g/cm³', meltingC: '1565', boilingC: '—', state: 'صلب', category: 'أكسيد فلزي', pHOrSolubility: 'غير ذائب', hazardLevel: 'آمن', usesAr: 'استخلاص الحديد، أصباغ حمراء، والأشرطة المغناطيسية.', descriptionAr: 'المكوّن الرئيسي لخام الهيماتيت وصدأ الحديد الأحمر.' },
  { formula: 'CuSO₄', nameAr: 'كبريتات النحاس II', nameEn: 'Copper(II) sulfate', molarMass: 159.609, density: '3.60 g/cm³', meltingC: '110 (يفقد ماء)', boilingC: '—', state: 'صلب', category: 'ملح انتقالي', pHOrSolubility: 'يذوب بالماء (أزرق)', hazardLevel: 'متوسط', usesAr: 'مبيد فطريات، الطلاء الكهربائي، وكاشف الرطوبة.', descriptionAr: 'اللامائي أبيض اللون ويتحول للأزرق الزاهي فور ملامسته الماء.' },
  { formula: 'AgNO₃', nameAr: 'نترات الفضة', nameEn: 'Silver nitrate', molarMass: 169.87, density: '4.35 g/cm³', meltingC: '212', boilingC: '440 (يتفكك)', state: 'صلب', category: 'ملح كاشف', pHOrSolubility: 'شديد الذوبان', hazardLevel: 'متوسط', usesAr: 'الكشف عن أيونات الهاليدات Cl⁻/Br⁻/I⁻ وتصنيع المرايا.', descriptionAr: 'تترك بقعاً داكنة على الجلد بفعل الضوء عند اختزال الفضة.' },
  { formula: 'KMnO₄', nameAr: 'برمنجنات البوتاسيوم', nameEn: 'Potassium permanganate', molarMass: 158.034, density: '2.70 g/cm³', meltingC: '240 (يتفكك)', boilingC: '—', state: 'صلب', category: 'مؤكسد قوي', pHOrSolubility: 'ذائب (بنفسجي داكن)', hazardLevel: 'متوسط', usesAr: 'المعايرات التأكسدية، تطهير المياه، وتحديد الألكينات.', descriptionAr: 'مادة بنفسجية قوية اللون تعمل كدليل ذاتي في المعايرة.' },
  { formula: 'CO', nameAr: 'أول أكسيد الكربون', nameEn: 'Carbon monoxide', molarMass: 28.01, density: '1.145 g/L', meltingC: '−205', boilingC: '−191.5', state: 'غاز', category: 'غاز سام', pHOrSolubility: 'شحيح الذوبان', hazardLevel: 'خطير', usesAr: 'اختزال خامات الحديد بالفرن العالي والتركيب الصناعي.', descriptionAr: 'عديم اللون والرائحة، يرتبط بالهيموغلوبين بألفة تفوق الأكسجين بـ 200 مرة!' },
  { formula: 'O₃', nameAr: 'الأوزون', nameEn: 'Ozone', molarMass: 47.998, density: '2.144 g/L', meltingC: '−192.2', boilingC: '−112', state: 'غاز', category: 'أكسيد/متآصل', pHOrSolubility: 'قليل الذوبان', hazardLevel: 'متوسط', usesAr: 'حماية الأرض في الستراتوسفير وتعقيم مياه الشرب.', descriptionAr: 'يمتص معظم أشعة UV الضارة في طبقة الأوزون العليا.' },
  { formula: 'CH₃OH', nameAr: 'الميثانول', nameEn: 'Methanol', molarMass: 32.042, density: '0.792 g/cm³', meltingC: '−97.6', boilingC: '64.7', state: 'سائل', category: 'مذيب عضوي', pHOrSolubility: 'يمتزج بالماء', hazardLevel: 'خطير', usesAr: 'المذيبات، وقود السباقات، وصناعة الفورمالديهايد.', descriptionAr: 'شديد السمية عند البلع ويسبب تلفاً خطيراً للعصب البصري.' },
  { formula: 'SiO₂', nameAr: 'ثاني أكسيد السيليكون (السيليكا)', nameEn: 'Silicon dioxide', molarMass: 60.08, density: '2.65 g/cm³', meltingC: '1713', boilingC: '2950', state: 'صلب', category: 'أكسيد تساهمي', pHOrSolubility: 'غير ذائب بالماء', hazardLevel: 'آمن', usesAr: 'الزجاج، الرمل، الألياف البصرية، والإلكترونيات.', descriptionAr: 'شبكة تساهمية صلبة تكوّن الكوارتز وأغلب رمال الشواطئ.' },
  { formula: 'KCl', nameAr: 'كلوريد البوتاسيوم', nameEn: 'Potassium chloride', molarMass: 74.551, density: '1.98 g/cm³', meltingC: '770', boilingC: '1420', state: 'صلب', category: 'ملح أيوني', pHOrSolubility: '340 g/L بالماء', hazardLevel: 'آمن', usesAr: 'الأسمدة البوتاسية، بدائل ملح الطعام، والمحاليل الطبية.', descriptionAr: 'مصدر رئيسي لأيون البوتاسيوم الضروري لنمو النباتات.' },
  { formula: 'Na₂CO₃', nameAr: 'كربونات الصوديوم (الصودا)', nameEn: 'Sodium carbonate', molarMass: 105.988, density: '2.54 g/cm³', meltingC: '851', boilingC: '1600', state: 'صلب', category: 'ملح قلوي', pHOrSolubility: 'pH ≈ 11.4', hazardLevel: 'متوسط', usesAr: 'صناعة الزجاج والصابون وتليين الماء العسر.', descriptionAr: 'تُعرف بصودا الغسيل وتُنتج عالمياً بعملية سولفاي.' },
  { formula: 'ATP', nameAr: 'أدينوسين ثلاثي الفوسفات', nameEn: 'Adenosine triphosphate', molarMass: 507.18, density: '—', meltingC: '176 (يتفكك)', boilingC: '—', state: 'صلب/حيوي', category: 'حيوي (طاقة)', pHOrSolubility: 'ذائب في السيتوبلازم', hazardLevel: 'آمن', usesAr: 'عملة الطاقة المباشرة في جميع الخلايا الحية.', descriptionAr: 'عند تحلله إلى ADP + Pi يطلق نحو 30.5 kJ/mol لتشغيل العضلات والنقل النشط.' },
];

export interface ScienceFact {
  domain: 'الفيزياء' | 'الكيمياء' | 'الفلك والكون' | 'الأحياء' | 'الرياضيات';
  title: string;
  summary: string;
  detail: string;
}

export const SCIENCE_FACTS: ScienceFact[] = [
  // الفيزياء
  { domain: 'الفيزياء', title: 'سرعة الضوء ثابت كوني مطلق', summary: 'تساوي 299,792,458 m/s في الفراغ بالضبط.', detail: 'يدور الضوء حول كوكب الأرض 7.5 مرات في ثانية واحدة، ويصلنا ضوء الشمس بعد 8 دقائق و20 ثانية.' },
  { domain: 'الفيزياء', title: 'الزمن أبطأ قرب الجاذبية القوية', summary: 'ساعات نظام GPS تتقدم 38 ميكروثانية يومياً!', detail: 'بسبب النسبية العامة والخاصة لأينشتاين، يجب تصحيح ساعات الأقمار الصناعية برمجياً وإلا لانحرف موقعك بـ 10 كم كل يوم!' },
  { domain: 'الفيزياء', title: 'الصوت لا ينتقل في الفراغ', summary: 'يحتاج إلى وسط مادي، وينتقل في الفولاذ أسرع بـ 17 مرة من الهواء.', detail: 'سرعته في الهواء ≈ 343 m/s، وفي الماء ≈ 1480 m/s، وفي الفولاذ ≈ 5960 m/s.' },
  { domain: 'الفيزياء', title: 'فراغ الذرة الهائل', summary: '99.9999999% من حجم الذرة مجرد فراغ!', detail: 'إذا كُبّرت الذرة بحجم ملعب كرة قدم فستكون نواتها بحجم حبة بازلاء في المنتصف فقط.' },
  { domain: 'الفيزياء', title: 'درجة الصفر المطلق (−273.15°C)', summary: 'أدنى حرارة مسموحة فيزيائياً ولا يمكن بلوغها تماماً.', detail: 'عندها تقترب الطاقة الحرارية لحركة الذرات من حدها الأدنى الكمي (طاقة نقطة الصفر).' },
  // الكيمياء
  { domain: 'الكيمياء', title: 'شذوذ الماء أنقذ الحياة', summary: 'الماء هو أحد المواد القليلة التي تتمدد عند التجمد!', detail: 'يطفو الجليد فوق الماء فيعزل قاع البحار والمحيطات شتاءً ويبقي الكائنات الحية على قيد الحياة.' },
  { domain: 'الكيمياء', title: 'الماس والغرافيت عنصر واحد', summary: 'كلاهما كربون نقي (C) يختلفان بالترتيب البلوري فقط.', detail: 'في الماس ترتبط كل ذرة بـ 4 ذرات (تهجين sp³) صلباً، وفي الغرافيت بـ 3 ذرات في صفائح منزلقة (sp²).' },
  { domain: 'الكيمياء', title: 'مضاعفة سرعة التفاعل مع الحرارة', summary: 'رفع الحرارة بمقدار 10°C يضاعف سرعة كثير من التفاعلات تقريباً.', detail: 'تفسّر معادلة أرهينيوس ذلك بزيادة نسبة الجزيئات التي تمتلك طاقة أعلى من طاقة التنشيط Eₐ.' },
  { domain: 'الكيمياء', title: 'رائحة المطر الكيميائية', summary: 'تسمى Petrichor وتنتج أساساً عن مركب الجيوسمين.', detail: 'تفرزه بكتيريا التربة وتحرره قطرات المطر في الهواء، ويمكن لأنف الإنسان رصد تراكيز ضئيلة جداً منه.' },
  { domain: 'الكيمياء', title: 'العناصر التي تُصنع في النجوم', summary: 'كل الكربون والأكسجين والحديد في أجسامنا تشكّل داخل النجوم القديمة!', detail: 'صنع الانفجار العظيم الهيدروجين والهيليوم فقط، أما العناصر الأثقل فصاغتها تفاعلات الاندماج وانفجارات السوبرنوفا.' },
  // الفلك والكون
  { domain: 'الفلك والكون', title: 'ثقل النجوم النيوترونية', summary: 'ملعقة صغيرة من مادة نجم نيوتروني تزن مئات الملايين من الأطنان!', detail: 'تنضغط فيه البروتونات والإلكترونات لتكوّن نيوترونات متلاصقة بكثافة النواة الذرية.' },
  { domain: 'الفلك والكون', title: 'يوم كوكب الزهرة أطول من سنته', summary: 'يكمل دورة حول الشمس في 225 يوماً أرضياً وحول نفسه في 243 يوماً!', detail: 'كما يدور الزهرة بعكس اتجاه معظم الكواكب، فتشرق الشمس فيه من الغرب.' },
  { domain: 'الفلك والكون', title: 'عدد النجوم مقابل حبات الرمل', summary: 'يُقدّر عدد النجوم في الكون المرئي بأكثر من حبات الرمل على جميع شواطئ الأرض.', detail: 'يضم الكون المرئي نحو 2 تريليون مجرة وفي كل منها مليارات النجوم.' },
  { domain: 'الفلك والكون', title: 'الطاقة المظلمة والمادة المظلمة', summary: 'المادة العادية التي نراها لا تمثل سوى ~5% من محتوى الكون!', detail: 'نحو 27% مادة مظلمة و68% طاقة مظلمة تدفع الكون للتوسع المتسارع.' },
  // الأحياء
  { domain: 'الأحياء', title: 'طول الحمض النووي DNA', summary: 'إذا فردنا الـ DNA في جسم الإنسان لامتد لأكثر من المسافة إلى بلوتو ذهاباً وإياباً!', detail: 'كل خلية تحتوي نحو 2 متر من الـ DNA ملفوفاً بإحكام حول بروتينات الهيستون.' },
  { domain: 'الأحياء', title: 'قوة الدماغ البشري مقارنةً بطاقته', summary: 'يزن الدماغ 2% فقط من وزن الجسم لكنه يستهلك 20% من الطاقة والأكسجين!', detail: 'يعمل بنحو 20 واط فقط — أقل من مصباح عادي — رغم تنفيذه تريليونات الحسابات العصبية.' },
  { domain: 'الأحياء', title: 'الميتوكوندريا وراثياً', summary: 'ترث الميتوكوندريا وDNA الخاص بها من الأم فقط.', detail: 'يُعتقد أنها كانت بكتيريا مستقلة اندمجت في خلية حقيقية النواة قبل أكثر من مليار سنة.' },
  // الرياضيات
  { domain: 'الرياضيات', title: 'أجمل معادلة في التاريخ (أويلر)', summary: 'e^(iπ) + 1 = 0', detail: 'تجمع أهم خمسة ثوابت رياضية في علاقة واحدة مدهشة: e (التحليل)، π (الهندسة)، i (الأعداد المركبة)، 1 و 0 (الحساب).' },
  { domain: 'الرياضيات', title: 'لانهاية الأعداد الأولية', summary: 'برهن إقليدس قبل أكثر من 2300 عام أنه لا يوجد أكبر عدد أولي.', detail: 'يعتمد تشفير الإنترنت والأمان البنكي الحديث (RSA) على صعوبة تحليل ضرب عددين أوليين كبيرين جداً!' },
  { domain: 'الرياضيات', title: 'النسبة الذهبية φ ≈ 1.618', summary: 'تساوي (1 + √5) / 2 وتظهر في متتالية فيبوناتشي والطبيعة.', detail: 'تتكرر في ترتيب بذور دوار الشمس وأقماع الصنوبر والأصداف الحلزونية.' },
];

