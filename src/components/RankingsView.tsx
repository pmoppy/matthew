import { ArrowLeft, Check, CircleSlash, CircleCheck, ChevronDown, ChevronRight, ListPlus, Loader2, Package, Plus, Share2, Sparkles, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { offerForProduct, type Coupon } from '../lib/coupons';
import { date, gbp, num, offerText, packText, t, tn } from '../lib/i18n';
import { loadRanging, loadRankings, NPD_WEEKS, type Ranging, topNpd, topSellers, type NpdSort, type Period, type Ranked, type Rankings } from '../lib/rankings';
import type { ShoppingList } from '../lib/shopping';
import { eanModules } from '../lib/ean';
import { StorePicker } from './StorePicker';
import { LanguageButton } from './LanguagePicker';

export type RankMode = 'top' | 'npd';

let cache: { base: string; data: Rankings } | null = null;

let rangingCache: { base: string; data: Ranging } | null = null;

/** Which products each store sells; loaded once, after the rankings (it needs their week). */
function useRanging(libraryBase: string, weekEnding: string | undefined) {
  const [data, setData] = useState<Ranging | null>(rangingCache?.base === libraryBase ? rangingCache.data : null);
  useEffect(() => {
    if (weekEnding === undefined || rangingCache?.base === libraryBase) return;
    let live = true;
    loadRanging(libraryBase, weekEnding)
      .then((d) => {
        rangingCache = { base: libraryBase, data: d };
        if (live) setData(d);
      })
      .catch(() => live && setData(new Map()));
    return () => {
      live = false;
    };
  }, [libraryBase, weekEnding]);
  return data;
}

/** Loads the rankings once per app session (they change weekly). */
export function useRankings(libraryBase: string) {
  const [data, setData] = useState<Rankings | null>(cache?.base === libraryBase ? cache.data : null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (cache?.base === libraryBase) return;
    let live = true;
    loadRankings(libraryBase)
      .then((d) => {
        cache = { base: libraryBase, data: d };
        if (live) setData(d);
      })
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [libraryBase]);
  return { data, error };
}

/** A ranking row as a shopping-list line, keeping the wholesale code and case cost for sharing. */
const item = (r: Ranked) => ({ name: r.product, category: r.category, rank: r.rank, productId: r.productId, caseSize: r.caseSize, caseCost: r.caseCost });

/** A scannable EAN-13: bars, with the digits underneath in the usual 1-6-6 groups. */
function EanBars({ code }: { code: string }) {
  const m = eanModules(code);
  if (!m) return <span className="rk-ean-bad">{code}</span>;
  const guard = new Set([0, 1, 2, 45, 46, 47, 48, 49, 92, 93, 94]);
  return (
    <svg className="rk-ean" viewBox="-9 0 113 66" role="img" aria-label={`EAN ${code}`}>
      <rect x="-9" y="0" width="113" height="66" fill="#fff" />
      {[...m].map((b, i) => (b === '1' ? <rect key={i} x={i} y="2" width="1" height={guard.has(i) ? 56 : 51} fill="#000" /> : null))}
      <g fontFamily="ui-monospace, monospace" fontSize="8" fill="#000" textAnchor="middle">
        <text x="-4.5" y="62">{code[0]}</text>
        <text x="24" y="62" letterSpacing="1.6">{code.slice(1, 7)}</text>
        <text x="70" y="62" letterSpacing="1.6">{code.slice(7)}</text>
      </g>
    </svg>
  );
}

function Move({ r }: { r: Ranked }) {
  if (r.move === null) return r.isNpd && !r.prevRank ? <span className="rk-new">{t('New')}</span> : null;
  if (r.move === 0) return <span className="rk-flat">–</span>;
  return r.move > 0 ? <span className="rk-up">▲ {r.move}</span> : <span className="rk-down">▼ {-r.move}</span>;
}

function Trend({ c }: { c: number | null | undefined }) {
  if (c === null || c === undefined) return <span className="rk-new">{t('New')}</span>;
  const p = Math.round(c * 100);
  if (Math.abs(p) < 2) return <span className="rk-flat">{t('steady')}</span>;
  return p > 0 ? <span className="rk-up">▲ {p}%</span> : <span className="rk-down">▼ {-p}%</span>;
}

/** Top 20 sellers by category, and the best new lines (NPD). Product names stay in English. */
export function RankingsView({
  libraryBase,
  initial,
  offers,
  onOpenOffer,
  list,
  onOpenList,
  store,
  onStoreChange,
  onClose,
  head,
  children,
}: {
  libraryBase: string;
  initial: RankMode;
  offers: Coupon[];
  onOpenOffer: (id: string) => void;
  /** The shared shopping list: products can be added from the rankings, then shared from the list. */
  list: ShoppingList;
  onOpenList: () => void;
  /** The store being visited (shared with the home screen), to flag what it doesn't sell. */
  store: string;
  onStoreChange: (v: string) => void;
  onClose?: () => void;
  /** Replaces the back-button header (the Top sellers portal opens straight onto this screen). */
  head?: ReactNode;
  /** Extra content under the list (the portal's sign-out and version line). */
  children?: ReactNode;
}) {
  const { data, error } = useRankings(libraryBase);
  const ranging = useRanging(libraryBase, data?.weekEnding);
  /** Products this store sells, or null when there's no store or no sales data for it. */
  const selling = (store && ranging?.get(store.trim().toLowerCase())) || null;
  const [gapsOnly, setGapsOnly] = useState(false);
  const [mode, setMode] = useState<RankMode>(initial);
  const [cat, setCat] = useState('');
  const [period, setPeriod] = useState<Period>('ytd');
  const [sort, setSort] = useState<NpdSort>('rate');
  /** The one row turned over to show its barcode (turning another turns this one back). */
  const [flipped, setFlipped] = useState<string | null>(null);

  // Top sellers open on the first category (Soft drinks); NPD opens on all categories.
  useEffect(() => {
    if (data && initial === 'top' && !cat) setCat(data.categories[0] ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const rows = useMemo(() => {
    if (!data) return [];
    return mode === 'top' ? topSellers(data, cat, period, sort) : topNpd(data, cat, sort);
  }, [data, mode, cat, period, sort]);
  const sells = (r: Ranked) => !!selling?.has(r.product.toLowerCase());
  const gaps = selling ? rows.filter((r) => !sells(r)) : [];
  const shown = selling && gapsOnly ? gaps : rows;

  const to = data?.weekEnding ? new Date(`${data.weekEnding}T12:00:00`) : null;
  const from =
    to && (period === 'ytd' ? new Date(to.getFullYear(), 0, 1) : new Date(to.getTime() - (period === '12w' ? 12 : 4) * 7 * 864e5 + 864e5));
  const range = to && from ? `${date(from, { day: 'numeric', month: 'short' })} – ${date(to, { day: 'numeric', month: 'short' })}` : '';

  return (
    <div className={`cp-screen rk-screen ${head ? 'rk-home' : ''}`} role={head ? undefined : 'dialog'} aria-label={mode === 'top' ? t('Top sellers') : t('Top NPD')}>
      {head ?? <header className="cp-head">
        <button className="btn ghost icon-only" onClick={onClose} aria-label={t('Back')}>
          <ArrowLeft size={20} className="flip-rtl" />
        </button>
        <h2 className="tool-title">{mode === 'top' ? t('Top sellers') : t('Top NPD')}</h2>
        <LanguageButton />
      </header>}
      <div className="cp-body rk-body">
        <div className="rk-seg" role="tablist">
          <button role="tab" aria-selected={mode === 'top'} className={mode === 'top' ? 'on' : ''} onClick={() => setMode('top')}>
            <Trophy size={16} /> {t('Top sellers')}
          </button>
          <button role="tab" aria-selected={mode === 'npd'} className={mode === 'npd' ? 'on' : ''} onClick={() => setMode('npd')}>
            <Sparkles size={16} /> {t('Top NPD')}
          </button>
        </div>

        <div className="rk-store">
          <StorePicker value={store} onChange={onStoreChange} compact />
          {store && ranging && !selling && <p className="muted small">{t('No sales data for this store yet.')}</p>}
          {!store && <p className="muted small">{t('Pick your store to see which of these it sells.')}</p>}
        </div>

        <div className="rk-filters">
          {mode === 'top' ? (
            <label className="rk-select">
              <select value={period} onChange={(e) => setPeriod(e.target.value as Period)} aria-label={t('Period')}>
                <option value="ytd">{t('Year to date')}</option>
                <option value="12w">{t('Last 12 weeks')}</option>
                <option value="4w">{t('Last 4 weeks')}</option>
              </select>
              <ChevronDown size={15} />
            </label>
          ) : (
            <span className="rk-select static">{t('Launched in the last {n} weeks', { n: NPD_WEEKS })}</span>
          )}
          <label className="rk-select plain">
            <select value={sort} onChange={(e) => setSort(e.target.value as NpdSort)} aria-label={t('Rank by')}>
              <option value="rate">{t('Rate of sale')}</option>
              <option value="total">{t('Total sales')}</option>
            </select>
            <ChevronDown size={14} />
          </label>
        </div>

        <div className="rk-chips">
          <button className={`chip ${cat === '' ? 'on' : ''}`} onClick={() => setCat('')}>
            {t('All')}
          </button>
          {data?.categories.map((c) => (
            <button key={c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>
              {t(c)}
            </button>
          ))}
        </div>

        {!data && !error && (
          <p className="muted rk-wait">
            <Loader2 size={16} className="spin" /> {t('Loading…')}
          </p>
        )}
        {error && <div className="notice error">{t("Couldn't load the rankings. Check your connection and try again.")}</div>}
        {data && !rows.length && <p className="muted rk-wait">{mode === 'npd' ? t('No new lines here right now.') : t('No sales here yet.')}</p>}

        {rows.length > 0 && selling && (
          <div className="rk-stock-sum">
            <span>
              <b>{t('Sells {n} of {total}', { n: rows.length - gaps.length, total: rows.length })}</b>
              <small>{gaps.length ? tn(gaps.length, '{n} not stocked', '{n} not stocked') : t('Stocks them all')}</small>
            </span>
            {gaps.length > 0 && (
              <button className={`chip ${gapsOnly ? 'on' : ''}`} onClick={() => setGapsOnly((v) => !v)} aria-pressed={gapsOnly}>
                <CircleSlash size={14} /> {t('Not stocked only')}
              </button>
            )}
          </div>
        )}

        {rows.length > 0 && (selling ? gaps.length > 0 : true) && (
          <button
            className="btn ghost rk-addall"
            disabled={(selling ? gaps : rows.slice(0, 10)).every((r) => list.has(r.product))}
            onClick={() => list.add((selling ? gaps : rows.slice(0, 10)).map(item))}
          >
            <ListPlus size={17} />
            {(selling ? gaps : rows.slice(0, 10)).every((r) => list.has(r.product))
              ? t('All on your shopping list')
              : selling
                ? t('Add {n} not stocked to shopping list', { n: gaps.length })
                : t('Add top {n} to shopping list', { n: Math.min(10, rows.length) })}
          </button>
        )}

        {shown.length > 0 && (
          <ol className="rk-list">
            {shown.map((r) => {
              const offer = offerForProduct(r.product, offers);
              return (
                <li key={r.product} className={`rk-card ${flipped === r.product ? 'flipped' : ''} ${selling && !sells(r) ? 'gap' : ''}`}>
                  <div className="rk-flip">
                  <div className="rk-item rk-front" aria-hidden={flipped === r.product}>
                    {r.barcode && (
                      // Dog-eared corner: the card's back (the barcode) peeking out, to be turned over.
                      <button className="rk-peel" onClick={() => setFlipped(r.product)} aria-label={t('Show barcode')} title={t('Show barcode')}>
                        <span className="rk-peel-under" />
                        <span className="rk-peel-flap">
                          <span />
                        </span>
                      </button>
                    )}
                  <span className={`rk-rank ${r.rank <= 3 ? `m${r.rank}` : ''}`}>{r.rank}</span>
                  <span className="rk-img">{r.imageUrl ? <img src={r.imageUrl} alt="" loading="lazy" /> : <Package size={22} />}</span>
                  <span className="rk-main">
                    <b lang="en" dir="auto">
                      {r.product}
                    </b>
                    {(r.productId || r.caseCost !== undefined) && (
                      <span className="rk-whole">
                        {r.productId && <span className="rk-id">{t('ID {id}', { id: r.productId })}</span>}
                        {r.caseCost !== undefined && (
                          <span title={r.caseSize ? packText(r.caseSize) : undefined}>
                            {t('Case {amount}', { amount: gbp(r.caseCost) })}
                            {r.caseSize && <small> · {packText(r.caseSize)}</small>}
                          </span>
                        )}
                      </span>
                    )}
                    <span className="rk-tags">
                      {selling &&
                        (sells(r) ? (
                          <span className="rk-tag stocked">
                            <CircleCheck size={12} /> {t('Stocked')}
                          </span>
                        ) : (
                          <span className="rk-tag notstocked">
                            <CircleSlash size={12} /> {t('Not stocked')}
                          </span>
                        ))}
                      {r.isNpd && <span className="rk-tag npd">{t('NPD')}</span>}
                      {mode === 'npd' && r.weeks && <span className="rk-tag meta">{tn(r.weeks, 'Launched {n} week ago', 'Launched {n} weeks ago')}</span>}
                      {offer && (
                        <button className="rk-tag offer" onClick={() => onOpenOffer(offer.id)} title={t('Open offer')}>
                          {offerText(offer.offer)} <ChevronRight size={12} className="flip-rtl" />
                        </button>
                      )}
                    </span>
                  </span>
                  <span className="rk-val">
                    {sort === 'rate' ? (
                      <>
                        <b>{num(r.rate ?? 0, { maximumFractionDigits: 1, minimumFractionDigits: 1 })}</b>
                        <small>{t('per store / week')}</small>
                        {mode === 'npd' && <Trend c={r.trend} />}
                      </>
                    ) : (
                      <>
                        <b>{num(r.units)}</b>
                        <small>{t('units')}</small>
                        {mode === 'top' ? <Move r={r} /> : <Trend c={r.trend} />}
                      </>
                    )}
                  </span>
                  <button
                    className={`rk-add ${list.has(r.product) ? 'added' : ''}`}
                    onClick={() =>
                      list.has(r.product) ? list.remove(r.product) : list.add([item(r)])
                    }
                    aria-label={list.has(r.product) ? t('Remove from shopping list') : t('Add to shopping list')}
                    title={list.has(r.product) ? t('Remove from shopping list') : t('Add to shopping list')}
                  >
                    {list.has(r.product) ? <Check size={16} strokeWidth={3} /> : <Plus size={16} strokeWidth={3} />}
                  </button>
                  </div>
                  {r.barcode && (
                    <button className="rk-back" onClick={() => setFlipped(null)} aria-hidden={flipped !== r.product} tabIndex={flipped === r.product ? 0 : -1} aria-label={t('Back')}>
                      <EanBars code={r.barcode} />
                      <span className="rk-back-info">
                        <b lang="en" dir="auto">{r.product}</b>
                        {r.productId && <small>{t('ID {id}', { id: r.productId })}</small>}
                        <small className="rk-back-hint">{t('Tap to turn back')}</small>
                      </span>
                    </button>
                  )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        {data && rows.length > 0 && (
          <p className="muted small rk-foot">
            {mode === 'top'
              ? sort === 'rate'
                ? t('Units sold per store per week on sale, {range}. Sample data.', { range })
                : t('Units sold, all stores, {range}. Sample data.', { range })
              : t("Ranked by sales per store per week since launch, so a newer line isn't beaten just for being newer. Sample data.")}
          </p>
        )}
        {children}
      </div>
      {list.items.length > 0 && (
        <div className="rk-listbar">
          <span>
            <b>{t('Shopping list')}</b>
            <small>{tn(list.items.length, '{n} product', '{n} products')}</small>
          </span>
          <button className="btn primary" onClick={onOpenList}>
            <Share2 size={16} /> {t('View & share')}
          </button>
        </div>
      )}
    </div>
  );
}
