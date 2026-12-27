export type ElementCategory =
  | 'nonmetal'
  | 'noble'
  | 'alkali'
  | 'alkaline'
  | 'metalloid'
  | 'halogen'
  | 'transition'
  | 'post_transition'
  | 'lanthanide'
  | 'actinide';

export interface PeriodicElement {
  number: number;
  symbol: string;
  nameAr: string;
  nameEn: string;
  mass: number;
  category: ElementCategory;
  period: number;
  group: number; // 1..18 (lanthanides/actinides sit in rows 9/10 visually)
  row: number;   // visual grid row 1..10
  col: number;   // visual grid col 1..18
  phase: 'صلب' | 'سائل' | 'غاز';
  shells: string;
}

export const CATEGORY_META: Record<ElementCategory, { labelAr: string; badgeClass: string }> = {
  nonmetal: { labelAr: 'لافلزات', badgeClass: 'bg-sky-500/20 text-sky-900 dark:text-sky-200 border-sky-500/40' },
  noble: { labelAr: 'غازات نبيلة', badgeClass: 'bg-violet-500/20 text-violet-900 dark:text-violet-200 border-violet-500/40' },
  alkali: { labelAr: 'فلزات قلوية', badgeClass: 'bg-rose-500/20 text-rose-900 dark:text-rose-200 border-rose-500/40' },
  alkaline: { labelAr: 'قلوية ترابية', badgeClass: 'bg-orange-500/20 text-orange-900 dark:text-orange-200 border-orange-500/40' },
  metalloid: { labelAr: 'أشباه فلزات', badgeClass: 'bg-teal-500/20 text-teal-900 dark:text-teal-200 border-teal-500/40' },
  halogen: { labelAr: 'هالوجينات', badgeClass: 'bg-cyan-500/20 text-cyan-900 dark:text-cyan-200 border-cyan-500/40' },
  transition: { labelAr: 'انتقالية', badgeClass: 'bg-amber-500/20 text-amber-900 dark:text-amber-200 border-amber-500/40' },
  post_transition: { labelAr: 'بعد انتقالية', badgeClass: 'bg-emerald-500/20 text-emerald-900 dark:text-emerald-200 border-emerald-500/40' },
  lanthanide: { labelAr: 'لانثانيدات', badgeClass: 'bg-fuchsia-500/20 text-fuchsia-900 dark:text-fuchsia-200 border-fuchsia-500/40' },
  actinide: { labelAr: 'أكتينيدات', badgeClass: 'bg-pink-500/20 text-pink-900 dark:text-pink-200 border-pink-500/40' },
};

// Compact tuple: [number, symbol, nameAr, nameEn, mass, category, period, group, row, col, phase, shells]
type RawEl = [number, string, string, string, number, ElementCategory, number, number, number, number, 'صلب' | 'سائل' | 'غاز', string];

