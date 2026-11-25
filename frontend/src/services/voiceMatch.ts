/**
 * Map what a student said to one of the quiz options.
 * Understands: the option text itself, its letter (أ/ب/ج/د, A/B/C/D),
 * ordinals (الأول/الثاني…, first/second…) and option numbers (1-4, واحد/اثنان…).
 */
const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[ً-ْـ]/g, '') // tashkeel + tatweel
    .replace(/[إأآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s/.]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Drop the Arabic definite article so "الشجره" and "شجره" compare equal. */
const stem = (w: string) => (w.startsWith('ال') && w.length > 3 ? w.slice(2) : w);

/** Equal, or (for words of 4+ letters) at most one letter inserted/removed/changed. */
function similar(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

const ORDINALS: string[][] = [
  ['الاول', 'الاولي', 'اول', 'واحد', '1', 'first', 'one', 'a', 'ا', 'الف'],
  ['الثاني', 'الثانيه', 'ثاني', 'اثنان', 'اثنين', '2', 'second', 'two', 'b', 'ب', 'باء'],
  ['الثالث', 'الثالثه', 'ثالث', 'ثلاثه', '3', 'third', 'three', 'c', 'ج', 'جيم'],
  ['الرابع', 'الرابعه', 'رابع', 'اربعه', '4', 'fourth', 'four', 'd', 'د', 'دال'],
];

export function matchOption(transcript: string, options: { ar: string; en: string }[]): number | null {
  const said = normalize(transcript);
  if (!said) return null;
  const words = said.split(' ');

  // 1) the option's own text (exact, or contained in what was said / vice versa)
  const texts = options.map((o) => [normalize(o.ar), normalize(o.en)]);
  for (let k = 0; k < texts.length; k++) if (texts[k].includes(said)) return k;
  let best: { k: number; len: number } | null = null;
  texts.forEach((pair, k) => {
    for (const t of pair) {
      if (t && t.length >= 2 && said.includes(t) && (!best || t.length > best.len)) best = { k, len: t.length };
    }
  });
  if (best) return (best as { k: number }).k;

  // 2) letters / ordinals / numbers - only when the utterance is short ("الثاني", "B", "رقم 3")
  if (words.length <= 3) {
    for (let k = 0; k < Math.min(options.length, ORDINALS.length); k++) {
      if (words.some((w) => ORDINALS[k].includes(w))) return k;
    }
  }

  // 3) best word overlap with an option. Speech models make small spelling slips
  //    ("الزيطون" for "الزيتون"), so words also match without "ال" and with one letter wrong.
  let overlap: { k: number; score: number } | null = null;
  const saidStems = words.map(stem).filter((w) => w.length > 1);
  texts.forEach((pair, k) => {
    const optStems = pair.join(' ').split(' ').map(stem).filter((w) => w.length > 1);
    const score = saidStems.filter((w) => optStems.some((o) => similar(w, o))).length;
    if (score > 0 && (!overlap || score > overlap.score)) overlap = { k, score };
  });
  return overlap ? (overlap as { k: number }).k : null;
}
