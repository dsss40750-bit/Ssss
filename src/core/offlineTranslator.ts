/**
 * Local Offline Translation Engine (AR <-> EN)
 * 1) Persistent Translation Memory (localStorage) caching past AI/online translations for instant offline reuse.
 * 2) Built-in academic & everyday bilingual phrase/word dictionary with longest-phrase matching and basic stemming.
 * Zero network calls, zero external dependencies.
 */

export const TRANSLATION_MEMORY_STORAGE_KEY = 'smax_translation_memory_v1';
const MAX_TM_ENTRIES = 400;

import { SCIENTIFIC_PHRASES, SCIENTIFIC_WORDS } from './scientificGlossary.ts';

export interface TranslationMemoryEntry {
  src: string;
  to: 'ar' | 'en';
  out: string;
  ts: number;
}

export interface OfflineTranslationResult {
  translatedText: string;
  provider: string;
  source: 'memory' | 'dictionary';
  matchedRatio: number;
}

const EN_TO_AR_PHRASES: ReadonlyArray<readonly [string, string]> = [
  // Electronics, Circuits & Engineering
  ['alternating current', 'تيار متردد'],
  ['direct current', 'تيار مستمر'],
  ['voltage source', 'مصدر جهد'],
  ['current source', 'مصدر تيار'],
  ['voltage divider', 'مقسم جهد'],
  ['current divider', 'مقسم تيار'],
  ['open circuit', 'دائرة مفتوحة'],
  ['short circuit', 'قصر دائرة'],
  ['integrated circuit', 'دائرة متكاملة'],
  ['printed circuit board', 'لوحة دارات مطبوعة'],
  ['series circuit', 'دائرة توالي'],
  ['parallel circuit', 'دائرة توازي'],
  ['in series', 'على التوالي'],
  ['in parallel', 'على التوازي'],
  ['forward bias', 'انحياز أمامي'],
  ['reverse bias', 'انحياز عكسي'],
  ['breakdown voltage', 'جهد الانهيار'],
  ['threshold voltage', 'جهد العتبة'],
  ['potential difference', 'فرق الجهد'],
  ['electric field', 'مجال كهربائي'],
  ['magnetic field', 'مجال مغناطيسي'],
  ['electromagnetic wave', 'موجة كهرومغناطيسية'],
  ['power dissipation', 'تبدد القدرة'],
  ['power factor', 'معامل القدرة'],
  ['equivalent resistance', 'مقاومة مكافئة'],
  ['internal resistance', 'مقاومة داخلية'],
  ['load resistance', 'مقاومة الحمل'],
  ['input impedance', 'معاوقة الدخل'],
  ['output impedance', 'معاوقة الخرج'],
  ['operational amplifier', 'مضخم تشغيلي'],
  ['differential amplifier', 'مضخم تفاضلي'],
  ['common emitter', 'باعث مشترك'],
  ['common base', 'قاعدة مشتركة'],
  ['common collector', 'مجمع مشترك'],
  ['field effect transistor', 'ترانزستور تأثير المجال'],
  ['bipolar junction transistor', 'ترانزستور ثنائي القطبية'],
  ['zener diode', 'دايود زينر'],
  ['light emitting diode', 'صمام ثنائي باعث للضوء'],
  ['full wave rectifier', 'مقوم موجة كاملة'],
  ['half wave rectifier', 'مقوم نصف موجة'],
  ['low pass filter', 'مرشح تمرير منخفض'],
  ['high pass filter', 'مرشح تمرير عالي'],
  ['band pass filter', 'مرشح تمرير حزمي'],
  ['cutoff frequency', 'تردد القطع'],
  ['resonant frequency', 'تردد الرنين'],
  ['time constant', 'ثابت زمني'],
  ['phase shift', 'إزاحة طورية'],
  ['gain bandwidth', 'كسب عرض النطاق'],
  ['negative feedback', 'تغذية راجعة سالبة'],
  ['positive feedback', 'تغذية راجعة موجبة'],
  ['logic gate', 'بوابة منطقية'],
  ['truth table', 'جدول الحقيقة'],
  ['ohm law', 'قانون أوم'],
  ["ohm's law", 'قانون أوم'],
  ["kirchhoff's law", 'قانون كيرشوف'],
  ['kirchhoff voltage law', 'قانون كيرشوف للجهد'],
  ['kirchhoff current law', 'قانون كيرشوف للتيار'],
  ['thevenin equivalent', 'مكافئ ثيفنن'],
  ['norton equivalent', 'مكافئ نورتون'],
  ['signal to noise ratio', 'نسبة الإشارة إلى الضوضاء'],
  ['analog signal', 'إشارة تماثلية'],
  ['digital signal', 'إشارة رقمية'],
  ['sine wave', 'موجة جيبية'],
  ['square wave', 'موجة مربعة'],
  ['peak value', 'القيمة العظمى'],
  ['root mean square', 'جذر متوسط المربع'],
  // Physics, Math & CS
  ['newton second law', 'قانون نيوتن الثاني'],
  ['kinetic energy', 'طاقة حركية'],
  ['potential energy', 'طاقة كامنة'],
  ['conservation of energy', 'حفظ الطاقة'],
  ['angular velocity', 'سرعة زاوية'],
  ['angular momentum', 'زخم زاوي'],
  ['linear algebra', 'جبر خطي'],
  ['differential equation', 'معادلة تفاضلية'],
  ['partial derivative', 'مشتقة جزئية'],
  ['standard deviation', 'انحراف معياري'],
  ['probability distribution', 'توزيع احتمالي'],
  ['binary search', 'بحث ثنائي'],
  ['data structure', 'بنية بيانات'],
  ['operating system', 'نظام تشغيل'],
  ['computer network', 'شبكة حاسوب'],
  ['artificial intelligence', 'ذكاء اصطناعي'],
  ['machine learning', 'تعلم آلي'],
  ['neural network', 'شبكة عصبية'],
  ['time complexity', 'تعقيد زمني'],
  ['space complexity', 'تعقيد مكاني'],
  ['object oriented', 'كائنية التوجه'],
  ['database management', 'إدارة قواعد البيانات'],
  ['primary key', 'مفتاح أساسي'],
  ['foreign key', 'مفتاح أجنبي'],
  // Academic & Exam phrasing
  ['final exam', 'اختبار نهائي'],
  ['midterm exam', 'اختبار نصفي'],
  ['answer the following', 'أجب عن الآتي'],
  ['find the value of', 'أوجد قيمة'],
  ['calculate the', 'احسب'],
  ['determine the', 'حدد'],
  ['show that', 'أثبت أن'],
  ['prove that', 'برهن أن'],
  ['explain why', 'اشرح لماذا'],
  ['compare between', 'قارن بين'],
  ['difference between', 'الفرق بين'],
  ['advantages and disadvantages', 'المميزات والعيوب'],
  ['true or false', 'صح أو خطأ'],
  ['multiple choice', 'اختيار من متعدد'],
  ['fill in the blank', 'املأ الفراغ'],
  ['short answer', 'إجابة قصيرة'],
  ['with respect to', 'بالنسبة إلى'],
  ['in order to', 'من أجل'],
  ['as a result', 'نتيجة لذلك'],
  ['for example', 'على سبيل المثال'],
  ['such as', 'مثل'],
  ['due to', 'بسبب'],
  ['according to', 'وفقاً لـ'],
  ['is defined as', 'يُعرّف بأنه'],
  ['is equal to', 'يساوي'],
  ['is proportional to', 'يتناسب مع'],
  ['directly proportional', 'تناسب طردي'],
  ['inversely proportional', 'تناسب عكسي'],
  ['at least', 'على الأقل'],
  ['at most', 'على الأكثر'],
  ['on the other hand', 'من ناحية أخرى'],
  ['in addition', 'بالإضافة إلى'],
  ['good luck', 'بالتوفيق'],
  ['thank you', 'شكراً لك'],
  ['how many', 'كم عدد'],
  ['what is', 'ما هو'],
  ['why is', 'لماذا'],
  ['based on', 'بناءً على'],
  ['given that', 'بافتراض أن'],
  ['assumed that', 'بافتراض أن'],
  ['does not', 'لا'],
  ['do not', 'لا'],
  ['is not', 'ليس'],
  ['are not', 'ليسوا'],
  ['can be', 'يمكن أن يكون'],
  ['must be', 'يجب أن يكون'],
  ['will be', 'سيكون'],
  ['has been', 'كان'],
  ['have been', 'كانوا'],
  ['there is', 'يوجد'],
  ['there are', 'يوجد'],
  ['used to', 'يُستخدم لـ'],
  ['consists of', 'يتكون من'],
  ['depends on', 'يعتمد على'],
  ['connected to', 'متصل بـ'],
  ['connected in', 'متصل على'],
  ['flows through', 'يمر عبر'],
  ['across the', 'عبر'],
  ['through the', 'من خلال'],
  ['of the', 'للـ'],
  ['in the', 'في'],
  ['to the', 'إلى'],
  ['for the', 'لـ'],
  ['on the', 'على'],
  ['from the', 'من'],
  ['with the', 'مع'],
  ['by the', 'بواسطة'],
  ['figure shows', 'يوضح الشكل'],
  ['as shown in', 'كما هو موضح في'],
  ['table below', 'الجدول أدناه'],
  ['circuit shown', 'الدائرة الموضحة'],
];

