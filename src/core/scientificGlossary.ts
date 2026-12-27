/**
 * Comprehensive Bilingual Scientific Terminology Glossary (EN <-> AR)
 * Rigorously curated for Physics, Chemistry, Mathematics, Biology/Medicine,
 * Astronomy/Earth Science, Computer Science/Engineering, and Academic prose.
 *
 * Used by:
 * 1) Offline Translator (`offlineTranslator.ts`) for high-accuracy offline translation.
 * 2) AI Translation prompts (`unifiedAiService.ts` + `server/geminiProvider.ts`) to lock
 *    exact verified scientific terminology so translations never distort technical meaning.
 * 3) PDF Reader Glossary Strip to display verified scientific terms from any excerpt.
 */

export type GlossaryDomain =
  | 'physics'
  | 'chemistry'
  | 'math'
  | 'biology'
  | 'medicine'
  | 'astronomy'
  | 'cs'
  | 'engineering'
  | 'academic';

export interface GlossaryEntry {
  en: string;
  ar: string;
  domain: GlossaryDomain;
}

export const GLOSSARY_DOMAIN_LABELS: Record<GlossaryDomain, { ar: string; en: string }> = {
  physics: { ar: 'فيزياء', en: 'Physics' },
  chemistry: { ar: 'كيمياء', en: 'Chemistry' },
  math: { ar: 'رياضيات', en: 'Math' },
  biology: { ar: 'أحياء', en: 'Biology' },
  medicine: { ar: 'طب وصيدلة', en: 'Medicine' },
  astronomy: { ar: 'فلك وأرض', en: 'Astronomy & Earth' },
  cs: { ar: 'حاسوب وذكاء', en: 'CS & AI' },
  engineering: { ar: 'هندسة وإلكترونيات', en: 'Engineering' },
  academic: { ar: 'مصطلحات أكاديمية', en: 'Academic' },
};