const RAW_ELEMENTS: RawEl[] = [
  [1, 'H', 'هيدروجين', 'Hydrogen', 1.008, 'nonmetal', 1, 1, 1, 1, 'غاز', '1s¹'],
  [2, 'He', 'هيليوم', 'Helium', 4.0026, 'noble', 1, 18, 1, 18, 'غاز', '1s²'],
  [3, 'Li', 'ليثيوم', 'Lithium', 6.94, 'alkali', 2, 1, 2, 1, 'صلب', '[He] 2s¹'],
  [4, 'Be', 'بيريليوم', 'Beryllium', 9.0122, 'alkaline', 2, 2, 2, 2, 'صلب', '[He] 2s²'],
  [5, 'B', 'بورون', 'Boron', 10.81, 'metalloid', 2, 13, 2, 13, 'صلب', '[He] 2s²2p¹'],
  [6, 'C', 'كربون', 'Carbon', 12.011, 'nonmetal', 2, 14, 2, 14, 'صلب', '[He] 2s²2p²'],
  [7, 'N', 'نيتروجين', 'Nitrogen', 14.007, 'nonmetal', 2, 15, 2, 15, 'غاز', '[He] 2s²2p³'],
  [8, 'O', 'أكسجين', 'Oxygen', 15.999, 'nonmetal', 2, 16, 2, 16, 'غاز', '[He] 2s²2p⁴'],
  [9, 'F', 'فلور', 'Fluorine', 18.998, 'halogen', 2, 17, 2, 17, 'غاز', '[He] 2s²2p⁵'],
  [10, 'Ne', 'نيون', 'Neon', 20.18, 'noble', 2, 18, 2, 18, 'غاز', '[He] 2s²2p⁶'],
  [11, 'Na', 'صوديوم', 'Sodium', 22.99, 'alkali', 3, 1, 3, 1, 'صلب', '[Ne] 3s¹'],
  [12, 'Mg', 'مغنيسيوم', 'Magnesium', 24.305, 'alkaline', 3, 2, 3, 2, 'صلب', '[Ne] 3s²'],
  [13, 'Al', 'ألمنيوم', 'Aluminium', 26.982, 'post_transition', 3, 13, 3, 13, 'صلب', '[Ne] 3s²3p¹'],
  [14, 'Si', 'سيليكون', 'Silicon', 28.085, 'metalloid', 3, 14, 3, 14, 'صلب', '[Ne] 3s²3p²'],
  [15, 'P', 'فسفور', 'Phosphorus', 30.974, 'nonmetal', 3, 15, 3, 15, 'صلب', '[Ne] 3s²3p³'],
  [16, 'S', 'كبريت', 'Sulfur', 32.06, 'nonmetal', 3, 16, 3, 16, 'صلب', '[Ne] 3s²3p⁴'],
  [17, 'Cl', 'كلور', 'Chlorine', 35.45, 'halogen', 3, 17, 3, 17, 'غاز', '[Ne] 3s²3p⁵'],
  [18, 'Ar', 'أرجون', 'Argon', 39.948, 'noble', 3, 18, 3, 18, 'غاز', '[Ne] 3s²3p⁶'],
  [19, 'K', 'بوتاسيوم', 'Potassium', 39.098, 'alkali', 4, 1, 4, 1, 'صلب', '[Ar] 4s¹'],
  [20, 'Ca', 'كالسيوم', 'Calcium', 40.078, 'alkaline', 4, 2, 4, 2, 'صلب', '[Ar] 4s²'],
  [21, 'Sc', 'سكانديوم', 'Scandium', 44.956, 'transition', 4, 3, 4, 3, 'صلب', '[Ar] 3d¹4s²'],
  [22, 'Ti', 'تيتانيوم', 'Titanium', 47.867, 'transition', 4, 4, 4, 4, 'صلب', '[Ar] 3d²4s²'],
  [23, 'V', 'فاناديوم', 'Vanadium', 50.942, 'transition', 4, 5, 4, 5, 'صلب', '[Ar] 3d³4s²'],
  [24, 'Cr', 'كروم', 'Chromium', 51.996, 'transition', 4, 6, 4, 6, 'صلب', '[Ar] 3d⁵4s¹'],
  [25, 'Mn', 'منغنيز', 'Manganese', 54.938, 'transition', 4, 7, 4, 7, 'صلب', '[Ar] 3d⁵4s²'],
  [26, 'Fe', 'حديد', 'Iron', 55.845, 'transition', 4, 8, 4, 8, 'صلب', '[Ar] 3d⁶4s²'],
  [27, 'Co', 'كوبالت', 'Cobalt', 58.933, 'transition', 4, 9, 4, 9, 'صلب', '[Ar] 3d⁷4s²'],
  [28, 'Ni', 'نيكل', 'Nickel', 58.693, 'transition', 4, 10, 4, 10, 'صلب', '[Ar] 3d⁸4s²'],
  [29, 'Cu', 'نحاس', 'Copper', 63.546, 'transition', 4, 11, 4, 11, 'صلب', '[Ar] 3d¹⁰4s¹'],
  [30, 'Zn', 'خارصين (زنك)', 'Zinc', 65.38, 'transition', 4, 12, 4, 12, 'صلب', '[Ar] 3d¹⁰4s²'],
  [31, 'Ga', 'غاليوم', 'Gallium', 69.723, 'post_transition', 4, 13, 4, 13, 'صلب', '[Ar] 3d¹⁰4s²4p¹'],
  [32, 'Ge', 'جرمانيوم', 'Germanium', 72.63, 'metalloid', 4, 14, 4, 14, 'صلب', '[Ar] 3d¹⁰4s²4p²'],
  [33, 'As', 'زرنيخ', 'Arsenic', 74.922, 'metalloid', 4, 15, 4, 15, 'صلب', '[Ar] 3d¹⁰4s²4p³'],
  [34, 'Se', 'سيلينيوم', 'Selenium', 78.971, 'nonmetal', 4, 16, 4, 16, 'صلب', '[Ar] 3d¹⁰4s²4p⁴'],
  [35, 'Br', 'بروم', 'Bromine', 79.904, 'halogen', 4, 17, 4, 17, 'سائل', '[Ar] 3d¹⁰4s²4p⁵'],
  [36, 'Kr', 'كريبتون', 'Krypton', 83.798, 'noble', 4, 18, 4, 18, 'غاز', '[Ar] 3d¹⁰4s²4p⁶'],
  [37, 'Rb', 'روبيديوم', 'Rubidium', 85.468, 'alkali', 5, 1, 5, 1, 'صلب', '[Kr] 5s¹'],
  [38, 'Sr', 'سترونشيوم', 'Strontium', 87.62, 'alkaline', 5, 2, 5, 2, 'صلب', '[Kr] 5s²'],
  [39, 'Y', 'إتريوم', 'Yttrium', 88.906, 'transition', 5, 3, 5, 3, 'صلب', '[Kr] 4d¹5s²'],
  [40, 'Zr', 'زركونيوم', 'Zirconium', 91.224, 'transition', 5, 4, 5, 4, 'صلب', '[Kr] 4d²5s²'],
  [41, 'Nb', 'نيوبيوم', 'Niobium', 92.906, 'transition', 5, 5, 5, 5, 'صلب', '[Kr] 4d⁴5s¹'],
  [42, 'Mo', 'موليبدنوم', 'Molybdenum', 95.95, 'transition', 5, 6, 5, 6, 'صلب', '[Kr] 4d⁵5s¹'],
  [43, 'Tc', 'تكنيشيوم', 'Technetium', 98, 'transition', 5, 7, 5, 7, 'صلب', '[Kr] 4d⁵5s²'],
  [44, 'Ru', 'روثينيوم', 'Ruthenium', 101.07, 'transition', 5, 8, 5, 8, 'صلب', '[Kr] 4d⁷5s¹'],
  [45, 'Rh', 'روديوم', 'Rhodium', 102.91, 'transition', 5, 9, 5, 9, 'صلب', '[Kr] 4d⁸5s¹'],
  [46, 'Pd', 'بالاديوم', 'Palladium', 106.42, 'transition', 5, 10, 5, 10, 'صلب', '[Kr] 4d¹⁰'],
  [47, 'Ag', 'فضة', 'Silver', 107.87, 'transition', 5, 11, 5, 11, 'صلب', '[Kr] 4d¹⁰5s¹'],
  [48, 'Cd', 'كادميوم', 'Cadmium', 112.41, 'transition', 5, 12, 5, 12, 'صلب', '[Kr] 4d¹⁰5s²'],
  [49, 'In', 'إنديوم', 'Indium', 114.82, 'post_transition', 5, 13, 5, 13, 'صلب', '[Kr] 4d¹⁰5s²5p¹'],
  [50, 'Sn', 'قصدير', 'Tin', 118.71, 'post_transition', 5, 14, 5, 14, 'صلب', '[Kr] 4d¹⁰5s²5p²'],
  [51, 'Sb', 'أنتيمون', 'Antimony', 121.76, 'metalloid', 5, 15, 5, 15, 'صلب', '[Kr] 4d¹⁰5s²5p³'],
  [52, 'Te', 'تيلوريوم', 'Tellurium', 127.6, 'metalloid', 5, 16, 5, 16, 'صلب', '[Kr] 4d¹⁰5s²5p⁴'],
  [53, 'I', 'يود', 'Iodine', 126.9, 'halogen', 5, 17, 5, 17, 'صلب', '[Kr] 4d¹⁰5s²5p⁵'],
  [54, 'Xe', 'زينون', 'Xenon', 131.29, 'noble', 5, 18, 5, 18, 'غاز', '[Kr] 4d¹⁰5s²5p⁶'],
  [55, 'Cs', 'سيزيوم', 'Caesium', 132.91, 'alkali', 6, 1, 6, 1, 'صلب', '[Xe] 6s¹'],
  [56, 'Ba', 'باريوم', 'Barium', 137.33, 'alkaline', 6, 2, 6, 2, 'صلب', '[Xe] 6s²'],
  [57, 'La', 'لانثانوم', 'Lanthanum', 138.91, 'lanthanide', 6, 3, 9, 4, 'صلب', '[Xe] 5d¹6s²'],
  [58, 'Ce', 'سيريوم', 'Cerium', 140.12, 'lanthanide', 6, 3, 9, 5, 'صلب', '[Xe] 4f¹5d¹6s²'],
  [59, 'Pr', 'براسيوديميوم', 'Praseodymium', 140.91, 'lanthanide', 6, 3, 9, 6, 'صلب', '[Xe] 4f³6s²'],
  [60, 'Nd', 'نيوديميوم', 'Neodymium', 144.24, 'lanthanide', 6, 3, 9, 7, 'صلب', '[Xe] 4f⁴6s²'],
  [61, 'Pm', 'بروميثيوم', 'Promethium', 145, 'lanthanide', 6, 3, 9, 8, 'صلب', '[Xe] 4f⁵6s²'],
  [62, 'Sm', 'ساماريوم', 'Samarium', 150.36, 'lanthanide', 6, 3, 9, 9, 'صلب', '[Xe] 4f⁶6s²'],
  [63, 'Eu', 'يوروبيوم', 'Europium', 151.96, 'lanthanide', 6, 3, 9, 10, 'صلب', '[Xe] 4f⁷6s²'],
  [64, 'Gd', 'جادولينيوم', 'Gadolinium', 157.25, 'lanthanide', 6, 3, 9, 11, 'صلب', '[Xe] 4f⁷5d¹6s²'],
  [65, 'Tb', 'تيربيوم', 'Terbium', 158.93, 'lanthanide', 6, 3, 9, 12, 'صلب', '[Xe] 4f⁹6s²'],
  [66, 'Dy', 'ديسبروسيوم', 'Dysprosium', 162.5, 'lanthanide', 6, 3, 9, 13, 'صلب', '[Xe] 4f¹⁰6s²'],
  [67, 'Ho', 'هولميوم', 'Holmium', 164.93, 'lanthanide', 6, 3, 9, 14, 'صلب', '[Xe] 4f¹¹6s²'],
  [68, 'Er', 'إربيوم', 'Erbium', 167.26, 'lanthanide', 6, 3, 9, 15, 'صلب', '[Xe] 4f¹²6s²'],
  [69, 'Tm', 'ثوليوم', 'Thulium', 168.93, 'lanthanide', 6, 3, 9, 16, 'صلب', '[Xe] 4f¹³6s²'],
  [70, 'Yb', 'إتيربيوم', 'Ytterbium', 173.05, 'lanthanide', 6, 3, 9, 17, 'صلب', '[Xe] 4f¹⁴6s²'],
  [71, 'Lu', 'لوتيتيوم', 'Lutetium', 174.97, 'lanthanide', 6, 3, 9, 18, 'صلب', '[Xe] 4f¹⁴5d¹6s²'],
  [72, 'Hf', 'هافنيوم', 'Hafnium', 178.49, 'transition', 6, 4, 6, 4, 'صلب', '[Xe] 4f¹⁴5d²6s²'],
  [73, 'Ta', 'تانتالوم', 'Tantalum', 180.95, 'transition', 6, 5, 6, 5, 'صلب', '[Xe] 4f¹⁴5d³6s²'],
  [74, 'W', 'تنجستن', 'Tungsten', 183.84, 'transition', 6, 6, 6, 6, 'صلب', '[Xe] 4f¹⁴5d⁴6s²'],
  [75, 'Re', 'رينيوم', 'Rhenium', 186.21, 'transition', 6, 7, 6, 7, 'صلب', '[Xe] 4f¹⁴5d⁵6s²'],
  [76, 'Os', 'أوزميوم', 'Osmium', 190.23, 'transition', 6, 8, 6, 8, 'صلب', '[Xe] 4f¹⁴5d⁶6s²'],
  [77, 'Ir', 'إيريديوم', 'Iridium', 192.22, 'transition', 6, 9, 6, 9, 'صلب', '[Xe] 4f¹⁴5d⁷6s²'],
  [78, 'Pt', 'بلاتين', 'Platinum', 195.08, 'transition', 6, 10, 6, 10, 'صلب', '[Xe] 4f¹⁴5d⁹6s¹'],
  [79, 'Au', 'ذهب', 'Gold', 196.97, 'transition', 6, 11, 6, 11, 'صلب', '[Xe] 4f¹⁴5d¹⁰6s¹'],
  [80, 'Hg', 'زئبق', 'Mercury', 200.59, 'transition', 6, 12, 6, 12, 'سائل', '[Xe] 4f¹⁴5d¹⁰6s²'],
  [81, 'Tl', 'ثاليوم', 'Thallium', 204.38, 'post_transition', 6, 13, 6, 13, 'صلب', '[Xe] 4f¹⁴5d¹⁰6s²6p¹'],
  [82, 'Pb', 'رصاص', 'Lead', 207.2, 'post_transition', 6, 14, 6, 14, 'صلب', '[Xe] 4f¹⁴5d¹⁰6s²6p²'],
  [83, 'Bi', 'بزموث', 'Bismuth', 208.98, 'post_transition', 6, 15, 6, 15, 'صلب', '[Xe] 4f¹⁴5d¹⁰6s²6p³'],
  [84, 'Po', 'بولونيوم', 'Polonium', 209, 'post_transition', 6, 16, 6, 16, 'صلب', '[Xe] 4f¹⁴5d¹⁰6s²6p⁴'],
  [85, 'At', 'أستاتين', 'Astatine', 210, 'halogen', 6, 17, 6, 17, 'صلب', '[Xe] 4f¹⁴5d¹⁰6s²6p⁵'],
  [86, 'Rn', 'رادون', 'Radon', 222, 'noble', 6, 18, 6, 18, 'غاز', '[Xe] 4f¹⁴5d¹⁰6s²6p⁶'],
  [87, 'Fr', 'فرانسيوم', 'Francium', 223, 'alkali', 7, 1, 7, 1, 'صلب', '[Rn] 7s¹'],
  [88, 'Ra', 'راديوم', 'Radium', 226, 'alkaline', 7, 2, 7, 2, 'صلب', '[Rn] 7s²'],
  [89, 'Ac', 'أكتينيوم', 'Actinium', 227, 'actinide', 7, 3, 10, 4, 'صلب', '[Rn] 6d¹7s²'],
  [90, 'Th', 'ثوريوم', 'Thorium', 232.04, 'actinide', 7, 3, 10, 5, 'صلب', '[Rn] 6d²7s²'],
  [91, 'Pa', 'بروتكتينيوم', 'Protactinium', 231.04, 'actinide', 7, 3, 10, 6, 'صلب', '[Rn] 5f²6d¹7s²'],
  [92, 'U', 'يورانيوم', 'Uranium', 238.03, 'actinide', 7, 3, 10, 7, 'صلب', '[Rn] 5f³6d¹7s²'],
  [93, 'Np', 'نبتونيوم', 'Neptunium', 237, 'actinide', 7, 3, 10, 8, 'صلب', '[Rn] 5f⁴6d¹7s²'],
  [94, 'Pu', 'بلوتونيوم', 'Plutonium', 244, 'actinide', 7, 3, 10, 9, 'صلب', '[Rn] 5f⁶7s²'],
  [95, 'Am', 'أميريسيوم', 'Americium', 243, 'actinide', 7, 3, 10, 10, 'صلب', '[Rn] 5f⁷7s²'],
  [96, 'Cm', 'كوريوم', 'Curium', 247, 'actinide', 7, 3, 10, 11, 'صلب', '[Rn] 5f⁷6d¹7s²'],
  [97, 'Bk', 'بركيليوم', 'Berkelium', 247, 'actinide', 7, 3, 10, 12, 'صلب', '[Rn] 5f⁹7s²'],
  [98, 'Cf', 'كاليفورنيوم', 'Californium', 251, 'actinide', 7, 3, 10, 13, 'صلب', '[Rn] 5f¹⁰7s²'],
  [99, 'Es', 'أينشتاينيوم', 'Einsteinium', 252, 'actinide', 7, 3, 10, 14, 'صلب', '[Rn] 5f¹¹7s²'],
  [100, 'Fm', 'فيرميوم', 'Fermium', 257, 'actinide', 7, 3, 10, 15, 'صلب', '[Rn] 5f¹²7s²'],
  [101, 'Md', 'مندليفيوم', 'Mendelevium', 258, 'actinide', 7, 3, 10, 16, 'صلب', '[Rn] 5f¹³7s²'],
  [102, 'No', 'نوبليوم', 'Nobelium', 259, 'actinide', 7, 3, 10, 17, 'صلب', '[Rn] 5f¹⁴7s²'],
  [103, 'Lr', 'لورنسيوم', 'Lawrencium', 266, 'actinide', 7, 3, 10, 18, 'صلب', '[Rn] 5f¹⁴7s²7p¹'],
  [104, 'Rf', 'رذرفورديوم', 'Rutherfordium', 267, 'transition', 7, 4, 7, 4, 'صلب', '[Rn] 5f¹⁴6d²7s²'],
  [105, 'Db', 'دوبنيوم', 'Dubnium', 268, 'transition', 7, 5, 7, 5, 'صلب', '[Rn] 5f¹⁴6d³7s²'],
  [106, 'Sg', 'سيبورجيوم', 'Seaborgium', 269, 'transition', 7, 6, 7, 6, 'صلب', '[Rn] 5f¹⁴6d⁴7s²'],
  [107, 'Bh', 'بوريوم', 'Bohrium', 270, 'transition', 7, 7, 7, 7, 'صلب', '[Rn] 5f¹⁴6d⁵7s²'],
  [108, 'Hs', 'هاسيوم', 'Hassium', 277, 'transition', 7, 8, 7, 8, 'صلب', '[Rn] 5f¹⁴6d⁶7s²'],
  [109, 'Mt', 'مايتنريوم', 'Meitnerium', 278, 'transition', 7, 9, 7, 9, 'صلب', '[Rn] 5f¹⁴6d⁷7s²'],
  [110, 'Ds', 'دارمشتاتيوم', 'Darmstadtium', 281, 'transition', 7, 10, 7, 10, 'صلب', '[Rn] 5f¹⁴6d⁸7s²'],
  [111, 'Rg', 'رونتجينيوم', 'Roentgenium', 282, 'transition', 7, 11, 7, 11, 'صلب', '[Rn] 5f¹⁴6d⁹7s²'],
  [112, 'Cn', 'كوبرنيسيوم', 'Copernicium', 285, 'transition', 7, 12, 7, 12, 'صلب', '[Rn] 5f¹⁴6d¹⁰7s²'],
  [113, 'Nh', 'نيهونيوم', 'Nihonium', 286, 'post_transition', 7, 13, 7, 13, 'صلب', '[Rn] 5f¹⁴6d¹⁰7s²7p¹'],
  [114, 'Fl', 'فليروفيوم', 'Flerovium', 289, 'post_transition', 7, 14, 7, 14, 'صلب', '[Rn] 5f¹⁴6d¹⁰7s²7p²'],
  [115, 'Mc', 'موسكوفيوم', 'Moscovium', 290, 'post_transition', 7, 15, 7, 15, 'صلب', '[Rn] 5f¹⁴6d¹⁰7s²7p³'],
  [116, 'Lv', 'ليفرموريوم', 'Livermorium', 293, 'post_transition', 7, 16, 7, 16, 'صلب', '[Rn] 5f¹⁴6d¹⁰7s²7p⁴'],
  [117, 'Ts', 'تينيسين', 'Tennessine', 294, 'halogen', 7, 17, 7, 17, 'صلب', '[Rn] 5f¹⁴6d¹⁰7s²7p⁵'],
  [118, 'Og', 'أوغانيسون', 'Oganesson', 294, 'noble', 7, 18, 7, 18, 'صلب', '[Rn] 5f¹⁴6d¹⁰7s²7p⁶'],
];

export const PERIODIC_ELEMENTS: PeriodicElement[] = RAW_ELEMENTS.map(
  ([number, symbol, nameAr, nameEn, mass, category, period, group, row, col, phase, shells]) => ({
    number,
    symbol,
    nameAr,
    nameEn,
    mass,
    category,
    period,
    group,
    row,
    col,
    phase,
    shells,
  })
);
