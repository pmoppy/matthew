/**
 * App language. Shopkeeper-facing screens are translated; product names, brand names and
 * admin screens stay in English.
 *
 * Text is looked up by its English wording: t('Take photo') → the translation, or the
 * English if there's none yet. Placeholders: t('{n} deals', { n: 3 }).
 * Changing language remounts the app (see main.tsx), so t() can be a plain function
 * and also be used from lib code.
 * Translations live in src/i18n/<code>.json and load on demand.
 */
export interface Lang {
  code: string;
  /** Name in its own language, as shown in the picker. */
  name: string;
  english: string;
  /** Locale for dates (month and day names). */
  locale: string;
  rtl?: boolean;
}

export const LANGS: Lang[] = [
  { code: 'en', name: 'English', english: 'English', locale: 'en-GB' },
  { code: 'hi', name: 'हिन्दी', english: 'Hindi', locale: 'hi-IN' },
  { code: 'ur', name: 'اردو', english: 'Urdu', locale: 'ur-PK', rtl: true },
  { code: 'pa', name: 'ਪੰਜਾਬੀ', english: 'Punjabi', locale: 'pa-IN' },
  { code: 'gu', name: 'ગુજરાતી', english: 'Gujarati', locale: 'gu-IN' },
  { code: 'bn', name: 'বাংলা', english: 'Bengali', locale: 'bn-BD' },
  { code: 'ta', name: 'தமிழ்', english: 'Tamil', locale: 'ta-IN' },
  { code: 'pl', name: 'Polski', english: 'Polish', locale: 'pl-PL' },
];

const KEY = 'shelfscan.lang';
let current: Lang = LANGS[0];
let dict: Record<string, string> = {};
const listeners = new Set<(code: string) => void>();

const loaders = import.meta.glob<{ default: Record<string, string> }>('../i18n/*.json');

function saved(): string {
  try {
    return localStorage.getItem(KEY) ?? 'en';
  } catch {
    return 'en';
  }
}

async function load(code: string) {
  const lang = LANGS.find((l) => l.code === code) ?? LANGS[0];
  let d: Record<string, string> = {};
  if (lang.code !== 'en') {
    const loader = loaders[`../i18n/${lang.code}.json`];
    if (loader) {
      try {
        d = (await loader()).default;
      } catch (e) {
        console.warn('Could not load language', lang.code, e);
      }
    }
  }
  current = lang;
  dict = d;
  document.documentElement.lang = lang.code;
  document.documentElement.dir = lang.rtl ? 'rtl' : 'ltr';
}

/** Load the saved language before the first render. */
export function initLang(): Promise<void> {
  return load(saved());
}

export async function setLang(code: string) {
  try {
    localStorage.setItem(KEY, code);
  } catch {
    /* private mode: still switch for this visit */
  }
  await load(code);
  for (const fn of listeners) fn(code);
}