export const SCIENTIFIC_GLOSSARY_ENTRIES: ReadonlyArray<GlossaryEntry> = [
  // ===== PHYSICS =====
  { en: 'newton first law', ar: 'قانون نيوتن الأول', domain: 'physics' },
  { en: 'newton second law', ar: 'قانون نيوتن الثاني', domain: 'physics' },
  { en: 'newton third law', ar: 'قانون نيوتن الثالث', domain: 'physics' },
  { en: 'law of universal gravitation', ar: 'قانون الجذب العام', domain: 'physics' },
  { en: 'conservation of momentum', ar: 'حفظ الزخم', domain: 'physics' },
  { en: 'conservation of angular momentum', ar: 'حفظ الزخم الزاوي', domain: 'physics' },
  { en: 'conservation of mechanical energy', ar: 'حفظ الطاقة الميكانيكية', domain: 'physics' },
  { en: 'work-energy theorem', ar: 'مبرهنة الشغل والطاقة', domain: 'physics' },
  { en: 'simple harmonic motion', ar: 'الحركة التوافقية البسيطة', domain: 'physics' },
  { en: 'centripetal acceleration', ar: 'التسارع المركزي', domain: 'physics' },
  { en: 'centripetal force', ar: 'القوة المركزية', domain: 'physics' },
  { en: 'centrifugal force', ar: 'القوة الطاردة المركزية', domain: 'physics' },
  { en: 'gravitational field', ar: 'مجال الجاذبية', domain: 'physics' },
  { en: 'gravitational potential energy', ar: 'طاقة الوضع الثقالية', domain: 'physics' },
  { en: 'elastic potential energy', ar: 'طاقة الوضع المرونية', domain: 'physics' },
  { en: 'escape velocity', ar: 'سرعة الإفلات', domain: 'physics' },
  { en: 'terminal velocity', ar: 'السرعة الحدية', domain: 'physics' },
  { en: 'angular acceleration', ar: 'التسارع الزاوي', domain: 'physics' },
  { en: 'moment of inertia', ar: 'عزم القصور الذاتي', domain: 'physics' },
  { en: 'center of mass', ar: 'مركز الكتلة', domain: 'physics' },
  { en: 'static friction', ar: 'الاحتكاك السكوني', domain: 'physics' },
  { en: 'kinetic friction', ar: 'الاحتكاك الحركي', domain: 'physics' },
  { en: 'coefficient of friction', ar: 'معامل الاحتكاك', domain: 'physics' },
  { en: 'normal force', ar: 'القوة العمودية', domain: 'physics' },
  { en: 'net force', ar: 'القوة المحصلة', domain: 'physics' },
  { en: 'free body diagram', ar: 'مخطط الجسم الحر', domain: 'physics' },
  { en: 'elastic collision', ar: 'تصادم مرن', domain: 'physics' },
  { en: 'inelastic collision', ar: 'تصادم غير مرن', domain: 'physics' },
  { en: 'linear momentum', ar: 'الزخم الخطي', domain: 'physics' },
  { en: 'ideal gas law', ar: 'قانون الغاز المثالي', domain: 'physics' },
  { en: 'specific heat capacity', ar: 'السعة الحرارية النوعية', domain: 'physics' },
  { en: 'latent heat', ar: 'الحرارة الكامنة', domain: 'physics' },
  { en: 'thermal equilibrium', ar: 'الاتزان الحراري', domain: 'physics' },
  { en: 'thermal conductivity', ar: 'الموصلية الحرارية', domain: 'physics' },
  { en: 'thermal expansion', ar: 'التمدد الحراري', domain: 'physics' },
  { en: 'heat engine', ar: 'محرك حراري', domain: 'physics' },
  { en: 'heat transfer', ar: 'انتقال الحرارة', domain: 'physics' },
  { en: 'buoyant force', ar: 'قوة الطفو', domain: 'physics' },
  { en: 'hydrostatic pressure', ar: 'الضغط الهيدروستاتيكي', domain: 'physics' },
  { en: 'fluid dynamics', ar: 'ديناميكا الموائع', domain: 'physics' },
  { en: 'laminar flow', ar: 'جريان صفائحي', domain: 'physics' },
  { en: 'turbulent flow', ar: 'جريان مضطرب', domain: 'physics' },
  { en: 'surface tension', ar: 'التوتر السطحي', domain: 'physics' },
  { en: 'viscosity', ar: 'اللزوجة', domain: 'physics' },
  { en: 'electromagnetic induction', ar: 'الحث الكهرومغناطيسي', domain: 'physics' },
  { en: 'electromagnetic spectrum', ar: 'الطيف الكهرومغناطيسي', domain: 'physics' },
  { en: 'magnetic flux', ar: 'التدفق المغناطيسي', domain: 'physics' },
  { en: 'electric flux', ar: 'التدفق الكهربائي', domain: 'physics' },
  { en: 'electric potential', ar: 'الجهد الكهربائي', domain: 'physics' },
  { en: 'electrostatic force', ar: 'القوة الكهروستاتيكية', domain: 'physics' },
  { en: 'lorentz force', ar: 'قوة لورنتز', domain: 'physics' },
  { en: 'coulomb law', ar: 'قانون كولوم', domain: 'physics' },
  { en: "coulomb's law", ar: 'قانون كولوم', domain: 'physics' },
  { en: 'faraday law', ar: 'قانون فاراداي', domain: 'physics' },
  { en: "faraday's law", ar: 'قانون فاراداي', domain: 'physics' },
  { en: 'lenz law', ar: 'قانون لنز', domain: 'physics' },
  { en: 'gauss law', ar: 'قانون غاوس', domain: 'physics' },
  { en: 'total internal reflection', ar: 'الانعكاس الكلي الداخلي', domain: 'physics' },
  { en: 'critical angle', ar: 'الزاوية الحرجة', domain: 'physics' },
  { en: 'refractive index', ar: 'معامل الانكسار', domain: 'physics' },
  { en: 'index of refraction', ar: 'معامل الانكسار', domain: 'physics' },
  { en: 'focal length', ar: 'البعد البؤري', domain: 'physics' },
  { en: 'convex lens', ar: 'عدسة محدبة', domain: 'physics' },
  { en: 'concave lens', ar: 'عدسة مقعرة', domain: 'physics' },
  { en: 'double slit experiment', ar: 'تجربة الشق المزدوج', domain: 'physics' },
  { en: 'constructive interference', ar: 'تداخل بنّاء', domain: 'physics' },
  { en: 'destructive interference', ar: 'تداخل هدّام', domain: 'physics' },
  { en: 'doppler effect', ar: 'تأثير دوبلر', domain: 'physics' },
  { en: 'standing wave', ar: 'موجة موقوفة', domain: 'physics' },
  { en: 'speed of light', ar: 'سرعة الضوء', domain: 'physics' },
  { en: 'speed of sound', ar: 'سرعة الصوت', domain: 'physics' },
  { en: 'photoelectric effect', ar: 'التأثير الكهروضوئي', domain: 'physics' },
  { en: 'work function', ar: 'دالة الشغل', domain: 'physics' },
  { en: 'quantum mechanics', ar: 'ميكانيكا الكم', domain: 'physics' },
  { en: 'quantum entanglement', ar: 'التشابك الكمي', domain: 'physics' },
  { en: 'uncertainty principle', ar: 'مبدأ عدم اليقين', domain: 'physics' },
  { en: 'wave-particle duality', ar: 'ازدواجية الموجة والجسيم', domain: 'physics' },
  { en: 'special relativity', ar: 'النسبية الخاصة', domain: 'physics' },
  { en: 'general relativity', ar: 'النسبية العامة', domain: 'physics' },
  { en: 'time dilation', ar: 'تمدد الزمن', domain: 'physics' },
  { en: 'length contraction', ar: 'انكماش الطول', domain: 'physics' },
  { en: 'nuclear fission', ar: 'الانشطار النووي', domain: 'physics' },
  { en: 'nuclear fusion', ar: 'الاندماج النووي', domain: 'physics' },
  { en: 'radioactive decay', ar: 'الاضمحلال الإشعاعي', domain: 'physics' },
  { en: 'half-life', ar: 'عمر النصف', domain: 'physics' },
  { en: 'binding energy', ar: 'طاقة الترابط النووي', domain: 'physics' },
  { en: 'mass defect', ar: 'نقص الكتلة', domain: 'physics' },
  { en: 'inertia', ar: 'القصور الذاتي', domain: 'physics' },
  { en: 'momentum', ar: 'الزخم', domain: 'physics' },
  { en: 'impulse', ar: 'الدفع', domain: 'physics' },
  { en: 'torque', ar: 'عزم الدوران', domain: 'physics' },
  { en: 'friction', ar: 'الاحتكاك', domain: 'physics' },
  { en: 'buoyancy', ar: 'الطفو', domain: 'physics' },
  { en: 'pressure', ar: 'الضغط', domain: 'physics' },
  { en: 'entropy', ar: 'الإنتروبيا', domain: 'physics' },
  { en: 'enthalpy', ar: 'الإنثالبي', domain: 'physics' },
  { en: 'thermodynamics', ar: 'الديناميكا الحرارية', domain: 'physics' },
  { en: 'wavelength', ar: 'الطول الموجي', domain: 'physics' },
  { en: 'frequency', ar: 'التردد', domain: 'physics' },
  { en: 'amplitude', ar: 'السعة', domain: 'physics' },
  { en: 'resonance', ar: 'الرنين', domain: 'physics' },
  { en: 'refraction', ar: 'الانكسار', domain: 'physics' },
  { en: 'reflection', ar: 'الانعكاس', domain: 'physics' },
  { en: 'diffraction', ar: 'الحيود', domain: 'physics' },
  { en: 'interference', ar: 'التداخل', domain: 'physics' },
  { en: 'polarization', ar: 'الاستقطاب', domain: 'physics' },
  { en: 'photon', ar: 'فوتون', domain: 'physics' },
  { en: 'proton', ar: 'بروتون', domain: 'physics' },
  { en: 'neutron', ar: 'نيوترون', domain: 'physics' },
  { en: 'electron', ar: 'إلكترون', domain: 'physics' },
  { en: 'nucleus', ar: 'نواة', domain: 'physics' },
  { en: 'radiation', ar: 'إشعاع', domain: 'physics' },
  { en: 'superconductor', ar: 'موصل فائق', domain: 'physics' },
  { en: 'velocity', ar: 'السرعة المتجهة', domain: 'physics' },
  { en: 'acceleration', ar: 'التسارع', domain: 'physics' },
  { en: 'displacement', ar: 'الإزاحة', domain: 'physics' },
  { en: 'equilibrium', ar: 'الاتزان', domain: 'physics' },
  { en: 'elasticity', ar: 'المرونة', domain: 'physics' },
  { en: 'density', ar: 'الكثافة', domain: 'physics' },
  { en: 'gravity', ar: 'الجاذبية', domain: 'physics' },
  { en: 'oscillation', ar: 'اهتزاز', domain: 'physics' },
  { en: 'pendulum', ar: 'بندول', domain: 'physics' },

  // ===== CHEMISTRY =====
  { en: 'periodic table', ar: 'الجدول الدوري', domain: 'chemistry' },
  { en: 'atomic number', ar: 'العدد الذري', domain: 'chemistry' },
  { en: 'atomic mass', ar: 'الكتلة الذرية', domain: 'chemistry' },
  { en: 'mass number', ar: 'العدد الكتلي', domain: 'chemistry' },
  { en: 'molar mass', ar: 'الكتلة المولية', domain: 'chemistry' },
  { en: 'avogadro number', ar: 'عدد أفوجادرو', domain: 'chemistry' },
  { en: 'electron configuration', ar: 'التوزيع الإلكتروني', domain: 'chemistry' },
  { en: 'valence electrons', ar: 'إلكترونات التكافؤ', domain: 'chemistry' },
  { en: 'ionization energy', ar: 'طاقة التأين', domain: 'chemistry' },
  { en: 'electron affinity', ar: 'الألفة الإلكترونية', domain: 'chemistry' },
  { en: 'atomic radius', ar: 'نصف القطر الذري', domain: 'chemistry' },
  { en: 'chemical bond', ar: 'رابطة كيميائية', domain: 'chemistry' },
  { en: 'ionic bond', ar: 'رابطة أيونية', domain: 'chemistry' },
  { en: 'covalent bond', ar: 'رابطة تساهمية', domain: 'chemistry' },
  { en: 'metallic bond', ar: 'رابطة فلزية', domain: 'chemistry' },
  { en: 'hydrogen bond', ar: 'رابطة هيدروجينية', domain: 'chemistry' },
  { en: 'hydrogen bonding', ar: 'ترابط هيدروجيني', domain: 'chemistry' },
  { en: 'polar molecule', ar: 'جزيء قطبي', domain: 'chemistry' },
  { en: 'nonpolar molecule', ar: 'جزيء غير قطبي', domain: 'chemistry' },
  { en: 'dipole moment', ar: 'عزم ثنائي القطب', domain: 'chemistry' },
  { en: 'intermolecular forces', ar: 'القوى بين الجزيئية', domain: 'chemistry' },
  { en: 'van der waals', ar: 'قوى فان دير فالس', domain: 'chemistry' },
  { en: 'limiting reactant', ar: 'المتفاعل المحدد', domain: 'chemistry' },
  { en: 'excess reactant', ar: 'المتفاعل الفائض', domain: 'chemistry' },
  { en: 'theoretical yield', ar: 'المردود النظري', domain: 'chemistry' },
  { en: 'percent yield', ar: 'المردود المئوي', domain: 'chemistry' },
  { en: 'empirical formula', ar: 'الصيغة الأولية', domain: 'chemistry' },
  { en: 'molecular formula', ar: 'الصيغة الجزيئية', domain: 'chemistry' },
  { en: 'chemical equilibrium', ar: 'الاتزان الكيميائي', domain: 'chemistry' },
  { en: 'equilibrium constant', ar: 'ثابت الاتزان', domain: 'chemistry' },
  { en: 'le chatelier principle', ar: 'مبدأ لوشاتيليه', domain: 'chemistry' },
  { en: 'activation energy', ar: 'طاقة التنشيط', domain: 'chemistry' },
  { en: 'reaction rate', ar: 'معدل التفاعل', domain: 'chemistry' },
  { en: 'rate law', ar: 'قانون سرعة التفاعل', domain: 'chemistry' },
  { en: 'gibbs free energy', ar: 'طاقة غيبس الحرة', domain: 'chemistry' },
  { en: 'exothermic reaction', ar: 'تفاعل طارد للحرارة', domain: 'chemistry' },
  { en: 'endothermic reaction', ar: 'تفاعل ماص للحرارة', domain: 'chemistry' },
  { en: 'acid-base titration', ar: 'معايرة حمض وقاعدة', domain: 'chemistry' },
  { en: 'buffer solution', ar: 'محلول منظم', domain: 'chemistry' },
  { en: 'equivalence point', ar: 'نقطة التكافؤ', domain: 'chemistry' },
  { en: 'strong acid', ar: 'حمض قوي', domain: 'chemistry' },
  { en: 'weak acid', ar: 'حمض ضعيف', domain: 'chemistry' },
  { en: 'conjugate base', ar: 'قاعدة مرافقة', domain: 'chemistry' },
  { en: 'conjugate acid', ar: 'حمض مرافق', domain: 'chemistry' },
  { en: 'oxidation state', ar: 'عدد التأكسد', domain: 'chemistry' },
  { en: 'oxidation number', ar: 'عدد التأكسد', domain: 'chemistry' },
  { en: 'oxidizing agent', ar: 'عامل مؤكسد', domain: 'chemistry' },
  { en: 'reducing agent', ar: 'عامل مختزل', domain: 'chemistry' },
  { en: 'galvanic cell', ar: 'خلية جلفانية', domain: 'chemistry' },
  { en: 'electrolytic cell', ar: 'خلية تحليل كهربائي', domain: 'chemistry' },
  { en: 'standard electrode potential', ar: 'جهد القطب القياسي', domain: 'chemistry' },
  { en: 'functional group', ar: 'مجموعة وظيفية', domain: 'chemistry' },
  { en: 'carboxylic acid', ar: 'حمض كربوكسيلي', domain: 'chemistry' },
  { en: 'alkali metal', ar: 'فلز قلوي', domain: 'chemistry' },
  { en: 'noble gas', ar: 'غاز نبيل', domain: 'chemistry' },
  { en: 'transition metal', ar: 'فلز انتقالي', domain: 'chemistry' },
  { en: 'electronegativity', ar: 'السالبية الكهربائية', domain: 'chemistry' },
  { en: 'stoichiometry', ar: 'القياس الكيميائي', domain: 'chemistry' },
  { en: 'molarity', ar: 'المولارية', domain: 'chemistry' },
  { en: 'molality', ar: 'المولالية', domain: 'chemistry' },
  { en: 'solubility', ar: 'الذائبية', domain: 'chemistry' },
  { en: 'precipitate', ar: 'راسب', domain: 'chemistry' },
  { en: 'solute', ar: 'مذاب', domain: 'chemistry' },
  { en: 'solvent', ar: 'مذيب', domain: 'chemistry' },
  { en: 'solution', ar: 'محلول', domain: 'chemistry' },
  { en: 'concentration', ar: 'التركيز', domain: 'chemistry' },
  { en: 'dilution', ar: 'التخفيف', domain: 'chemistry' },
  { en: 'catalyst', ar: 'عامل حفاز', domain: 'chemistry' },
  { en: 'oxidation', ar: 'أكسدة', domain: 'chemistry' },
  { en: 'reduction', ar: 'اختزال', domain: 'chemistry' },
  { en: 'electrolysis', ar: 'تحليل كهربائي', domain: 'chemistry' },
  { en: 'electrolyte', ar: 'إلكتروليت', domain: 'chemistry' },
  { en: 'cathode', ar: 'مهبط (كاثود)', domain: 'chemistry' },
  { en: 'anode', ar: 'مصعد (أنود)', domain: 'chemistry' },
  { en: 'titration', ar: 'معايرة', domain: 'chemistry' },
  { en: 'indicator', ar: 'كاشف', domain: 'chemistry' },
  { en: 'isotope', ar: 'نظير', domain: 'chemistry' },
  { en: 'isomer', ar: 'متماكب', domain: 'chemistry' },
  { en: 'polymer', ar: 'بوليمر', domain: 'chemistry' },
  { en: 'monomer', ar: 'مونومر', domain: 'chemistry' },
  { en: 'hybridization', ar: 'التهجين', domain: 'chemistry' },
  { en: 'chromatography', ar: 'الكروماتوغرافيا', domain: 'chemistry' },
  { en: 'spectrophotometry', ar: 'المطيافية الضوئية', domain: 'chemistry' },
  { en: 'distillation', ar: 'التقطير', domain: 'chemistry' },
  { en: 'filtration', ar: 'الترشيح', domain: 'chemistry' },
  { en: 'sublimation', ar: 'التسامي', domain: 'chemistry' },
  { en: 'evaporation', ar: 'التبخر', domain: 'chemistry' },
  { en: 'condensation', ar: 'التكثف', domain: 'chemistry' },
  { en: 'molecule', ar: 'جزيء', domain: 'chemistry' },
  { en: 'compound', ar: 'مركب', domain: 'chemistry' },
  { en: 'mixture', ar: 'مخلوط', domain: 'chemistry' },
  { en: 'alloy', ar: 'سبيكة', domain: 'chemistry' },
  { en: 'alkane', ar: 'ألكان', domain: 'chemistry' },
  { en: 'alkene', ar: 'ألكين', domain: 'chemistry' },
  { en: 'alkyne', ar: 'ألكاين', domain: 'chemistry' },
  { en: 'aldehyde', ar: 'ألدهيد', domain: 'chemistry' },
  { en: 'ketone', ar: 'كيتون', domain: 'chemistry' },
  { en: 'ester', ar: 'إستر', domain: 'chemistry' },
  { en: 'amine', ar: 'أمين', domain: 'chemistry' },
  { en: 'amide', ar: 'أميد', domain: 'chemistry' },
  { en: 'corrosion', ar: 'تآكل', domain: 'chemistry' },
  { en: 'combustion', ar: 'احتراق', domain: 'chemistry' },
  { en: 'neutralization', ar: 'معادلة (تعادل)', domain: 'chemistry' },
  { en: 'hydrolysis', ar: 'تميه (تحلل مائي)', domain: 'chemistry' },

  // ===== MATHEMATICS =====
  { en: 'quadratic equation', ar: 'معادلة تربيعية', domain: 'math' },
  { en: 'quadratic formula', ar: 'القانون العام للمعادلة التربيعية', domain: 'math' },
  { en: 'linear equation', ar: 'معادلة خطية', domain: 'math' },
  { en: 'differential equation', ar: 'معادلة تفاضلية', domain: 'math' },
  { en: 'partial differential equation', ar: 'معادلة تفاضلية جزئية', domain: 'math' },
  { en: 'partial derivative', ar: 'مشتقة جزئية', domain: 'math' },
  { en: 'second derivative', ar: 'المشتقة الثانية', domain: 'math' },
  { en: 'chain rule', ar: 'قاعدة السلسلة', domain: 'math' },
  { en: 'product rule', ar: 'قاعدة الضرب', domain: 'math' },
  { en: 'quotient rule', ar: 'قاعدة القسمة', domain: 'math' },
  { en: 'integration by parts', ar: 'التكامل بالأجزاء', domain: 'math' },
  { en: 'definite integral', ar: 'تكامل محدود', domain: 'math' },
  { en: 'indefinite integral', ar: 'تكامل غير محدود', domain: 'math' },
  { en: 'fundamental theorem of calculus', ar: 'المبرهنة الأساسية للتفاضل والتكامل', domain: 'math' },
  { en: 'taylor series', ar: 'متسلسلة تايلور', domain: 'math' },
  { en: 'fourier transform', ar: 'تحويل فورييه', domain: 'math' },
  { en: 'laplace transform', ar: 'تحويل لابلاس', domain: 'math' },
  { en: 'arithmetic sequence', ar: 'متتالية حسابية', domain: 'math' },
  { en: 'geometric sequence', ar: 'متتالية هندسية', domain: 'math' },
  { en: 'geometric series', ar: 'متسلسلة هندسية', domain: 'math' },
  { en: 'normal distribution', ar: 'التوزيع الطبيعي', domain: 'math' },
  { en: 'binomial distribution', ar: 'توزيع ذي الحدين', domain: 'math' },
  { en: 'poisson distribution', ar: 'توزيع بواسون', domain: 'math' },
  { en: 'conditional probability', ar: 'الاحتمال الشرطي', domain: 'math' },
  { en: 'bayes theorem', ar: 'مبرهنة بايز', domain: 'math' },
  { en: 'standard deviation', ar: 'الانحراف المعياري', domain: 'math' },
  { en: 'confidence interval', ar: 'فترة الثقة', domain: 'math' },
  { en: 'hypothesis testing', ar: 'اختبار الفرضيات', domain: 'math' },
  { en: 'null hypothesis', ar: 'الفرضية الصفرية', domain: 'math' },
  { en: 'correlation coefficient', ar: 'معامل الارتباط', domain: 'math' },
  { en: 'linear regression', ar: 'الانحدار الخطي', domain: 'math' },
  { en: 'random variable', ar: 'متغير عشوائي', domain: 'math' },
  { en: 'expected value', ar: 'القيمة المتوقعة', domain: 'math' },
  { en: 'dot product', ar: 'الضرب النقطي', domain: 'math' },
  { en: 'cross product', ar: 'الضرب الاتجاهي', domain: 'math' },
  { en: 'inverse matrix', ar: 'المصفوفة المعكوسة', domain: 'math' },
  { en: 'identity matrix', ar: 'مصفوفة الوحدة', domain: 'math' },
  { en: 'complex number', ar: 'عدد مركب', domain: 'math' },
  { en: 'imaginary unit', ar: 'الوحدة التخيلية', domain: 'math' },
  { en: 'pythagorean theorem', ar: 'مبرهنة فيثاغورس', domain: 'math' },
  { en: 'law of cosines', ar: 'قانون جيب التمام', domain: 'math' },
  { en: 'law of sines', ar: 'قانون الجيب', domain: 'math' },
  { en: 'prime number', ar: 'عدد أولي', domain: 'math' },
  { en: 'greatest common divisor', ar: 'القاسم المشترك الأكبر', domain: 'math' },
  { en: 'least common multiple', ar: 'المضاعف المشترك الأصغر', domain: 'math' },
  { en: 'local maximum', ar: 'قيمة عظمى محلية', domain: 'math' },
  { en: 'local minimum', ar: 'قيمة صغرى محلية', domain: 'math' },
  { en: 'inflection point', ar: 'نقطة انقلاب', domain: 'math' },
  { en: 'critical point', ar: 'نقطة حرجة', domain: 'math' },
  { en: 'asymptote', ar: 'خط مقارب', domain: 'math' },
  { en: 'discriminant', ar: 'المميز', domain: 'math' },
  { en: 'polynomial', ar: 'كثيرة حدود', domain: 'math' },
  { en: 'logarithm', ar: 'لوغاريتم', domain: 'math' },
  { en: 'derivative', ar: 'مشتقة', domain: 'math' },
  { en: 'integral', ar: 'تكامل', domain: 'math' },
  { en: 'matrix', ar: 'مصفوفة', domain: 'math' },
  { en: 'matrices', ar: 'مصفوفات', domain: 'math' },
  { en: 'determinant', ar: 'محدد', domain: 'math' },
  { en: 'eigenvalue', ar: 'قيمة ذاتية', domain: 'math' },
  { en: 'eigenvector', ar: 'متجه ذاتي', domain: 'math' },
  { en: 'variance', ar: 'التباين', domain: 'math' },
  { en: 'permutation', ar: 'تباديل', domain: 'math' },
  { en: 'combination', ar: 'توافيق', domain: 'math' },
  { en: 'factorial', ar: 'مضروب', domain: 'math' },
  { en: 'convergence', ar: 'التقارب', domain: 'math' },
  { en: 'divergence', ar: 'التباعد', domain: 'math' },
  { en: 'continuity', ar: 'الاستمرارية', domain: 'math' },
  { en: 'domain', ar: 'المجال', domain: 'math' },
  { en: 'theorem', ar: 'مبرهنة', domain: 'math' },
  { en: 'proof', ar: 'برهان', domain: 'math' },
  { en: 'axiom', ar: 'مسلّمة', domain: 'math' },
  { en: 'corollary', ar: 'نتيجة مبرهنة', domain: 'math' },
  { en: 'parabola', ar: 'قطع مكافئ', domain: 'math' },
  { en: 'ellipse', ar: 'قطع ناقص', domain: 'math' },
  { en: 'hyperbola', ar: 'قطع زائد', domain: 'math' },
  { en: 'tangent', ar: 'مماس', domain: 'math' },
  { en: 'slope', ar: 'الميل', domain: 'math' },
  { en: 'vector', ar: 'متجه', domain: 'math' },
  { en: 'scalar', ar: 'كمية قياسية', domain: 'math' },
  { en: 'orthogonality', ar: 'التعامد', domain: 'math' },

  // ===== BIOLOGY & MEDICINE =====
  { en: 'cell membrane', ar: 'الغشاء الخلوي (البلازمي)', domain: 'biology' },
  { en: 'plasma membrane', ar: 'الغشاء البلازمي', domain: 'biology' },
  { en: 'endoplasmic reticulum', ar: 'الشبكة الإندوبلازمية', domain: 'biology' },
  { en: 'golgi apparatus', ar: 'جهاز غولجي', domain: 'biology' },
  { en: 'active transport', ar: 'النقل النشط', domain: 'biology' },
  { en: 'passive transport', ar: 'النقل السلبي', domain: 'biology' },
  { en: 'facilitated diffusion', ar: 'الانتشار الميسّر', domain: 'biology' },
  { en: 'cellular respiration', ar: 'التنفس الخلوي', domain: 'biology' },
  { en: 'electron transport chain', ar: 'سلسلة نقل الإلكترون', domain: 'biology' },
  { en: 'citric acid cycle', ar: 'دورة حمض الستريك', domain: 'biology' },
  { en: 'krebs cycle', ar: 'دورة كريبس', domain: 'biology' },
  { en: 'gene expression', ar: 'التعبير الجيني', domain: 'biology' },
  { en: 'protein synthesis', ar: 'تخليق البروتين', domain: 'biology' },
  { en: 'dna replication', ar: 'تضاعف الحمض النووي', domain: 'biology' },
  { en: 'messenger rna', ar: 'الحمض النووي الريبوزي الرسول', domain: 'biology' },
  { en: 'double helix', ar: 'اللولب المزدوج', domain: 'biology' },
  { en: 'amino acid', ar: 'حمض أميني', domain: 'biology' },
  { en: 'amino acids', ar: 'أحماض أمينية', domain: 'biology' },
  { en: 'nucleic acid', ar: 'حمض نووي', domain: 'biology' },
  { en: 'natural selection', ar: 'الانتقاء الطبيعي', domain: 'biology' },
  { en: 'cell cycle', ar: 'دورة الخلية', domain: 'biology' },
  { en: 'stem cell', ar: 'خلية جذعية', domain: 'biology' },
  { en: 'stem cells', ar: 'خلايا جذعية', domain: 'biology' },
  { en: 'immune system', ar: 'الجهاز المناعي', domain: 'biology' },
  { en: 'innate immunity', ar: 'المناعة الفطرية', domain: 'biology' },
  { en: 'adaptive immunity', ar: 'المناعة المكتسبة', domain: 'biology' },
  { en: 'red blood cell', ar: 'كرية دم حمراء', domain: 'biology' },
  { en: 'white blood cell', ar: 'كرية دم بيضاء', domain: 'biology' },
  { en: 'central nervous system', ar: 'الجهاز العصبي المركزي', domain: 'medicine' },
  { en: 'peripheral nervous system', ar: 'الجهاز العصبي المحيطي', domain: 'medicine' },
  { en: 'action potential', ar: 'جهد الفعل', domain: 'medicine' },
  { en: 'blood pressure', ar: 'ضغط الدم', domain: 'medicine' },
  { en: 'cardiac output', ar: 'النتاج القلبي', domain: 'medicine' },
  { en: 'heart rate', ar: 'معدل ضربات القلب', domain: 'medicine' },
  { en: 'stroke volume', ar: 'حجم الضربة', domain: 'medicine' },
  { en: 'gas exchange', ar: 'تبادل الغازات', domain: 'medicine' },
  { en: 'glomerular filtration rate', ar: 'معدل الترشيح الكبيبي', domain: 'medicine' },
  { en: 'antibiotic resistance', ar: 'مقاومة المضادات الحيوية', domain: 'medicine' },
  { en: 'side effect', ar: 'أثر جانبي', domain: 'medicine' },
  { en: 'side effects', ar: 'آثار جانبية', domain: 'medicine' },
  { en: 'adverse reaction', ar: 'تفاعل دوائي ضار', domain: 'medicine' },
  { en: 'clinical trial', ar: 'تجربة سريرية', domain: 'medicine' },
  { en: 'first pass metabolism', ar: 'الأيض الأولي الكبدي', domain: 'medicine' },
  { en: 'bioavailability', ar: 'التوافر الحيوي', domain: 'medicine' },
  { en: 'pharmacokinetics', ar: 'الحركية الدوائية', domain: 'medicine' },
  { en: 'pharmacodynamics', ar: 'الديناميكية الدوائية', domain: 'medicine' },
  { en: 'half life', ar: 'عمر النصف', domain: 'medicine' },
  { en: 'therapeutic index', ar: 'المؤشر العلاجي', domain: 'medicine' },
  { en: 'mitochondria', ar: 'الميتوكوندريا (المتقدرات)', domain: 'biology' },
  { en: 'mitochondrion', ar: 'الميتوكوندريون', domain: 'biology' },
  { en: 'ribosome', ar: 'ريبوسوم', domain: 'biology' },
  { en: 'ribosomes', ar: 'ريبوسومات', domain: 'biology' },
  { en: 'lysosome', ar: 'ليسوسوم', domain: 'biology' },
  { en: 'chloroplast', ar: 'بلاستيدة خضراء', domain: 'biology' },
  { en: 'photosynthesis', ar: 'التمثيل الضوئي', domain: 'biology' },
  { en: 'glycolysis', ar: 'التحلل السكري', domain: 'biology' },
  { en: 'osmosis', ar: 'الأسموزية (التناضح)', domain: 'biology' },
  { en: 'diffusion', ar: 'الانتشار', domain: 'biology' },
  { en: 'mitosis', ar: 'الانقسام المتساوي', domain: 'biology' },
  { en: 'meiosis', ar: 'الانقسام المنصف', domain: 'biology' },
  { en: 'apoptosis', ar: 'موت الخلية المبرمج', domain: 'biology' },
  { en: 'homeostasis', ar: 'الاستتباب (الاتزان الداخلي)', domain: 'biology' },
  { en: 'metabolism', ar: 'الأيض', domain: 'biology' },
  { en: 'enzyme', ar: 'إنزيم', domain: 'biology' },
  { en: 'enzymes', ar: 'إنزيمات', domain: 'biology' },
  { en: 'substrate', ar: 'مادة هدف (ركيزة)', domain: 'biology' },
  { en: 'chromosome', ar: 'كروموسوم (صبغي)', domain: 'biology' },
  { en: 'chromosomes', ar: 'كروموسومات (صبغيات)', domain: 'biology' },
  { en: 'allele', ar: 'أليل', domain: 'biology' },
  { en: 'mutation', ar: 'طفرة', domain: 'biology' },
  { en: 'transcription', ar: 'النسخ', domain: 'biology' },
  { en: 'antibody', ar: 'جسم مضاد', domain: 'medicine' },
  { en: 'antibodies', ar: 'أجسام مضادة', domain: 'medicine' },
  { en: 'antigen', ar: 'مستضد', domain: 'medicine' },
  { en: 'vaccine', ar: 'لقاح', domain: 'medicine' },
  { en: 'pathogen', ar: 'مُمْرِض', domain: 'medicine' },
  { en: 'bacteria', ar: 'بكتيريا', domain: 'biology' },
  { en: 'virus', ar: 'فيروس', domain: 'biology' },
  { en: 'inflammation', ar: 'التهاب', domain: 'medicine' },
  { en: 'infection', ar: 'عدوى', domain: 'medicine' },
  { en: 'diagnosis', ar: 'تشخيص', domain: 'medicine' },
  { en: 'prognosis', ar: 'مآل المرض', domain: 'medicine' },
  { en: 'symptom', ar: 'عَرَض', domain: 'medicine' },
  { en: 'symptoms', ar: 'أعراض', domain: 'medicine' },
  { en: 'hypertension', ar: 'ارتفاع ضغط الدم', domain: 'medicine' },
  { en: 'diabetes', ar: 'داء السكري', domain: 'medicine' },
  { en: 'anemia', ar: 'فقر الدم', domain: 'medicine' },
  { en: 'ischemia', ar: 'نقص التروية', domain: 'medicine' },
  { en: 'edema', ar: 'وذمة', domain: 'medicine' },
  { en: 'hemorrhage', ar: 'نزيف', domain: 'medicine' },
  { en: 'neurotransmitter', ar: 'ناقل عصبي', domain: 'medicine' },
  { en: 'synapse', ar: 'مشبك عصبي', domain: 'medicine' },
  { en: 'neuron', ar: 'عصبون', domain: 'medicine' },
  { en: 'hormone', ar: 'هرمون', domain: 'biology' },
  { en: 'insulin', ar: 'إنسولين', domain: 'medicine' },
  { en: 'antibiotic', ar: 'مضاد حيوي', domain: 'medicine' },
  { en: 'dosage', ar: 'الجرعة', domain: 'medicine' },
  { en: 'contraindication', ar: 'مضاد استطباب', domain: 'medicine' },
  { en: 'receptor', ar: 'مستقبِل', domain: 'medicine' },
  { en: 'agonist', ar: 'ناهض (محفز للمستقبل)', domain: 'medicine' },
  { en: 'antagonist', ar: 'مناهض (حاصر للمستقبل)', domain: 'medicine' },
  { en: 'toxicity', ar: 'السمية', domain: 'medicine' },
  { en: 'protein', ar: 'بروتين', domain: 'biology' },
  { en: 'carbohydrate', ar: 'كربوهيدرات', domain: 'biology' },
  { en: 'lipid', ar: 'دهن (ليبيد)', domain: 'biology' },
  { en: 'lipids', ar: 'دهون (ليبيدات)', domain: 'biology' },
  { en: 'hemoglobin', ar: 'هيموغلوبين', domain: 'medicine' },
  { en: 'oxygenation', ar: 'الأكسجة', domain: 'medicine' },
  { en: 'artery', ar: 'شريان', domain: 'medicine' },
  { en: 'vein', ar: 'وريد', domain: 'medicine' },
  { en: 'capillary', ar: 'شعيرة دموية', domain: 'medicine' },

  // ===== ASTRONOMY & EARTH =====
  { en: 'black hole', ar: 'ثقب أسود', domain: 'astronomy' },
  { en: 'event horizon', ar: 'أفق الحدث', domain: 'astronomy' },
  { en: 'neutron star', ar: 'نجم نيوتروني', domain: 'astronomy' },
  { en: 'white dwarf', ar: 'قزم أبيض', domain: 'astronomy' },
  { en: 'red giant', ar: 'عملاق أحمر', domain: 'astronomy' },
  { en: 'solar system', ar: 'النظام الشمسي', domain: 'astronomy' },
  { en: 'dark matter', ar: 'المادة المظلمة', domain: 'astronomy' },
  { en: 'dark energy', ar: 'الطاقة المظلمة', domain: 'astronomy' },
  { en: 'big bang', ar: 'الانفجار العظيم', domain: 'astronomy' },
  { en: 'light year', ar: 'سنة ضوئية', domain: 'astronomy' },
  { en: 'light-year', ar: 'سنة ضوئية', domain: 'astronomy' },
  { en: 'plate tectonics', ar: 'تكتونية الصفائح', domain: 'astronomy' },
  { en: 'greenhouse effect', ar: 'الاحتباس الحراري', domain: 'astronomy' },
  { en: 'global warming', ar: 'الاحترار العالمي', domain: 'astronomy' },
  { en: 'ozone layer', ar: 'طبقة الأوزون', domain: 'astronomy' },
  { en: 'seismic wave', ar: 'موجة زلزالية', domain: 'astronomy' },
  { en: 'supernova', ar: 'مستعر أعظم', domain: 'astronomy' },
  { en: 'nebula', ar: 'سديم', domain: 'astronomy' },
  { en: 'galaxy', ar: 'مجرة', domain: 'astronomy' },
  { en: 'redshift', ar: 'انزياح نحو الأحمر', domain: 'astronomy' },
  { en: 'atmosphere', ar: 'الغلاف الجوي', domain: 'astronomy' },
  { en: 'troposphere', ar: 'التروبوسفير', domain: 'astronomy' },
  { en: 'stratosphere', ar: 'الستراتوسفير', domain: 'astronomy' },
  { en: 'lithosphere', ar: 'الغلاف الصخري', domain: 'astronomy' },
  { en: 'earthquake', ar: 'زلزال', domain: 'astronomy' },
  { en: 'volcano', ar: 'بركان', domain: 'astronomy' },
  { en: 'erosion', ar: 'تعرية', domain: 'astronomy' },

  // ===== CS, AI & ENGINEERING =====
  { en: 'hash table', ar: 'جدول التجزئة', domain: 'cs' },
  { en: 'linked list', ar: 'قائمة مترابطة', domain: 'cs' },
  { en: 'binary tree', ar: 'شجرة ثنائية', domain: 'cs' },
  { en: 'breadth first search', ar: 'البحث بالعرض أولاً', domain: 'cs' },
  { en: 'depth first search', ar: 'البحث بالعمق أولاً', domain: 'cs' },
  { en: 'dynamic programming', ar: 'البرمجة الديناميكية', domain: 'cs' },
  { en: 'deep learning', ar: 'التعلم العميق', domain: 'cs' },
  { en: 'reinforcement learning', ar: 'التعلم المعزز', domain: 'cs' },
  { en: 'supervised learning', ar: 'التعلم المُشرَف', domain: 'cs' },
  { en: 'unsupervised learning', ar: 'التعلم غير المُشرَف', domain: 'cs' },
  { en: 'gradient descent', ar: 'النزول بالاشتقاق', domain: 'cs' },
  { en: 'backpropagation', ar: 'الانتشار العكسي', domain: 'cs' },
  { en: 'overfitting', ar: 'الإفراط في التخصيص', domain: 'cs' },
  { en: 'underfitting', ar: 'قصور التخصيص', domain: 'cs' },
  { en: 'public key', ar: 'مفتاح عام', domain: 'cs' },
  { en: 'private key', ar: 'مفتاح خاص', domain: 'cs' },
  { en: 'bandwidth', ar: 'عرض النطاق الترددي', domain: 'cs' },
  { en: 'latency', ar: 'الكمون (زمن الاستجابة)', domain: 'cs' },
  { en: 'throughput', ar: 'معدل الإنتاجية', domain: 'cs' },
  { en: 'encryption', ar: 'التشفير', domain: 'cs' },
  { en: 'decryption', ar: 'فك التشفير', domain: 'cs' },
  { en: 'authentication', ar: 'المصادقة', domain: 'cs' },
  { en: 'authorization', ar: 'التخويل (الصلاحيات)', domain: 'cs' },
  { en: 'algorithm', ar: 'خوارزمية', domain: 'cs' },
  { en: 'recursion', ar: 'الاستدعاء الذاتي', domain: 'cs' },
  { en: 'deadlock', ar: 'حالة الجمود', domain: 'cs' },
  { en: 'compiler', ar: 'مترجم برمجي (مُصرّف)', domain: 'cs' },
  { en: 'protocol', ar: 'بروتوكول', domain: 'cs' },
  { en: 'firewall', ar: 'جدار حماية', domain: 'cs' },
  { en: 'database', ar: 'قاعدة بيانات', domain: 'cs' },
  { en: 'query', ar: 'استعلام', domain: 'cs' },
  { en: 'cache', ar: 'ذاكرة مخبئية', domain: 'cs' },
  { en: 'thread', ar: 'خيط تنفيذي', domain: 'cs' },
  { en: 'microcontroller', ar: 'متحكم دقيق', domain: 'engineering' },
  { en: 'microprocessor', ar: 'معالج دقيق', domain: 'engineering' },
  { en: 'transfer function', ar: 'دالة التحويل', domain: 'engineering' },
  { en: 'step response', ar: 'استجابة الخطوة', domain: 'engineering' },
  { en: 'transient response', ar: 'الاستجابة العابرة', domain: 'engineering' },
  { en: 'steady state', ar: 'الحالة المستقرة', domain: 'engineering' },
  { en: 'modulation', ar: 'التضمين', domain: 'engineering' },
  { en: 'demodulation', ar: 'فك التضمين', domain: 'engineering' },
  { en: 'sampling rate', ar: 'معدل أخذ العينات', domain: 'engineering' },
  { en: 'nyquist rate', ar: 'معدل نايكويست', domain: 'engineering' },
  { en: 'dielectric', ar: 'عازل كهربائي', domain: 'engineering' },
  { en: 'hysteresis', ar: 'التباطؤ المغناطيسي (الهسترة)', domain: 'engineering' },
  { en: 'strain', ar: 'الانفعال', domain: 'engineering' },
  { en: 'stress', ar: 'الإجهاد', domain: 'engineering' },
  { en: 'tensile strength', ar: 'مقاومة الشد', domain: 'engineering' },
  { en: 'young modulus', ar: 'معامل يونغ', domain: 'engineering' },
  { en: 'control system', ar: 'نظام تحكم', domain: 'engineering' },
  { en: 'closed loop', ar: 'حلقة مغلقة', domain: 'engineering' },
  { en: 'open loop', ar: 'حلقة مفتوحة', domain: 'engineering' },

  // ===== HIGH-VALUE ACADEMIC PROSE PHRASES =====
  { en: 'in other words', ar: 'بعبارة أخرى', domain: 'academic' },
  { en: 'consequently', ar: 'وبالتالي', domain: 'academic' },
  { en: 'therefore', ar: 'لذلك', domain: 'academic' },
  { en: 'however', ar: 'ومع ذلك', domain: 'academic' },
  { en: 'furthermore', ar: 'علاوة على ذلك', domain: 'academic' },
  { en: 'moreover', ar: 'فضلاً عن ذلك', domain: 'academic' },
  { en: 'nevertheless', ar: 'ومع هذا', domain: 'academic' },
  { en: 'in contrast', ar: 'على النقيض من ذلك', domain: 'academic' },
  { en: 'similarly', ar: 'وبالمثل', domain: 'academic' },
  { en: 'specifically', ar: 'تحديداً', domain: 'academic' },
  { en: 'significantly', ar: 'بشكل ملحوظ', domain: 'academic' },
  { en: 'approximately', ar: 'تقريباً', domain: 'academic' },
  { en: 'respectively', ar: 'على التوالي', domain: 'academic' },
  { en: 'in summary', ar: 'باختصار', domain: 'academic' },
  { en: 'in conclusion', ar: 'في الختام', domain: 'academic' },
  { en: 'hypothesis', ar: 'فرضية', domain: 'academic' },
  { en: 'experiment', ar: 'تجربة', domain: 'academic' },
  { en: 'observation', ar: 'ملاحظة', domain: 'academic' },
  { en: 'conclusion', ar: 'استنتاج', domain: 'academic' },
  { en: 'variable', ar: 'متغير', domain: 'academic' },
  { en: 'constant', ar: 'ثابت', domain: 'academic' },
  { en: 'equation', ar: 'معادلة', domain: 'academic' },
  { en: 'phenomenon', ar: 'ظاهرة', domain: 'academic' },
  { en: 'mechanism', ar: 'آلية', domain: 'academic' },
  { en: 'property', ar: 'خاصية', domain: 'academic' },
  { en: 'properties', ar: 'خصائص', domain: 'academic' },
  { en: 'structure', ar: 'بنية', domain: 'academic' },
  { en: 'function', ar: 'وظيفة (أو دالة)', domain: 'academic' },
  { en: 'efficiency', ar: 'كفاءة', domain: 'academic' },
  { en: 'magnitude', ar: 'مقدار', domain: 'academic' },
  { en: 'direction', ar: 'اتجاه', domain: 'academic' },
  { en: 'ratio', ar: 'نسبة', domain: 'academic' },
  { en: 'proportional', ar: 'متناسب', domain: 'academic' },
  { en: 'gradient', ar: 'تدرج', domain: 'academic' },
  { en: 'spectrum', ar: 'طيف', domain: 'academic' },
  { en: 'simulation', ar: 'محاكاة', domain: 'academic' },
  { en: 'approximation', ar: 'تقريب', domain: 'academic' },
  { en: 'analysis', ar: 'تحليل', domain: 'academic' },
  { en: 'synthesis', ar: 'تخليق (تركيب)', domain: 'academic' },
  { en: 'measurement', ar: 'قياس', domain: 'academic' },
  { en: 'uncertainty', ar: 'عدم اليقين', domain: 'academic' },
  { en: 'precision', ar: 'الدقة', domain: 'academic' },
  { en: 'accuracy', ar: 'الصحة (الضبط)', domain: 'academic' },
];

