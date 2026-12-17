/**
 * Top sellers and Top NPD for retailers, from <library>/insights/rankings.csv
 * (sample data until real sales arrive; see scripts/insights/make_mock_rankings.py).
 */
import { parseCsv } from './sales';

export type Period = 'ytd' | '12w' | '4w';
export type NpdSort = 'rate' | 'total';

export interface RankRow {
  product: string;
  brand: string;
  category: string;
  npdLaunch: string;
  ytd: number;
  w12: number;
  w4: number;
  prevRank: number | null;
  stores: number;
  imageUrl?: string;
  /** 6-digit wholesale product code. */
  productId?: string;
  /** Wholesale pack, e.g. "Case of 24 × 250ml", and its cost in £. */
  caseSize?: string;
  caseCost?: number;
  /** EAN-13 of the single unit. */
  barcode?: string;
}

export interface Rankings {
  weekEnding: string;
  rows: RankRow[];
  categories: string[];
}

export interface Ranked extends RankRow {
  rank: number;
  units: number;
  /** Places up (+) or down (−) since a month ago; null = new to the ranking. Year to date only. */
  move: number | null;
  isNpd: boolean;
  /** NPD: whole weeks on sale, sales per store per week, and % change in that rate over the last 4 weeks. */
  weeks?: number;
  rate?: number;
  trend?: number | null;
}

/** New lines launched in the last 12 weeks count as NPD. */
export const NPD_WEEKS = 12;
export const TOP_N = 20;