const EN_TO_AR_WORDS: Record<string, string> = {
  // Electronics / Circuits / Physics
  circuit: 'دائرة',
  circuits: 'دوائر',
  electronic: 'إلكتروني',
  electronics: 'إلكترونيات',
  electrical: 'كهربائي',
  electric: 'كهربائي',
  electricity: 'كهرباء',
  voltage: 'جهد',
  volt: 'فولت',
  volts: 'فولت',
  current: 'تيار',
  currents: 'تيارات',
  ampere: 'أمبير',
  resistance: 'مقاومة',
  resistor: 'مقاوم',
  resistors: 'مقاومات',
  ohm: 'أوم',
  capacitance: 'سعة',
  capacitor: 'مكثف',
  capacitors: 'مكثفات',
  inductance: 'محاثة',
  inductor: 'ملف حثي',
  inductors: 'ملفات حثية',
  impedance: 'معاوقة',
  reactance: 'مفاعلة',
  conductance: 'موصلية',
  conductor: 'موصل',
  semiconductor: 'شبه موصل',
  semiconductors: 'أشباه الموصلات',
  insulator: 'عازل',
  diode: 'دايود',
  diodes: 'دايودات',
  transistor: 'ترانزستور',
  transistors: 'ترانزستورات',
  amplifier: 'مضخم',
  amplifiers: 'مضخمات',
  amplification: 'تضخيم',
  rectifier: 'مقوم',
  rectification: 'تقويم',
  filter: 'مرشح',
  filters: 'مرشحات',
  oscillator: 'مذبذب',
  transformer: 'محول',
  switch: 'مفتاح',
  relay: 'مرحل',
  sensor: 'حساس',
  battery: 'بطارية',
  ground: 'أرضي',
  node: 'عقدة',
  nodes: 'عقد',
  mesh: 'حلقة',
  loop: 'حلقة',
  branch: 'فرع',
  load: 'حمل',
  source: 'مصدر',
  sources: 'مصادر',
  power: 'قدرة',
  energy: 'طاقة',
  watt: 'واط',
  watts: 'واط',
  charge: 'شحنة',
  charges: 'شحنات',
  electron: 'إلكترون',
  electrons: 'إلكترونات',
  proton: 'بروتون',
  neutron: 'نيوترون',
  hole: 'فجوة',
  holes: 'فجوات',
  junction: 'وصلة',
  emitter: 'باعث',
  base: 'قاعدة',
  collector: 'مجمع',
  gate: 'بوابة',
  drain: 'مصب',
  channel: 'قناة',
  bias: 'انحياز',
  gain: 'كسب',
  bandwidth: 'عرض النطاق',
  frequency: 'تردد',
  frequencies: 'ترددات',
  period: 'دورة زمنية',
  wavelength: 'طول موجي',
  amplitude: 'سعة الموجة',
  phase: 'طور',
  signal: 'إشارة',
  signals: 'إشارات',
  noise: 'ضوضاء',
  input: 'دخل',
  output: 'خرج',
  feedback: 'تغذية راجعة',
  analog: 'تماثلي',
  digital: 'رقمي',
  binary: 'ثنائي',
  logic: 'منطق',
  bit: 'بت',
  byte: 'بايت',
  register: 'مسجل',
  memory: 'ذاكرة',
  processor: 'معالج',
  cpu: 'وحدة المعالجة المركزية',
  wave: 'موجة',
  waves: 'موجات',
  waveform: 'شكل الموجة',
  peak: 'قمة',
  ripple: 'تموج',
  efficiency: 'كفاءة',
  loss: 'فقد',
  losses: 'مفاقيد',
  heat: 'حرارة',
  thermal: 'حراري',
  temperature: 'درجة حرارة',
  magnetic: 'مغناطيسي',
  flux: 'فيض',
  field: 'مجال',
  force: 'قوة',
  forces: 'قوى',
  mass: 'كتلة',
  weight: 'وزن',
  velocity: 'سرعة متجهة',
  speed: 'سرعة',
  acceleration: 'تسارع',
  momentum: 'زخم',
  work: 'شغل',
  pressure: 'ضغط',
  density: 'كثافة',
  volume: 'حجم',
  area: 'مساحة',
  length: 'طول',
  width: 'عرض',
  height: 'ارتفاع',
  distance: 'مسافة',
  radius: 'نصف قطر',
  diameter: 'قطر',
  angle: 'زاوية',
  vector: 'متجه',
  scalar: 'كمية قياسية',
  // Math
  equation: 'معادلة',
  equations: 'معادلات',
  formula: 'صيغة',
  formulas: 'صيغ',
  law: 'قانون',
  laws: 'قوانين',
  theorem: 'نظرية',
  proof: 'برهان',
  function: 'دالة',
  functions: 'دوال',
  variable: 'متغير',
  variables: 'متغيرات',
  constant: 'ثابت',
  parameter: 'معامل',
  derivative: 'مشتقة',
  integral: 'تكامل',
  matrix: 'مصفوفة',
  matrices: 'مصفوفات',
  determinant: 'محدد',
  eigenvalue: 'قيمة ذاتية',
  limit: 'نهاية',
  series: 'متسلسلة',
  sequence: 'متتالية',
  ratio: 'نسبة',
  percentage: 'نسبة مئوية',
  average: 'متوسط',
  mean: 'متوسط',
  median: 'وسيط',
  variance: 'تباين',
  probability: 'احتمال',
  linear: 'خطي',
  nonlinear: 'غير خطي',
  exponential: 'أسي',
  logarithmic: 'لوغاريتمي',
  quadratic: 'تربيعي',
  polynomial: 'كثير حدود',
  sum: 'مجموع',
  total: 'إجمالي',
  product: 'حاصل ضرب',
  difference: 'فرق',
  maximum: 'أقصى',
  minimum: 'أدنى',
  zero: 'صفر',
  positive: 'موجب',
  negative: 'سالب',
  equal: 'يساوي',
  greater: 'أكبر',
  less: 'أصغر',
  // CS & Academic
  algorithm: 'خوارزمية',
  algorithms: 'خوارزميات',
  code: 'شيفرة',
  program: 'برنامج',
  software: 'برمجيات',
  hardware: 'عتاد',
  network: 'شبكة',
  server: 'خادم',
  client: 'عميل',
  database: 'قاعدة بيانات',
  array: 'مصفوفة',
  list: 'قائمة',
  stack: 'مكدس',
  queue: 'طابور',
  tree: 'شجرة',
  graph: 'رسم بياني',
  search: 'بحث',
  sort: 'ترتيب',
  file: 'ملف',
  folder: 'مجلد',
  system: 'نظام',
  systems: 'أنظمة',
  model: 'نموذج',
  method: 'طريقة',
  methods: 'طرق',
  analysis: 'تحليل',
  design: 'تصميم',
  test: 'اختبار',
  exam: 'امتحان',
  quiz: 'اختبار قصير',
  midterm: 'نصفي',
  final: 'نهائي',
  question: 'سؤال',
  questions: 'أسئلة',
  answer: 'إجابة',
  answers: 'إجابات',
  solution: 'حل',
  problem: 'مسألة',
  example: 'مثال',
  examples: 'أمثلة',
  exercise: 'تمرين',
  chapter: 'فصل',
  section: 'قسم',
  lesson: 'درس',
  lecture: 'محاضرة',
  topic: 'موضوع',
  subject: 'مادة',
  course: 'مقرر',
  student: 'طالب',
  teacher: 'مدرس',
  professor: 'أستاذ',
  university: 'جامعة',
  grade: 'درجة',
  marks: 'درجات',
  mark: 'درجة',
  score: 'نتيجة',
  points: 'نقاط',
  point: 'نقطة',
  page: 'صفحة',
  table: 'جدول',
  figure: 'شكل',
  diagram: 'مخطط',
  chart: 'رسم بياني',
  curve: 'منحنى',
  slope: 'ميل',
  definition: 'تعريف',
  property: 'خاصية',
  properties: 'خصائص',
  principle: 'مبدأ',
  concept: 'مفهوم',
  theory: 'نظرية',
  rule: 'قاعدة',
  rules: 'قواعد',
  condition: 'شرط',
  conditions: 'شروط',
  result: 'نتيجة',
  results: 'نتائج',
  conclusion: 'استنتاج',
  summary: 'ملخص',
  note: 'ملاحظة',
  notes: 'ملاحظات',
  type: 'نوع',
  types: 'أنواع',
  form: 'صيغة',
  value: 'قيمة',
  values: 'قيم',
  unit: 'وحدة',
  units: 'وحدات',
  measure: 'قياس',
  measurement: 'قياس',
  error: 'خطأ',
  errors: 'أخطاء',
  accuracy: 'دقة',
  precision: 'إتقان',
  range: 'مدى',
  scale: 'مقياس',
  graphing: 'رسم بياني',
  material: 'مادة',
  materials: 'مواد',
  element: 'عنصر',
  elements: 'عناصر',
  component: 'مكوّن',
  components: 'مكوّنات',
  device: 'جهاز',
  devices: 'أجهزة',
  structure: 'بنية',
  process: 'عملية',
  operation: 'عملية',
  operations: 'عمليات',
  state: 'حالة',
  level: 'مستوى',
  rate: 'معدل',
  factor: 'عامل',
  effect: 'تأثير',
  cause: 'سبب',
  reason: 'سبب',
  step: 'خطوة',
  steps: 'خطوات',
  case: 'حالة',
  part: 'جزء',
  parts: 'أجزاء',
  stage: 'مرحلة',
  layer: 'طبقة',
  surface: 'سطح',
  region: 'منطقة',
  zone: 'نطاق',
  flow: 'تدفق',
  drop: 'هبوط',
  rise: 'ارتفاع',
  increase: 'يزداد',
  increases: 'يزداد',
  decrease: 'ينخفض',
  decreases: 'ينخفض',
  change: 'تغير',
  changes: 'تغيرات',
  control: 'تحكم',
  transfer: 'نقل',
  supply: 'تغذية',
  connect: 'وصّل',
  connected: 'متصل',
  disconnect: 'افصل',
  apply: 'طبّق',
  applied: 'مطبّق',
  measure_v: 'قِس',
  calculate: 'احسب',
  compute: 'احسب',
  find: 'أوجد',
  determine: 'حدد',
  derive: 'اشتق',
  prove: 'برهن',
  show: 'بيّن',
  explain: 'اشرح',
  describe: 'صف',
  define: 'عرّف',
  compare: 'قارن',
  identify: 'حدد',
  verify: 'تحقق',
  solve: 'حُل',
  draw: 'ارسم',
  sketch: 'ارسم',
  plot: 'ارسم',
  select: 'اختر',
  choose: 'اختر',
  assume: 'افترض',
  ignore: 'أهمل',
  neglect: 'أهمل',
  consider: 'اعتبر',
  given: 'معطى',
  required: 'مطلوب',
  following: 'التالي',
  below: 'أدناه',
  above: 'أعلاه',
  shown: 'موضح',
  using: 'باستخدام',
  use: 'استخدم',
  used: 'مستخدم',
  make: 'اجعل',
  give: 'أعطِ',
  take: 'خذ',
  keep: 'حافظ على',
  reduce: 'قلل',
  improve: 'حسّن',
  prevent: 'امنع',
  allow: 'يسمح',
  block: 'يمنع',
  pass: 'يمر',
  convert: 'يحوّل',
  transform: 'يحوّل',
  produce: 'ينتج',
  generate: 'يولّد',
  store: 'يخزن',
  read: 'اقرأ',
  write: 'اكتب',
  true: 'صح',
  false: 'خطأ',
  yes: 'نعم',
  no: 'لا',
  not: 'ليس',
  all: 'كل',
  each: 'كل',
  every: 'كل',
  some: 'بعض',
  many: 'كثير',
  most: 'معظم',
  both: 'كلا',
  other: 'آخر',
  another: 'آخر',
  same: 'نفس',
  different: 'مختلف',
  similar: 'مشابه',
  new: 'جديد',
  old: 'قديم',
  first: 'أول',
  second: 'ثاني',
  third: 'ثالث',
  fourth: 'رابع',
  last: 'أخير',
  next: 'التالي',
  previous: 'السابق',
  main: 'رئيسي',
  basic: 'أساسي',
  simple: 'بسيط',
  complex: 'معقد',
  important: 'مهم',
  common: 'شائع',
  general: 'عام',
  special: 'خاص',
  ideal: 'مثالي',
  real: 'حقيقي',
  actual: 'فعلي',
  exact: 'دقيق',
  approximate: 'تقريبي',
  constant_adj: 'ثابت',
  variable_adj: 'متغير',
  high: 'عالٍ',
  low: 'منخفض',
  large: 'كبير',
  small: 'صغير',
  long: 'طويل',
  short: 'قصير',
  fast: 'سريع',
  slow: 'بطيء',
  strong: 'قوي',
  weak: 'ضعيف',
  good: 'جيد',
  bad: 'سيئ',
  correct: 'صحيح',
  wrong: 'خطأ',
  open: 'مفتوح',
  closed: 'مغلق',
  active: 'نشط',
  passive: 'خامل',
  direct: 'مباشر',
  reverse: 'عكسي',
  forward: 'أمامي',
  internal: 'داخلي',
  external: 'خارجي',
  equivalent: 'مكافئ',
  parallel: 'توازي',
  // Common function words & connectors
  the: '',
  a: '',
  an: '',
  is: 'هو',
  are: 'هم',
  was: 'كان',
  were: 'كانوا',
  be: 'يكون',
  been: 'كان',
  being: 'كون',
  have: 'لديه',
  has: 'لديه',
  had: 'كان لديه',
  do: 'يفعل',
  does: 'يفعل',
  did: 'فعل',
  will: 'سوف',
  would: 'سوف',
  can: 'يمكن',
  could: 'يمكن',
  may: 'قد',
  might: 'ربما',
  must: 'يجب',
  should: 'ينبغي',
  shall: 'سوف',
  and: 'و',
  or: 'أو',
  but: 'لكن',
  if: 'إذا',
  when: 'عندما',
  where: 'حيث',
  while: 'بينما',
  because: 'لأن',
  since: 'منذ',
  so: 'لذلك',
  then: 'ثم',
  than: 'من',
  that: 'أن',
  which: 'الذي',
  who: 'من',
  what: 'ما',
  how: 'كيف',
  why: 'لماذا',
  this: 'هذا',
  these: 'هذه',
  those: 'تلك',
  it: 'هو',
  its: 'له',
  they: 'هم',
  their: 'لهم',
  we: 'نحن',
  our: 'لنا',
  you: 'أنت',
  your: 'لك',
  in: 'في',
  on: 'على',
  at: 'عند',
  to: 'إلى',
  from: 'من',
  of: 'من',
  for: 'لـ',
  with: 'مع',
  without: 'بدون',
  by: 'بواسطة',
  about: 'حول',
  between: 'بين',
  among: 'بين',
  across: 'عبر',
  through: 'خلال',
  into: 'إلى داخل',
  over: 'فوق',
  under: 'تحت',
  after: 'بعد',
  before: 'قبل',
  during: 'أثناء',
  only: 'فقط',
  also: 'أيضاً',
  very: 'جداً',
  more: 'أكثر',
  less_adv: 'أقل',
  always: 'دائماً',
  never: 'أبداً',
  often: 'غالباً',
  usually: 'عادةً',
  now: 'الآن',
  here: 'هنا',
  there: 'هناك',
  time: 'زمن',
  value_of: 'قيمة',
  number: 'عدد',
  data: 'بيانات',
  information: 'معلومات',
  energy_loss: 'فقد الطاقة',
  // General everyday
  study: 'مذاكرة',
  book: 'كتاب',
  note_n: 'ملاحظة',
  review: 'مراجعة',
  plan: 'خطة',
  task: 'مهمة',
  schedule: 'جدول',
  today: 'اليوم',
  tomorrow: 'غداً',
  week: 'أسبوع',
  month: 'شهر',
  year: 'سنة',
  day: 'يوم',
  hour: 'ساعة',
  minute: 'دقيقة',
  morning: 'صباح',
  evening: 'مساء',
  night: 'ليل',
  home: 'رئيسية',
  work_n: 'عمل',
  name: 'اسم',
  title: 'عنوان',
  text: 'نص',
  word: 'كلمة',
  sentence: 'جملة',
  paragraph: 'فقرة',
  language: 'لغة',
  arabic: 'عربي',
  english: 'إنجليزي',
  translate: 'ترجم',
  translation: 'ترجمة',
  hello: 'مرحباً',
  help: 'مساعدة',
  important_note: 'ملاحظة مهمة',
};