export const SCIENTIFIC_PHRASES: ReadonlyArray<readonly [string, string]> = SCIENTIFIC_GLOSSARY_ENTRIES
  .filter((e) => e.en.includes(' ') || e.en.includes('-'))
  .map((e) => [e.en, e.ar] as const);

export const SCIENTIFIC_WORDS: Record<string, string> = (() => {
  const map: Record<string, string> = {};
  for (const e of SCIENTIFIC_GLOSSARY_ENTRIES) {
    if (!e.en.includes(' ') && !e.en.includes('-')) {
      map[e.en.toLowerCase()] = e.ar;
    }
  }
  return map;
})();

function normalizeArQuick(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .trim();
}

const SORTED_GLOSSARY_BY_LENGTH = [...SCIENTIFIC_GLOSSARY_ENTRIES].sort(
  (a, b) => b.en.length - a.en.length
);

/**
 * Extracts verified scientific glossary terms actually present in the given excerpt.
 * Used both to lock terminology in AI prompts and to display term chips in the PDF Reader.
 */
export function extractMatchedGlossaryTerms(
  text: string,
  targetLang: 'ar' | 'en',
  maxTerms = 18
): GlossaryEntry[] {
  const clean = text.trim();
  if (!clean) return [];
  const lower = clean.toLowerCase();
  const normArText = targetLang === 'en' ? normalizeArQuick(clean) : '';

  const found: GlossaryEntry[] = [];
  const seen = new Set<string>();

  for (const entry of SORTED_GLOSSARY_BY_LENGTH) {
    if (found.length >= maxTerms) break;
    if (entry.domain === 'academic') continue;
    const key = entry.en.toLowerCase();
    if (seen.has(key)) continue;

    if (targetLang === 'ar') {
      const escaped = entry.en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`\\b${escaped}\\b`, 'i');
      if (regex.test(lower)) {
        seen.add(key);
        found.push(entry);
      }
    } else {
      const coreAr = entry.ar.split('(')[0].trim();
      const normAr = normalizeArQuick(coreAr);
      if (normAr.length >= 3 && normArText.includes(normAr)) {
        seen.add(key);
        found.push(entry);
      }
    }
  }
  return found;
}

