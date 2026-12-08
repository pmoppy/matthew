import { useEffect, useState } from 'react';
import { join, sources } from './media';
import { lang, num, t } from './i18n';

/**
 * Retailer coupons: wholesaler offers (e.g. "buy 2 cases of Monster, save £5")
 * a retailer can pick and turn into a pre-filled order basket. The list is
 * media/coupons.json, read live like the media hub, so campaigns change
 * without an app update. Prices and offers in the starter file are samples.
 */
export interface Coupon {
  id: string;
  brand: string;
  title: string;
  /** Short headline on the coupon ("Save £5", "3 for £30"). */
  offer: string;
  product: string;
  pack: string;
  casePrice: number;
  /** Cases needed for the coupon to apply. */
  minCases: number;
  /** Saving in £ when at least minCases are ordered. */
  saving: number;
  ends?: string;
  image?: string;
  colour?: string;
  /** Paid placement: shown first, with a star, under "Featured offers". */
  featured?: boolean;
  /** Short label shown instead of the best-seller badge, e.g. "NPD" for a new product launch. */
  label?: string;
  /** Best-seller position to show when the product isn't in the sales ranking. */
  bestSeller?: { rank: number; category: string };
  /** Other recognition-library names for the product (used to spot it in redeem photos). */
  match?: string[];
  /** Matching Amazon UK listing (proof of concept): ASIN and how many Amazon packs make one case. */
  amazon?: { asin: string; perCase?: number; pack?: string };
  /** The offer to promote in the pop-up when the app opens. */
  popup?: boolean;
  /** Translated wording per language code, e.g. { "pl": { "title": "…" } }. Product names stay in English. */
  i18n?: Record<string, { title?: string }>;
  imageUrl?: string;
}

/** The offers plus the retailer's cashback balance. */
export interface CouponFeed {
  coupons: Coupon[];
  balance: number;
  balanceNote?: string;
}

const LIST_KEY = 'shelfscan.coupons.v2';
const BASKET_KEY = 'shelfscan.basket';

function valid(c: unknown): c is Coupon {
  const x = c as Coupon;
  return !!x && typeof x.id === 'string' && typeof x.title === 'string' && typeof x.casePrice === 'number' && x.minCases > 0;
}

const EMPTY: CouponFeed = { coupons: [], balance: 0 };

function cached(): CouponFeed {
  try {
    const v = JSON.parse(localStorage.getItem(LIST_KEY) ?? 'null') as CouponFeed | null;
    return v && Array.isArray(v.coupons) ? { ...v, coupons: v.coupons.filter(valid) } : EMPTY;
  } catch {
    return EMPTY;
  }
}

/** Featured (paid) offers first, then the rest in file order; expired ones dropped. */
function current(feed: CouponFeed): CouponFeed {
  const today = new Date().toISOString().slice(0, 10);
  const live = feed.coupons.filter((c) => !c.ends || c.ends >= today);
  return { ...feed, coupons: [...live.filter((c) => c.featured), ...live.filter((c) => !c.featured)] };
}

let loading: Promise<CouponFeed> | null = null;