function normalizeArabicLookup(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeMemoryKey(src: string, to: 'ar' | 'en'): string {
  const cleaned = src.replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 600);
  return `${to}::${cleaned}`;
}

// Combine built-in academic dictionary with comprehensive scientific glossary
const MERGED_EN_TO_AR_PHRASES: ReadonlyArray<readonly [string, string]> = (() => {
  const seen = new Set<string>();
  const out: Array<readonly [string, string]> = [];
  for (const [en, ar] of [...EN_TO_AR_PHRASES, ...SCIENTIFIC_PHRASES]) {
    const k = en.toLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      out.push([en, ar] as const);
    }
  }
  return out;
})();

const MERGED_EN_TO_AR_WORDS: Record<string, string> = (() => {
  const out: Record<string, string> = { ...SCIENTIFIC_WORDS };
  for (const [en, ar] of Object.entries(EN_TO_AR_WORDS)) {
    out[en.toLowerCase()] = ar;
  }
  return out;
})();

// Build reverse AR -> EN maps once
const AR_TO_EN_PHRASES: ReadonlyArray<readonly [string, string]> = MERGED_EN_TO_AR_PHRASES.map(
  ([en, ar]) => [normalizeArabicLookup(ar.split('(')[0].trim()), en] as const
).filter(([ar]) => ar.includes(' ') && ar.length >= 4);

