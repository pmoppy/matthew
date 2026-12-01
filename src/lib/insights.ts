/**
 * "Ask ShelfScan" (admin preview): questions about the weekly sales extract.
 *
 * The figures are always worked out here, exactly, from the CSV ("tools":
 * top sellers, NPD, category, brands, risers/fallers). Today a simple keyword
 * matcher picks the tool; later Claude will pick the tool and word the answer,
 * but never do the arithmetic itself. Data: <library>/insights/sales-weekly.csv
 * (sample data for now).
 */
export interface SalesRow {
  week: string;
  product: string;
  brand: string;
  category: string;
  subcategory: string;
  npdLaunch: string;
  units: number;
  value: number;
  image?: string;
}

export interface Dataset {
  rows: SalesRow[];
  weeks: string[]; // oldest first
  base: string;
}

export interface ProductStat {
  product: string;
  brand: string;
  category: string;
  subcategory: string;
  units: number;
  prev: number;
  change: number | null; // fraction, e.g. 0.12
  npdWeek?: number;
  imageUrl?: string;
}

export type Block =
  | { type: 'text'; text: string }
  | { type: 'bars'; title: string; items: { label: string; value: number; change: number | null }[] }
  | { type: 'table'; title: string; columns: string[]; rows: (string | { change: number | null })[][] }
  | { type: 'products'; title: string; items: ProductStat[] }
  | { type: 'note'; text: string };

export interface Answer {
  blocks: Block[];
  source: string;
  followUps: string[];
}

export const SUGGESTED = [
  'What are the top sellers this week?',
  'What are the best NPD lines?',
  'How are soft drinks performing?',
  'Which brands are growing fastest?',
  "What's slowing down in crisps?",
];

function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c !== '')) out.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c !== '')) out.push(row);
  return out;
}

export function parseSales(text: string, base: string): Dataset {
  const [head, ...body] = parseCsv(text);
  const h = head.map((x) => x.trim().toLowerCase());
  const col = (n: string) => h.indexOf(n);
  const rows = body.map((r) => ({
    week: r[col('week')],
    product: r[col('product')],
    brand: r[col('brand')],
    category: r[col('category')],
    subcategory: r[col('subcategory')] ?? '',
    npdLaunch: col('npd_launch') >= 0 ? r[col('npd_launch')] : '',
    units: Number(r[col('units')]) || 0,
    value: Number(r[col('value')]) || 0,
    image: col('image') >= 0 ? r[col('image')] : undefined,
  }));
  const weeks = [...new Set(rows.map((r) => r.week))].sort();
  return { rows, weeks, base };
}