export function onLangChange(fn: (code: string) => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function lang(): Lang {
  return current;
}

/** Translate an English phrase, filling {placeholders}. */
export function t(en: string, vars?: Record<string, string | number>): string {
  let s = dict[en] || en;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}

/** Singular or plural English phrase by count, then translated: tn(n, '{n} scan', '{n} scans'). */
export function tn(n: number, one: string, other: string, vars?: Record<string, string | number>): string {
  return t(n === 1 ? one : other, { n: num(n), ...vars });
}

/** Numbers: Western digits everywhere; Polish groups thousands with a space. */
export function num(n: number, opts?: Intl.NumberFormatOptions): string {
  return n.toLocaleString(current.code === 'pl' ? 'pl-PL' : 'en-GB', opts);
}

/** £ amounts: "£4.50", or "4,50 £" in Polish. */
export function gbp(n: number, decimals = true): string {
  const d = decimals && n % 1 !== 0 ? 2 : 0;
  if (current.code === 'pl') return `${num(n, { minimumFractionDigits: d, maximumFractionDigits: d })} £`;
  return `£${num(n, { minimumFractionDigits: d, maximumFractionDigits: d })}`;
}

/** Dates with month and day names in the app language, Western digits. */
export function date(at: number | Date, opts: Intl.DateTimeFormatOptions): string {
  const d = typeof at === 'number' ? new Date(at) : at;
  try {
    return d.toLocaleString(`${current.locale}-u-nu-latn`, opts);
  } catch {
    return d.toLocaleString('en-GB', opts);
  }
}

/** Swap £ amounts inside an English phrase for the app's money format ("Save £5" → "Oszczędź 5 £" after t()). */
function money(s: string) {
  return s.replace(/£(\d+(?:\.\d+)?)/g, (_, v) => gbp(Number(v)));
}

/**
 * Offer wording from the offers feed ("Save £5", "£8 off", "3 for £30", "Save £4 on 2"),
 * translated by pattern so new offers need no extra work.
 */
export function offerText(s: string): string {
  if (current.code === 'en') return s;
  const pats: [RegExp, string][] = [
    [/^Save £([\d.]+) on (\d+)$/i, 'Save {amount} on {n}'],
    [/^Save £([\d.]+)$/i, 'Save {amount}'],
    [/^£([\d.]+) off$/i, '{amount} off'],
    [/^(\d+) for £([\d.]+)$/i, '{n} for {amount}'],
  ];
  for (const [rx, key] of pats) {
    const m = s.match(rx);
    if (!m) continue;
    if (key === '{n} for {amount}') return t(key, { n: m[1], amount: gbp(Number(m[2])) });
    return t(key, { amount: gbp(Number(m[1])), n: m[2] ?? '' });
  }
  return money(s);
}

/** Pack sizes: "Case of 24 × 250ml" → translated "Case of {n} × {size}". */
export function packText(s: string): string {
  if (current.code === 'en') return s;
  const m = s.match(/^(Case|Box|Outer|Tray|Pack) of (\d+) × (.+)$/i);
  if (!m) return s;
  const kind = m[1][0].toUpperCase() + m[1].slice(1).toLowerCase();
  return t(`${kind} of {n} × {size}`, { n: m[2], size: m[3] });
}

/** Progress messages from the scanning code: "Finding products (2/6)" → translated text + " (2/6)". */
export function tMsg(msg: string): string {
  const m = msg.match(/^(.*?)\s*(\(\d+\/\d+\))$/);
  return m ? `${t(m[1])} ${m[2]}` : t(msg);
}

/**
 * Text built at run time (progress, photo warnings, categories, statuses…), listed here so the
 * key extractor finds it. Keep in step with the code that produces it.
 */
export const RUNTIME_KEYS = [
  'Finding products',
  'Learning product images',
  'Downloading product fingerprints',
  'Product library ready',
  'Downloading detector model',
  'Downloading recognition model',
  'Recognising products',
  'Checking product library',
  'Downloading product detector',
  'Downloading recognition model',
  'Loading product library',
  'Preparing product library',
  'Updating product library',
  'The photo looks blurry. Hold steady and tap to focus before taking it.',
  'The photo is quite dark. Move closer or turn off any filters.',
  'The photo is over-exposed. Avoid glare from lights and glass doors.',
  'The image resolution is low. Use the camera rather than a screenshot if you can.',
  "The product library isn't loaded, so products can't be named.",
  'Top seller',
  'Slow seller',
  'Unsure, tap to check',
  'Core range',
  'Other product',
  'Not identified',
  'Empty space',
  'On plan',
  'On plan, too few facings',
  'Not on plan',
  'Soft drinks',
  'Crisps',
  'Confectionery',
  'Snacks',
  'Biscuits',
  'Grocery',
  'Energy',
  'Cola',
  'Water',
  'Sports',
  'Flavoured',
  'Beer & cider',
  'Spirits & mixed',
  'Wine',
  'Dairy & chilled',
  'Hot drinks',
  'Tobacco & vapes',
  'Frozen & ice cream',
  'Household & health',
  'Planogram',
  'Advert',
  'NPD',
  'Good morning',
  'Good afternoon',
  'Good evening',
  'Good morning, {name}',
  'Good afternoon, {name}',
  'Good evening, {name}',
  'Save {amount} on {n}',
  'Save {amount}',
  '{amount} off',
  '{n} for {amount}',
  'Case of {n} × {size}',
  'Box of {n} × {size}',
  'Outer of {n} × {size}',
  'Tray of {n} × {size}',
  'Pack of {n} × {size}',
  'Product not clear in the photo',
  'Product not visible in the photo',
  'Pick your store on the home screen',
];