const AR_TO_EN_WORDS: Record<string, string> = (() => {
  const rev: Record<string, string> = {};
  for (const [en, ar] of Object.entries(MERGED_EN_TO_AR_WORDS)) {
    if (!ar || en.includes('_')) continue;
    const normAr = normalizeArabicLookup(ar.split('(')[0].trim());
    // Skip single-character mappings (e.g. و, لـ) so they never turn Arabic connectors into stray fragments
    if (!normAr || normAr.includes(' ') || normAr.length < 2) continue;
    if (!rev[normAr]) rev[normAr] = en;
  }
  return rev;
})();

const SORTED_EN_PHRASES = [...MERGED_EN_TO_AR_PHRASES].sort((a, b) => b[0].length - a[0].length);
const SORTED_AR_PHRASES = [...AR_TO_EN_PHRASES].sort((a, b) => b[0].length - a[0].length);

function readMemoryStore(): TranslationMemoryEntry[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(TRANSLATION_MEMORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is TranslationMemoryEntry =>
        Boolean(x) &&
        typeof x === 'object' &&
        typeof (x as TranslationMemoryEntry).src === 'string' &&
        ((x as TranslationMemoryEntry).to === 'ar' || (x as TranslationMemoryEntry).to === 'en') &&
        typeof (x as TranslationMemoryEntry).out === 'string'
    );
  } catch {
    return [];
  }
}

