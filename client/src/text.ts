import type { EventKind, Outcome, Phase, SpecialKind } from '../../shared/types';

const digits = new Intl.NumberFormat('ar-EG', { useGrouping: false });
const rules = new Intl.PluralRules('ar');

export const num = (n: number) => digits.format(n);
/** Isolated left-to-right so the sign always sits before the digits. */
export const signed = (n: number) => (n === 0 ? num(0) : `\u2066${n > 0 ? '+' : '−'}${num(Math.abs(n))}\u2069`);

type Forms = { one: string; two: string; few: string; many: string };
function count(n: number, f: Forms): string {
  const rule = rules.select(n);
  if (n === 1) return f.one;
  if (n === 2) return f.two;
  if (rule === 'few') return `${num(n)} ${f.few}`;
  return `${num(n)} ${rule === 'many' ? f.many : f.one.split(' ')[0]}`;
}
export const keysText = (n: number) => count(n, { one: 'مفتاح واحد', two: 'مفتاحان', few: 'مفاتيح', many: 'مفتاحًا' });
export const pointsText = (n: number) => count(n, { one: 'نقطة واحدة', two: 'نقطتان', few: 'نقاط', many: 'نقطة' });
export const playersText = (n: number) => count(n, { one: 'لاعب واحد', two: 'لاعبان', few: 'لاعبين', many: 'لاعبًا' });
export const doorsText = (n: number) => count(n, { one: 'باب واحد', two: 'بابان', few: 'أبواب', many: 'بابًا' });

export const passesText = (n: number) => count(n, { one: 'تمريرة واحدة', two: 'تمريرتان', few: 'تمريرات', many: 'تمريرة' });

/** Turns ٠-٩ typed on an Arabic keyboard into 0-9 and drops everything else. */
export const toDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '');

export const EVENTS: Record<EventKind, { name: string; effect: string }> = {
  stability: { name: 'استقرار', effect: 'القيمة كما هي' },
  boom: { name: 'ازدهار', effect: 'القيمة تتضاعف' },
  recession: { name: 'ركود', effect: 'نصف القيمة' },
  subsidy: { name: 'دعم', effect: '١٠ نقاط زيادة' },
  tax: { name: 'ضريبة', effect: '١٠ نقاط خصم' },
  collapse: { name: 'انهيار', effect: 'القيمة صفر' },
};

export const SPECIALS: Record<SpecialKind, { name: string; effect: string; when: string }> = {
  block: { name: 'حظر', effect: 'امنع لاعبًا من باب تختاره في هذه الجولة.', when: 'في مرحلة المعلومات' },
  protection: { name: 'حماية', effect: 'ألغِ حظرًا وقع عليك.', when: 'عندما يحظرك أحد' },
  info: { name: 'معلومة', effect: 'شاهد بطاقة باب دون أن تدفع.', when: 'في مرحلة المعلومات' },
  freeEntry: { name: 'دخول مجاني', effect: 'ادخل بابًا دون رسوم.', when: 'عند اختيار باب أو الانتقال إليه' },
};

export const PHASES: Record<Exclude<Phase, 'lobby' | 'finished'>, { name: string; hint: string }> = {
  trade: { name: 'السوق المفتوح', hint: 'بِع مفاتيحك الخاصة أو بادلها قبل بدء الجولة.' },
  info: { name: 'المعلومات', hint: 'وراء كل باب بطاقة حدث مخفية. ادفع لترى واحدة وحدك.' },
  selection: { name: 'اختيار الأبواب', hint: 'يختار كل لاعب بابًا ويضع عرضه الأول، بالدور.' },
  bidding: { name: 'المزايدة', hint: 'صاحب أعلى عرض يفوز بالباب ويدفع عرضه.' },
  negotiation: { name: 'التفاوض', hint: 'المتعادلون على باب واحد يتناقشون قبل القرار السري.' },
  decision: { name: 'القرار السري', hint: 'تقاسم أم استحواذ؟ لا يرى أحد قرارك قبل الكشف.' },
  keyVote: { name: 'من يأخذ المفتاح؟', hint: 'اتفقوا على من يأخذ المفتاح الخاص إن وُجد وراء الباب.' },
  reveal: { name: 'فتح الأبواب', hint: 'تظهر الآن كل البطاقات.' },
  results: { name: 'نتائج الجولة', hint: 'الترتيب بعد هذه الجولة.' },
};

export const OUTCOMES: Record<Outcome, string> = {
  empty: 'لم يختره أحد',
  single: 'فائز واحد',
  split: 'تقاسموا النقاط',
  takeOne: 'استحواذ ناجح',
  bust: 'أكثر من استحواذ، فضاعت النقاط',
};