/** Live list first, then the last list seen, then the one built into the app. Expired coupons are dropped. */
export function fetchCoupons(libraryBase: string): Promise<CouponFeed> {
  loading ??= (async () => {
    for (const base of sources(libraryBase)) {
      try {
        const res = await fetch(`${base}/coupons.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) continue;
        const body = (await res.json()) as { coupons?: unknown[]; balance?: number; balanceNote?: string };
        const feed: CouponFeed = {
          coupons: (body.coupons ?? []).filter(valid).map((c) => ({ ...c, imageUrl: c.image ? join(base, c.image) : undefined })),
          balance: typeof body.balance === 'number' ? body.balance : 0,
          balanceNote: body.balanceNote,
        };
        try {
          localStorage.setItem(LIST_KEY, JSON.stringify(feed));
        } catch {
          /* ignore */
        }
        return current(feed);
      } catch {
        /* offline: try the next source */
      }
    }
    return current(cached());
  })();
  return loading;
}

export function useCoupons(libraryBase: string): CouponFeed {
  const [list, setList] = useState<CouponFeed>(() => current(cached()));
  useEffect(() => {
    let live = true;
    fetchCoupons(libraryBase).then((l) => live && setList(l));
    return () => {
      live = false;
    };
  }, [libraryBase]);
  return list;
}

/** Basket: coupon id -> cases. */
export type Basket = Record<string, number>;

export function loadBasket(): Basket {
  try {
    return JSON.parse(localStorage.getItem(BASKET_KEY) ?? '{}') as Basket;
  } catch {
    return {};
  }
}

export function saveBasket(b: Basket) {
  try {
    localStorage.setItem(BASKET_KEY, JSON.stringify(b));
  } catch {
    /* ignore */
  }
}

export interface BasketLine {
  coupon: Coupon;
  cases: number;
  cost: number;
  /** Saving applied (0 when fewer than minCases). */
  saving: number;
}

export function basketLines(basket: Basket, coupons: Coupon[]): BasketLine[] {
  return coupons
    .filter((c) => basket[c.id] > 0)
    .map((c) => {
      const cases = basket[c.id];
      return { coupon: c, cases, cost: cases * c.casePrice, saving: cases >= c.minCases ? c.saving : 0 };
    });
}

export function basketTotals(lines: BasketLine[]) {
  const subtotal = lines.reduce((n, l) => n + l.cost, 0);
  const savings = lines.reduce((n, l) => n + l.saving, 0);
  return { subtotal, savings, total: subtotal - savings, cases: lines.reduce((n, l) => n + l.cases, 0) };
}

/**
 * DEMO: the opening pop-up shows on every app start, with a different random
 * offer each time, so it can be shown off. Set to false for real use: it then
 * shows the offer marked "popup" (else the first featured one) and stops once
 * the rep has tapped Close on it.
 */
export const POPUP_EVERY_TIME = true;
/** Switched off: no offer pop-up when the app opens. Set to true to bring it back. */
export const OPENING_POPUP = false;
const DISMISSED = 'shelfscan.popupDismissed';

/** The offer for the opening pop-up, or null if there is none (or it was closed before). */
export function popupOffer(coupons: Coupon[]): Coupon | null {
  if (!OPENING_POPUP) return null;
  if (POPUP_EVERY_TIME) return randomOffer(coupons);
  const c = coupons.find((x) => x.popup) ?? coupons.find((x) => x.featured) ?? null;
  if (!c) return null;
  try {
    const seen = JSON.parse(localStorage.getItem(DISMISSED) ?? '[]') as string[];
    return seen.includes(c.id) ? null : c;
  } catch {
    return c;
  }
}

/** DEMO: a different random offer each time (never the same one twice in a row). */
function randomOffer(coupons: Coupon[]): Coupon | null {
  if (!coupons.length) return null;
  const LAST = 'shelfscan.popupLast';
  let last: string | null = null;
  try {
    last = localStorage.getItem(LAST);
  } catch {
    /* ignore */
  }
  const pool = coupons.length > 1 ? coupons.filter((c) => c.id !== last) : coupons;
  const pick = pool[Math.floor(Math.random() * pool.length)];
  try {
    localStorage.setItem(LAST, pick.id);
  } catch {
    /* ignore */
  }
  return pick;
}

export function dismissPopup(id: string) {
  try {
    const seen = JSON.parse(localStorage.getItem(DISMISSED) ?? '[]') as string[];
    localStorage.setItem(DISMISSED, JSON.stringify([...new Set([...seen, id])].slice(-100)));
  } catch {
    /* ignore */
  }
}

export interface BestSeller {
  rank: number;
  category?: string;
}

/** "1st", "2nd", "3rd", "11th"... */
export function ordinal(n: number): string {
  const t = n % 100;
  if (t >= 11 && t <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
}

/** Only shown when it reassures: a top-20 seller in its category. */
export function bestSellerText(b?: BestSeller): string | null {
  if (!b || !(b.rank > 0) || b.rank > 20) return null;
  if (lang().code === 'en') return `${ordinal(b.rank)} best seller${b.category ? ` in ${b.category}` : ''}`;
  return b.category ? t('No. {n} best seller in {category}', { n: b.rank, category: t(b.category) }) : t('No. {n} best seller', { n: b.rank });
}

/** The offer's title in the app language when the feed has one, otherwise English. */
export function couponTitle(c: Coupon): string {
  const code = lang().code;
  if (code === 'en') return c.title;
  // Titles are English sentences ("Buy 4 boxes of …"). Without a translation in the feed, show the
  // product name alone: the minimum and pack size appear translated on the line below.
  return c.i18n?.[code]?.title || c.product || c.title;
}

/**
 * Proof of concept: one Amazon UK link that adds every basket line (that has
 * an Amazon listing) to the retailer's own Amazon basket. They sign in on
 * Amazon as usual; we never see their login. Coupon prices don't apply there.
 */
export function amazonBasketUrl(lines: BasketLine[]): { url: string; count: number; missing: string[] } | null {
  const params: string[] = [];
  const missing: string[] = [];
  let n = 0;
  for (const l of lines) {
    const a = l.coupon.amazon;
    if (!a?.asin) {
      missing.push(l.coupon.product);
      continue;
    }
    n++;
    params.push(`ASIN.${n}=${encodeURIComponent(a.asin)}`, `Quantity.${n}=${Math.max(1, l.cases * (a.perCase ?? 1))}`);
  }
  if (!n) return null;
  return { url: `https://www.amazon.co.uk/gp/aws/cart/add.html?${params.join('&')}`, count: n, missing };
}

/** £ with pence, in the app's number format ("£4.50", Polish "4,50 £"). */
export const money = (n: number) =>
  lang().code === 'pl' ? `${num(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\u00a0£` : `£${n.toFixed(2)}`;
/** Orders go to the wholesaler in English. */
const moneyEn = (n: number) => `£${n.toFixed(2)}`;

/** Plain-text order to send to the wholesaler (share sheet / clipboard). */
export function orderText(lines: BasketLine[], store?: string): string {
  const t = basketTotals(lines);
  return [
    `Order${store ? ` for ${store}` : ''} (ShelfScan)`,
    '',
    ...lines.map(
      (l) =>
        `${l.cases} x ${l.coupon.product} (${l.coupon.pack}) ${moneyEn(l.cost)}${l.saving ? `  coupon "${l.coupon.offer}": -${moneyEn(l.saving)}` : ''}`,
    ),
    '',
    `Subtotal ${moneyEn(t.subtotal)}`,
    `Coupon savings -${moneyEn(t.savings)}`,
    `Total ${moneyEn(t.total)}`,
  ].join('\n');
}

/** The offer for a product, if there is one (its name or one of the offer's match names, ignoring '&'/'and'). */
export function offerForProduct(product: string, offers: Coupon[]): Coupon | undefined {
  const key = (s: string) =>
    s
      .toLowerCase()
      .replace(/&|\band\b/g, ' ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const p = key(product);
  return offers.find((o) => [o.product, ...(o.match ?? [])].some((m) => key(m) === p));
}