export async function loadSales(libraryBase: string): Promise<Dataset> {
  const base = new URL(`${libraryBase.replace(/\/+$/, '')}/insights/`, location.href).toString();
  const res = await fetch(`${base}sales-weekly.csv`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Sales data not found (${res.status})`);
  return parseSales(await res.text(), base);
}

export function weekLabel(w: string) {
  const d = new Date(`${w}T12:00:00`);
  return `w/c ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
}

const change = (now: number, prev: number) => (prev > 0 ? (now - prev) / prev : null);

/** Per-product totals for the latest week vs the week before. */
export function productStats(d: Dataset, filter: (r: SalesRow) => boolean = () => true): ProductStat[] {
  const cur = d.weeks[d.weeks.length - 1];
  const prev = d.weeks[d.weeks.length - 2];
  const m = new Map<string, ProductStat>();
  for (const r of d.rows) {
    if (!filter(r) || (r.week !== cur && r.week !== prev)) continue;
    const s =
      m.get(r.product) ??
      ({ product: r.product, brand: r.brand, category: r.category, subcategory: r.subcategory, units: 0, prev: 0, change: null } as ProductStat);
    if (r.week === cur) s.units += r.units;
    else s.prev += r.units;
    if (r.image) s.imageUrl = d.base + r.image;
    if (r.npdLaunch) s.npdWeek = Math.max(1, Math.floor((Date.parse(cur) - Date.parse(r.npdLaunch)) / (7 * 864e5)) + 1);
    m.set(r.product, s);
  }
  for (const s of m.values()) s.change = change(s.units, s.prev);
  return [...m.values()];
}

function groupBy(stats: ProductStat[], key: (s: ProductStat) => string) {
  const m = new Map<string, { units: number; prev: number }>();
  for (const s of stats) {
    const g = m.get(key(s)) ?? { units: 0, prev: 0 };
    g.units += s.units;
    g.prev += s.prev;
    m.set(key(s), g);
  }
  return [...m.entries()].map(([name, g]) => ({ name, ...g, change: change(g.units, g.prev) }));
}

const pct = (c: number | null) =>
  c === null ? 'new' : Math.round(c * 100) === 0 ? 'flat' : `${c >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(c * 100))}%`;
const n = (x: number) => x.toLocaleString();

// ---- question matching (stands in for the AI until it is connected) -----------------------------

const CATS: [RegExp, (s: ProductStat) => boolean, string][] = [
  [/energy/, (s) => s.subcategory === 'Energy', 'energy drinks'],
  [/\bcola\b/, (s) => s.subcategory === 'Cola', 'cola'],
  [/water/, (s) => s.subcategory === 'Water', 'water'],
  [/soft drinks?|drinks|beverage/, (s) => s.category === 'Soft drinks', 'soft drinks'],
  [/crisps?|snacks?/, (s) => s.category === 'Crisps', 'crisps'],
  [/confectioner|chocolate|sweets/, (s) => s.category === 'Confectionery', 'confectionery'],
];

function categoryOf(q: string) {
  for (const [rx, f, label] of CATS) if (rx.test(q)) return { f, label };
  return null;
}

export function answer(question: string, d: Dataset): Answer {
  const q = question.toLowerCase();
  const cur = d.weeks[d.weeks.length - 1];
  const prev = d.weeks[d.weeks.length - 2];
  const source = `From your extract ${weekLabel(cur)}${prev ? ` and ${weekLabel(prev)}` : ''}`;
  const all = productStats(d);
  // A brand named in the question narrows everything to that brand ("Why did Fanta drop?").
  const brand = [...new Set(all.map((s) => s.brand))]
    .sort((a, b) => b.length - a.length)
    .find((b) => new RegExp(`\\b${b.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(q));
  const cat = brand ? null : categoryOf(q);
  const scoped = brand ? all.filter((s) => s.brand === brand) : cat ? all.filter(cat.f) : all;
  const where = brand ? ` for ${brand}` : cat ? ` in ${cat.label}` : '';

  // "Why" questions: give the facts, and say plainly the reason isn't in the data.
  if (/\bwhy\b/.test(q)) {
    const rows = [...scoped].sort((a, b) => (a.change ?? 0) - (b.change ?? 0));
    return {
      blocks: [
        { type: 'note', text: 'Not in the data: the extract shows what sold, not why. Prices, promotions, stock and weather aren’t in it.' },
        {
          type: 'table',
          title: `What the data does show${where}`,
          columns: ['Product', 'Units', 'vs LW'],
          rows: rows.slice(0, 6).map((s) => [s.product, n(s.units), { change: s.change }]),
        },
      ],
      source,
      followUps: brand ? [`Top sellers for ${brand}`, 'Which brands are growing fastest?'] : SUGGESTED.slice(0, 3),
    };
  }
  const topN = /\b(top|best)\s*(20|twenty)\b/.test(q) ? 20 : /\b(top|best)\s*10\b/.test(q) ? 10 : 5;

  // NPD / new lines
  if (/\bnpd\b|new (lines?|products?|launch)|launch/.test(q)) {
    const npd = scoped.filter((s) => s.npdWeek !== undefined).sort((a, b) => b.units - a.units);
    if (!npd.length) return { blocks: [{ type: 'text', text: `There are no new lines${where} in this extract.` }], source, followUps: SUGGESTED.slice(0, 2) };
    const fastest = [...npd].sort((a, b) => (b.change ?? 0) - (a.change ?? 0))[0];
    return {
      blocks: [
        { type: 'products', title: `Best new lines${where}, ${weekLabel(cur)}`, items: npd.slice(0, topN) },
        {
          type: 'text',
          text: `${npd[0].product} leads in week ${npd[0].npdWeek} with ${n(npd[0].units)} units.${fastest !== npd[0] ? ` ${fastest.product} is the fastest riser (${pct(fastest.change)}).` : ''}`,
        },
      ],
      source: `${source} · NPD = launched in the last 12 weeks`,
      followUps: ['Only energy drinks NPD', 'Top sellers this week', 'Which brands are growing fastest?'],
    };
  }

  // Brands
  if (/brand/.test(q)) {
    const brands = groupBy(scoped, (s) => s.brand)
      .filter((b) => b.prev > 0)
      .sort((a, b) => (/(declin|slow|worst|fall|down)/.test(q) ? (a.change ?? 0) - (b.change ?? 0) : (b.change ?? 0) - (a.change ?? 0)));
    return {
      blocks: [
        {
          type: 'table',
          title: `Brands${where} by change vs last week`,
          columns: ['Brand', 'Units', 'vs LW'],
          rows: brands.slice(0, 8).map((b) => [b.name, n(b.units), { change: b.change }]),
        },
        { type: 'text', text: `${brands[0].name} is changing most (${pct(brands[0].change)}), on ${n(brands[0].units)} units this week.` },
      ],
      source,
      followUps: ['What are the best NPD lines?', 'How are soft drinks performing?'],
    };
  }

  // Slowing down / declining
  if (/(slow|declin|falling|worst|down|losing|drop)/.test(q)) {
    const down = scoped.filter((s) => s.change !== null && s.change < 0).sort((a, b) => (a.change ?? 0) - (b.change ?? 0));
    if (!down.length) return { blocks: [{ type: 'text', text: `Nothing${where} is down on last week.` }], source, followUps: SUGGESTED.slice(0, 3) };
    return {
      blocks: [
        { type: 'bars', title: `Biggest fallers${where}, ${weekLabel(cur)}`, items: down.slice(0, topN).map((s) => ({ label: s.product, value: s.units, change: s.change })) },
        { type: 'text', text: `${down[0].product} fell the most (${pct(down[0].change)}).` },
        { type: 'note', text: 'The extract shows what sold, not why: prices, promotions and stock aren’t in it.' },
      ],
      source,
      followUps: ['Which stores are out of stock?', 'Top sellers this week'],
    };
  }

  // Category performance
  if (cat && /(perform|doing|trend|how)/.test(q)) {
    const subs = groupBy(scoped, (s) => s.subcategory).sort((a, b) => b.units - a.units);
    const tot = subs.reduce((a, s) => ({ units: a.units + s.units, prev: a.prev + s.prev }), { units: 0, prev: 0 });
    const riser = [...scoped].sort((a, b) => b.units - b.prev - (a.units - a.prev))[0];
    const faller = [...scoped].sort((a, b) => a.units - a.prev - (b.units - b.prev))[0];
    return {
      blocks: [
        {
          type: 'table',
          title: `${cat.label[0].toUpperCase() + cat.label.slice(1)}: ${pct(change(tot.units, tot.prev))} vs last week`,
          columns: ['Sub-category', 'Units', 'vs LW'],
          rows: subs.map((s) => [s.name, n(s.units), { change: s.change }]),
        },
        {
          type: 'text',
          text: `Biggest gain: ${riser.product} (+${n(riser.units - riser.prev)} units).${faller.units < faller.prev ? ` Biggest drop: ${faller.product} (${pct(faller.change)}).` : ''}`,
        },
      ],
      source,
      followUps: [`What's slowing down in ${cat.label}?`, `Top sellers in ${cat.label}`, 'What are the best NPD lines?'],
    };
  }

  // Top sellers (default for "top"/"best"/"selling")
  if (/(top|best|sell|popular|biggest)/.test(q) || cat) {
    const top = [...scoped].sort((a, b) => b.units - a.units).slice(0, topN);
    const lastRank = new Map([...scoped].sort((a, b) => b.prev - a.prev).map((s, i) => [s.product, i + 1]));
    const climber = top.find((s, i) => (lastRank.get(s.product) ?? 99) > i + 1);
    return {
      blocks: [
        { type: 'bars', title: `Top ${top.length} sellers${where}, ${weekLabel(cur)}`, items: top.map((s) => ({ label: s.product, value: s.units, change: s.change })) },
        {
          type: 'text',
          text: `${top[0].product} is #1 (${pct(top[0].change)} on last week).${climber ? ` ${climber.product} climbed from #${lastRank.get(climber.product)} to #${top.indexOf(climber) + 1}.` : ''}`,
        },
      ],
      source: `Units sold, all stores · ${source.replace(/^From/, "from")}`,
      followUps: topN < 10 ? ['Show top 10', 'Only energy drinks', 'How are soft drinks performing?'] : ['What are the best NPD lines?', 'Which brands are growing fastest?'],
    };
  }

  return {
    blocks: [
      { type: 'text', text: "I can't answer that from this sales extract yet. Try one of these:" },
      { type: 'note', text: 'Demo mode: questions are matched to sample reports. The AI isn’t connected yet.' },
    ],
    source,
    followUps: SUGGESTED,
  };
}