export function saveTranslationMemory(src: string, to: 'ar' | 'en', translatedText: string): void {
  const cleanSrc = src.trim();
  const cleanOut = translatedText.trim();
  if (!cleanSrc || !cleanOut) return;
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const key = normalizeMemoryKey(cleanSrc, to);
    const list = readMemoryStore().filter((e) => normalizeMemoryKey(e.src, e.to) !== key);
    list.unshift({ src: cleanSrc.slice(0, 1200), to, out: cleanOut.slice(0, 2400), ts: Date.now() });
    window.localStorage.setItem(
      TRANSLATION_MEMORY_STORAGE_KEY,
      JSON.stringify(list.slice(0, MAX_TM_ENTRIES))
    );
  } catch {
    // ignore storage quota errors
  }
}

export function lookupTranslationMemory(src: string, to: 'ar' | 'en'): string | null {
  const key = normalizeMemoryKey(src, to);
  if (!src.trim()) return null;
  const hit = readMemoryStore().find((e) => normalizeMemoryKey(e.src, e.to) === key);
  return hit?.out ?? null;
}

function lookupEnglishWord(word: string): string | undefined {
  const lower = word.toLowerCase();
  if (lower in MERGED_EN_TO_AR_WORDS) return MERGED_EN_TO_AR_WORDS[lower];
  // Simple English stemming fallbacks
  const candidates: string[] = [];
  if (lower.endsWith('ies') && lower.length > 4) candidates.push(`${lower.slice(0, -3)}y`);
  if (lower.endsWith('es') && lower.length > 3) candidates.push(lower.slice(0, -2));
  if (lower.endsWith('s') && lower.length > 3) candidates.push(lower.slice(0, -1));
  if (lower.endsWith('ied') && lower.length > 4) candidates.push(`${lower.slice(0, -3)}y`);
  if (lower.endsWith('ed') && lower.length > 4) {
    candidates.push(lower.slice(0, -2));
    candidates.push(lower.slice(0, -1));
  }
  if (lower.endsWith('ing') && lower.length > 5) {
    candidates.push(lower.slice(0, -3));
    candidates.push(`${lower.slice(0, -3)}e`);
  }
  if (lower.endsWith('ly') && lower.length > 4) candidates.push(lower.slice(0, -2));
  if (lower.endsWith('al') && lower.length > 5) candidates.push(lower.slice(0, -2));
  for (const c of candidates) {
    if (c in MERGED_EN_TO_AR_WORDS) return MERGED_EN_TO_AR_WORDS[c];
  }
  return undefined;
}