/**
 * Builds a strict terminology constraint block for AI translation prompts so
 * scientific terms, formulas, units, and symbols are translated accurately.
 */
export function buildGlossaryPromptInstruction(text: string, targetLang: 'ar' | 'en'): string {
  const matches = extractMatchedGlossaryTerms(text, targetLang, 22);
  if (matches.length === 0) return '';
  const pairs = matches
    .map((m) => (targetLang === 'ar' ? `- ${m.en} => ${m.ar}` : `- ${m.ar} => ${m.en}`))
    .join('\n');
  return targetLang === 'ar'
    ? `\n\nقواعد الترجمة العلمية الإلزامية:\n- استخدم العربية الفصحى العلمية الدقيقة والواضحة دون ترجمة حرفية ركيكة.\n- حافظ على جميع المعادلات والرموز الرياضية والكيميائية والوحدات والأرقام كما هي تماماً دون تغيير.\n- التزم بهذه المصطلحات العلمية المعتمدة حرفياً عند ورودها:\n${pairs}`
    : `\n\nStrict scientific translation rules:\n- Use accurate, publication-grade scientific English.\n- Preserve all equations, mathematical/chemical symbols, units, and numbers verbatim.\n- Strictly use these verified term mappings when present:\n${pairs}`;
}

/** Search the glossary across both English, Arabic, and domain filters. */
export function searchScientificGlossary(
  query: string,
  domain: GlossaryDomain | 'all' = 'all',
  limit = 60
): GlossaryEntry[] {
  const q = query.trim().toLowerCase();
  const qAr = normalizeArQuick(query);
  return SCIENTIFIC_GLOSSARY_ENTRIES.filter((entry) => {
    if (domain !== 'all' && entry.domain !== domain) return false;
    if (!q) return true;
    return (
      entry.en.toLowerCase().includes(q) ||
      normalizeArQuick(entry.ar).includes(qAr) ||
      entry.ar.includes(query.trim())
    );
  }).slice(0, limit);
}