export async function loadRankings(libraryBase: string): Promise<Rankings> {
  const base = new URL(`${libraryBase.replace(/\/+$/, '')}/insights/`, location.href).toString();
  const res = await fetch(`${base}rankings.csv`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Rankings not found (${res.status})`);
  return parseRankings(await res.text(), base);
}

export function parseRankings(text: string, base: string): Rankings {
  const [head, ...body] = parseCsv(text);
  const h = head.map((x) => x.trim().toLowerCase());
  const get = (r: string[], k: string) => (h.indexOf(k) >= 0 ? (r[h.indexOf(k)] ?? '').trim() : '');
  const rows: RankRow[] = body
    .filter((r) => get(r, 'product'))
    .map((r) => ({
      product: get(r, 'product'),
      brand: get(r, 'brand'),
      category: get(r, 'category'),
      npdLaunch: get(r, 'npd_launch'),
      ytd: Number(get(r, 'units_ytd')) || 0,
      w12: Number(get(r, 'units_12w')) || 0,
      w4: Number(get(r, 'units_4w')) || 0,
      prevRank: get(r, 'prev_rank') ? Number(get(r, 'prev_rank')) : null,
      stores: Number(get(r, 'stores')) || 0,
      imageUrl: get(r, 'image') ? base + get(r, 'image') : undefined,
      productId: get(r, 'product_id') || undefined,
      caseSize: get(r, 'case_size') || undefined,
      caseCost: get(r, 'case_cost') ? Number(get(r, 'case_cost')) : undefined,
      barcode: get(r, 'barcode') || undefined,
    }));
  const weekEnding = body.length ? get(body[0], 'week_ending') : '';
  return { weekEnding, rows, categories: [...new Set(rows.map((r) => r.category))] };
}

function weeksSince(launch: string, weekEnding: string) {
  const ms = Date.parse(`${weekEnding}T12:00:00`) - Date.parse(`${launch}T12:00:00`);
  return Math.max(1, Math.floor(ms / (7 * 864e5)));
}

function npdInfo(r: RankRow, weekEnding: string) {
  if (!r.npdLaunch) return { isNpd: false };
  const weeks = weeksSince(r.npdLaunch, weekEnding);
  if (weeks > NPD_WEEKS) return { isNpd: false };
  const stores = Math.max(1, r.stores);
  const rate = r.w12 / stores / weeks; // launched inside the 12-week window: 12-week sales = sales since launch
  let trend: number | null = null;
  if (weeks > 4) {
    const recent = r.w4 / stores / 4;
    const earlier = (r.w12 - r.w4) / stores / (weeks - 4);
    trend = earlier > 0 ? (recent - earlier) / earlier : null;
  }
  return { isNpd: true, weeks, rate, trend };
}

/** Weeks in the period, or fewer if the line launched part-way through it. */
function weeksOnSale(r: RankRow, period: Period, weekEnding: string) {
  const end = new Date(`${weekEnding}T12:00:00`);
  const full =
    period === 'ytd' ? Math.max(1, Math.ceil((end.getTime() - new Date(end.getFullYear(), 0, 1).getTime()) / (7 * 864e5))) : period === '12w' ? 12 : 4;
  return r.npdLaunch ? Math.min(full, weeksSince(r.npdLaunch, weekEnding)) : full;
}

/**
 * Top sellers in a category ('' = all) for the period, ranked by rate of sale (units per store
 * per week on sale, so lines in fewer stores or launched part-way through aren't penalised)
 * or by total units.
 */
export function topSellers(d: Rankings, category: string, period: Period, sort: NpdSort = 'rate', n = TOP_N): Ranked[] {
  const units = (r: RankRow) => (period === 'ytd' ? r.ytd : period === '12w' ? r.w12 : r.w4);
  const rows = d.rows.filter((r) => !category || r.category === category);
  // Movement uses last month's category ranking by units, so it's only shown for that view.
  const showMove = period === 'ytd' && !!category && sort === 'total';
  return rows
    .map((r) => {
      const npd = npdInfo(r, d.weekEnding);
      return { ...r, ...npd, units: units(r), rate: units(r) / Math.max(1, r.stores) / weeksOnSale(r, period, d.weekEnding) };
    })
    .sort((a, b) => (sort === 'rate' ? b.rate - a.rate : b.units - a.units))
    .slice(0, n)
    .map((r, i) => ({ ...r, rank: i + 1, move: showMove && r.prevRank ? r.prevRank - (i + 1) : null }));
}

/** New lines only, ranked by sales per store per week since launch (fair to newer launches) or by total. */
export function topNpd(d: Rankings, category: string, sort: NpdSort, n = TOP_N): Ranked[] {
  return d.rows
    .filter((r) => !category || r.category === category)
    .map((r) => ({ ...r, units: r.w12, move: null, ...npdInfo(r, d.weekEnding) }))
    .filter((r) => r.isNpd)
    .sort((a, b) => (sort === 'rate' ? (b.rate ?? 0) - (a.rate ?? 0) : b.units - a.units))
    .slice(0, n)
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

/** Products each store currently sells (sold in the last 4 weeks), by store name. */
export type Ranging = Map<string, Set<string>>;

/** Sold within this many days counts as currently selling. */
export const SELLING_DAYS = 28;

export async function loadRanging(libraryBase: string, weekEnding: string): Promise<Ranging> {
  const base = new URL(`${libraryBase.replace(/\/+$/, '')}/insights/`, location.href).toString();
  const res = await fetch(`${base}store-ranging.csv`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Store ranging not found (${res.status})`);
  return parseRanging(await res.text(), weekEnding);
}

export function parseRanging(text: string, weekEnding: string): Ranging {
  const [head, ...body] = parseCsv(text);
  const h = head.map((x) => x.trim().toLowerCase());
  const [si, pi, li] = ['store', 'product', 'last_sold'].map((k) => h.indexOf(k));
  const cutoff = weekEnding ? Date.parse(`${weekEnding}T12:00:00`) - SELLING_DAYS * 864e5 : -Infinity;
  const out: Ranging = new Map();
  for (const r of body) {
    const store = (r[si] ?? '').trim();
    const product = (r[pi] ?? '').trim();
    if (!store || !product) continue;
    const last = li >= 0 && r[li] ? Date.parse(`${r[li].trim()}T12:00:00`) : NaN;
    if (!Number.isNaN(last) && last < cutoff) continue;
    const key = store.toLowerCase();
    if (!out.has(key)) out.set(key, new Set());
    out.get(key)!.add(product.toLowerCase());
  }
  return out;
}