function translateLineEnToAr(line: string): { text: string; matched: number; total: number } {
  const placeholders: string[] = [];
  let working = line;

  for (const [enPhrase, arPhrase] of SORTED_EN_PHRASES) {
    const escaped = enPhrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
    if (regex.test(working)) {
      regex.lastIndex = 0;
      working = working.replace(regex, () => {
        const token = `\uE000${placeholders.length}\uE001`;
        placeholders.push(arPhrase);
        return token;
      });
    }
  }

  let matched = placeholders.length;
  let total = placeholders.length;

  working = working.replace(/[A-Za-z]+(?:'[A-Za-z]+)?/g, (word) => {
    total += 1;
    const hit = lookupEnglishWord(word);
    if (hit !== undefined) {
      matched += 1;
      return hit;
    }
    return word;
  });

  working = working.replace(/\uE000(\d+)\uE001/g, (_, idx) => placeholders[Number(idx)] ?? '');
  // Tidy spacing around dropped articles and Arabic conjunction "و"
  working = working.replace(/[ \t]{2,}/g, ' ').replace(/\s+([،.,;:?!])/g, '$1').trim();
  return { text: working, matched, total };
}

const ARABIC_WORD_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]+/g;

function lookupArabicWord(word: string): string | undefined {
  const norm = normalizeArabicLookup(word);
  if (!norm || norm.length < 2) return undefined;
  if (AR_TO_EN_WORDS[norm]) return AR_TO_EN_WORDS[norm];
  // Strip common Arabic clitic prefixes safely (require remaining stem >= 3 chars to avoid false hits)
  for (const prefix of ['وال', 'بال', 'لال', 'كال', 'فال', 'ال', 'و', 'ب', 'ل', 'ف', 'ك']) {
    if (norm.startsWith(prefix) && norm.length - prefix.length >= 3) {
      const stripped = norm.slice(prefix.length);
      if (AR_TO_EN_WORDS[stripped]) return AR_TO_EN_WORDS[stripped];
    }
  }
  // Allow 2-char stem only for definite article ال / وال / بال
  for (const prefix of ['وال', 'بال', 'ال']) {
    if (norm.startsWith(prefix) && norm.length - prefix.length === 2) {
      const stripped = norm.slice(prefix.length);
      if (AR_TO_EN_WORDS[stripped]) return AR_TO_EN_WORDS[stripped];
    }
  }
  return undefined;
}

const SORTED_AR_PHRASE_TOKENS = SORTED_AR_PHRASES.map(([arPhrase, enPhrase]) => ({
  tokens: arPhrase.split(' ').filter(Boolean),
  en: enPhrase,
})).filter((p) => p.tokens.length >= 2);

function translateLineArToEn(line: string): { text: string; matched: number; total: number } {
  // Tokenize line preserving original Arabic words, punctuation, numbers, and whitespace
  const parts: Array<{ raw: string; isArabic: boolean; norm: string }> = [];
  let lastIdx = 0;
  ARABIC_WORD_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ARABIC_WORD_REGEX.exec(line)) !== null) {
    if (match.index > lastIdx) {
      parts.push({ raw: line.slice(lastIdx, match.index), isArabic: false, norm: '' });
    }
    const rawWord = match[0];
    parts.push({ raw: rawWord, isArabic: true, norm: normalizeArabicLookup(rawWord) });
    lastIdx = match.index + rawWord.length;
  }
  if (lastIdx < line.length) {
    parts.push({ raw: line.slice(lastIdx), isArabic: false, norm: '' });
  }

  // Extract indices of Arabic words for strict word-boundary phrase matching (never slices inside words!)
  const arIndices: number[] = [];
  for (let i = 0; i < parts.length; i += 1) {
    if (parts[i].isArabic && parts[i].norm) {
      arIndices.push(i);
    }
  }

  const consumed = new Set<number>();
  const replacements = new Map<number, string>();
  let matched = 0;
  let total = 0;

  for (let pos = 0; pos < arIndices.length; ) {
    const startPartIdx = arIndices[pos];
    if (consumed.has(startPartIdx)) {
      pos += 1;
      continue;
    }

    let phraseMatched = false;
    for (const phrase of SORTED_AR_PHRASE_TOKENS) {
      const len = phrase.tokens.length;
      if (pos + len > arIndices.length) continue;

      let ok = true;
      for (let k = 0; k < len; k += 1) {
        const partIdx = arIndices[pos + k];
        if (consumed.has(partIdx) || parts[partIdx].norm !== phrase.tokens[k]) {
          ok = false;
          break;
        }
        // Only allow whitespace between consecutive tokens of a phrase
        if (k > 0) {
          const prevPartIdx = arIndices[pos + k - 1];
          for (let between = prevPartIdx + 1; between < partIdx; between += 1) {
            if (!/^\s+$/.test(parts[between].raw)) {
              ok = false;
              break;
            }
          }
          if (!ok) break;
        }
      }

      if (ok) {
        replacements.set(startPartIdx, phrase.en);
        consumed.add(startPartIdx);
        for (let k = 1; k < len; k += 1) {
          const pIdx = arIndices[pos + k];
          const prevIdx = arIndices[pos + k - 1];
          for (let between = prevIdx + 1; between <= pIdx; between += 1) {
            consumed.add(between);
            replacements.set(between, '');
          }
        }
        matched += 1;
        total += 1;
        pos += len;
        phraseMatched = true;
        break;
      }
    }

    if (!phraseMatched) {
      pos += 1;
    }
  }

  // Translate remaining single Arabic words; preserve ORIGINAL word intact when unmatched!
  for (const partIdx of arIndices) {
    if (consumed.has(partIdx)) continue;
    const part = parts[partIdx];
    total += 1;
    const hit = lookupArabicWord(part.raw);
    if (hit !== undefined) {
      replacements.set(partIdx, hit);
      matched += 1;
    } else {
      replacements.set(partIdx, part.raw);
    }
  }

  const rebuilt = parts
    .map((part, idx) => (replacements.has(idx) ? replacements.get(idx)! : part.raw))
    .join('')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([.,;:?!])/g, '$1')
    .trim();

  return { text: rebuilt, matched, total };
}

export function translateOfflineLocal(
  rawText: string,
  targetLang: 'ar' | 'en'
): OfflineTranslationResult {
  const text = rawText.trim();
  if (!text) {
    return {
      translatedText: '',
      provider: targetLang === 'en' ? 'Offline' : 'محلي (بدون نت)',
      source: 'dictionary',
      matchedRatio: 0,
    };
  }

  // 1) Check persistent Translation Memory first for full-quality cached translation
  const cached = lookupTranslationMemory(text, targetLang);
  if (cached) {
    return {
      translatedText: cached,
      provider: targetLang === 'en' ? 'Offline memory' : 'ذاكرة محلية',
      source: 'memory',
      matchedRatio: 1,
    };
  }

  // 2) Built-in bilingual phrase + word dictionary translation
  const lines = text.split(/\r?\n/);
  let totalMatched = 0;
  let totalTokens = 0;
  const translatedLines = lines.map((line) => {
    if (!line.trim()) return '';
    const res =
      targetLang === 'ar' ? translateLineEnToAr(line) : translateLineArToEn(line);
    totalMatched += res.matched;
    totalTokens += res.total;
    return res.text;
  });

  const matchedRatio = totalTokens > 0 ? totalMatched / totalTokens : 0;
  return {
    translatedText: translatedLines.join('\n').trim(),
    provider: targetLang === 'en' ? 'Limited glossary (offline)' : 'قاموس مصطلحات محدود (بدون نت)',
    source: 'dictionary',
    matchedRatio,
  };
}
