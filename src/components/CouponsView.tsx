import {
  ArrowLeft,
  Camera,
  Check,
  CircleAlert,
  Clock,
  Receipt,
  RotateCcw,
  X,
  ExternalLink,
  Minus,
  Plus,
  Send,
  ShoppingBasket,
  Sparkles,
  Star,
  TicketPercent,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  amazonBasketUrl,
  basketLines,
  basketTotals,
  bestSellerText,
  loadBasket,
  money,
  orderText,
  saveBasket,
  type Basket,
  type BestSeller,
  type Coupon,
} from '../lib/coupons';
import { shareText } from '../lib/shopping';
import { loadStore } from '../lib/stores';
import { track } from '../lib/usage';
import { claimTotals, latestByOffer, storeClaims, type Claim } from '../lib/claims';
import type { CatalogState } from '../lib/catalog';
import type { SalesInfo } from '../lib/sales';
import type { Settings } from '../lib/types';
import { RedeemView } from './RedeemView';
import { couponTitle } from '../lib/coupons';
import { date, lang, offerText, packText, t, tn } from '../lib/i18n';

/** Claims store their title as "Brand · Offer"; show the offer part in the app language. */
export function claimTitle(title: string) {
  const i = title.lastIndexOf(' · ');
  return i < 0 ? title : `${title.slice(0, i)} · ${offerText(title.slice(i + 3))}`;
}

function ends(d?: string) {
  if (!d) return '';
  const at = new Date(`${d}T12:00:00`);
  return isNaN(at.getTime()) ? d : t('Ends {date}', { date: date(at, { day: 'numeric', month: 'short' }) });
}

function CouponCard({
  c,
  selected,
  inBasket,
  onToggle,
  best,
  claim,
  onRedeem,
}: {
  c: Coupon;
  selected: boolean;
  inBasket: boolean;
  onToggle: () => void;
  best?: string | null;
  /** Latest claim for this offer at the current store. */
  claim?: Claim;
  /** Left out where claims aren't offered (the Top sellers portal has no shelf recognition). */
  onRedeem?: () => void;
}) {
  const open = claim && claim.status !== 'rejected';
  return (
    <div
      className={`coupon ${selected ? 'on' : ''}`}
      data-offer={c.id}
      style={{ '--cp': c.colour ?? 'var(--brand)' } as React.CSSProperties}
      onClick={onToggle}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
    >
      <span className="coupon-img">{c.imageUrl ? <img src={c.imageUrl} alt="" loading="lazy" /> : <TicketPercent size={28} />}</span>
      <span className="coupon-body">
        {c.label ? (
          <span className="coupon-best coupon-label">
            <Sparkles size={13} />
            {c.label === 'NPD' && lang().code !== 'en' ? (
              t('new product launch')
            ) : (
              <>
                {t(c.label)} <small>{c.label === 'NPD' ? t('new product launch') : ''}</small>
              </>
            )}
          </span>
        ) : (
          best && (
            <span className="coupon-best">
              <TrendingUp size={13} />
              {best} <small>{t('in stores like yours')}</small>
            </span>
          )
        )}
        <small className="coupon-brand">
          {c.featured && <Star size={12} className="coupon-star" fill="currentColor" />}
          {c.brand}
        </small>
        <b className="coupon-offer">{offerText(c.offer)}</b>
        <span className="coupon-title">{couponTitle(c)}</span>
        <small className="coupon-meta">
          {t('Min {n}', { n: c.minCases })} · {packText(c.pack)} · {ends(c.ends)}
        </small>
      </span>
      <span className="coupon-tick" aria-hidden>
        {selected ? <Check size={16} strokeWidth={3} /> : null}
      </span>
      {inBasket && !selected && <span className="coupon-flag">{t('In basket')}</span>}
      <span className="coupon-acts" onClick={(e) => e.stopPropagation()}>
        <button className={`btn ${selected ? 'on' : ''}`} onClick={onToggle}>
          {selected ? <Check size={16} /> : <ShoppingBasket size={16} />} {selected ? t('Selected') : t('Add to basket')}
        </button>
        {!onRedeem ? null : claim?.status === 'pending' ? (
          <span className="claim-badge pending">
            <Clock size={14} /> {t('Claim pending')}
          </span>
        ) : claim?.status === 'approved' ? (
          <span className="claim-badge approved">
            <Check size={14} /> {t('Redeemed {amount}', { amount: money(claim.saving) })}
          </span>
        ) : (
          <button className="btn redeem-btn" onClick={onRedeem} disabled={!!open}>
            {claim?.status === 'rejected' ? <RotateCcw size={16} /> : <Camera size={16} />} {claim?.status === 'rejected' ? t('Resubmit') : t('Redeem')}
          </button>
        )}
      </span>
    </div>
  );
}

/** Retailer offers: pick coupons, then a pre-filled order basket for the wholesaler. */
export function CouponsView({
  coupons,
  balance = 0,
  balanceNote,
  onClose,
  preselect,
  bestSellerOf,
  catalog,
  sales,
  settings,
  claimsOn = true,
}: {
  coupons: Coupon[];
  balance?: number;
  balanceNote?: string;
  onClose: () => void;
  /** Offer to have selected already (e.g. from the opening pop-up). */
  preselect?: string;
  /** Where the product sits in the sales ranking (reassures the retailer it sells). */
  bestSellerOf?: (c: Coupon) => BestSeller | undefined;
  /** For checking redeem photos with the shelf recognition. */
  catalog: CatalogState | null;
  sales: Map<string, SalesInfo> | null;
  settings: Settings;
  /** Redeem + My claims (photo checked by the shelf recognition). Off in the Top sellers portal. */
  claimsOn?: boolean;
}) {
  const [tab, setTab] = useState<'offers' | 'basket' | 'claims'>('offers');
  const store = loadStore().trim();
  const [claims, setClaims] = useState<Claim[] | null>(null);
  const [claimsError, setClaimsError] = useState<string | null>(null);
  const [redeem, setRedeem] = useState<Coupon | null>(null);
  const reloadClaims = (s = loadStore().trim()) => {
    setClaimsError(null);
    storeClaims(s)
      .then(setClaims)
      .catch((e) => {
        setClaimsError((e as Error).message);
        setClaims((c) => c ?? []);
      });
  };
  useEffect(() => {
    if (claimsOn) reloadClaims();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const byOffer = useMemo(() => latestByOffer(claims ?? []), [claims]);
  const ct = claimTotals(claims ?? []);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(preselect ? [preselect] : []));
  // Opened for one offer (pop-up, Ask): bring its card into view and flash it.
  useEffect(() => {
    if (!preselect) return;
    const t = setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`.coupon[data-offer="${CSS.escape(preselect)}"]`);
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('flash');
      setTimeout(() => el.classList.remove('flash'), 1800);
    }, 150);
    return () => clearTimeout(t);
  }, [preselect]);
  const [basket, setBasketState] = useState<Basket>(loadBasket);
  const [toast, setToast] = useState<string | null>(null);
  const setBasket = (b: Basket) => {
    setBasketState(b);
    saveBasket(b);
  };
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  const lines = useMemo(() => basketLines(basket, coupons), [basket, coupons]);
  const amazon = useMemo(() => amazonBasketUrl(lines), [lines]);
  const totals = basketTotals(lines);
  const pickedSaving = coupons.filter((c) => picked.has(c.id)).reduce((n, c) => n + c.saving, 0);

  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const addPicked = () => {
    const b = { ...basket };
    const added = coupons.filter((c) => picked.has(c.id));
    for (const c of added) b[c.id] = Math.max(b[c.id] ?? 0, c.minCases);
    setBasket(b);
    track('coupons_added', added.map((c) => c.offer + ' ' + c.brand).join(', '));
    setPicked(new Set());
    setTab('basket');
  };

  const setCases = (id: string, n: number) => {
    const b = { ...basket };
    if (n <= 0) delete b[id];
    else b[id] = n;
    setBasket(b);
  };

  const send = async () => {
    const store = loadStore().trim() || undefined;
    const r = await shareText('Order', orderText(lines, store));
    track('basket_sent', `${store ?? 'no store picked'} · ${totals.cases} cases · ${money(totals.total)} · saved ${money(totals.savings)}`);
    if (r === 'copied') setToast(t('Order copied: paste it into your wholesaler app or email'));
    else if (r === 'failed') setToast(t("Couldn't share the order"));
  };

  return (
    <div className="cp-screen" role="dialog" aria-label={t('Offers')}>
      <header className="cp-head">
        <button className="btn ghost icon-only" onClick={onClose} aria-label={t('Back')}>
          <ArrowLeft size={20} className="flip-rtl" />
        </button>
        <h2 className="tool-title">{tab === 'offers' ? t('Offers') : tab === 'basket' ? t('Basket') : t('My claims')}</h2>
      </header>

      {tab === 'offers' ? (
        <div className="cp-body">
          <div className="cp-summary">
            <div>
              <span className="cp-summary-label">
                <TicketPercent size={15} /> {t('Available offers')}
              </span>
              <b>{money(coupons.reduce((n, c) => n + c.saving, 0))}</b>
              <small>{tn(coupons.length, '{n} offer to claim', '{n} offers to claim')}</small>
            </div>
            {claimsOn && (
            <div>
              <span className="cp-summary-label">
                <Wallet size={15} /> {t('Your balance')}
              </span>
              <b>{money(store ? ct.balance : balance)}</b>
              <small>
                {!store ? t(balanceNote ?? 'Pick your store on the home screen') : ct.pending ? t('{amount} pending', { amount: money(ct.pending) }) : t('From approved claims')}
              </small>
            </div>
            )}
          </div>
          <p className="muted small cp-intro">
            {claimsOn ? t('Add offers to your basket to order. Bought one? Tap Redeem and photograph it on your shelf.') : t('Add offers to your basket, then send the order to your wholesaler.')}
          </p>
          {!coupons.length && <p className="muted">{t('No offers right now. Check back soon.')}</p>}
          {coupons.some((c) => c.featured) && (
            <>
              <h3 className="cp-section">
                <Star size={15} fill="currentColor" /> {t('Featured offers')}
              </h3>
              <div className="coupon-list">
                {coupons
                  .filter((c) => c.featured)
                  .map((c) => (
                    <CouponCard
                      key={c.id}
                      c={c}
                      selected={picked.has(c.id)}
                      inBasket={!!basket[c.id]}
                      onToggle={() => toggle(c.id)}
                      best={bestSellerText(bestSellerOf?.(c) ?? c.bestSeller)}
                      claim={byOffer.get(c.id)}
                      onRedeem={claimsOn ? () => setRedeem(c) : undefined}
                    />
                  ))}
              </div>
              <h3 className="cp-section">{t('All offers')}</h3>
            </>
          )}
          <div className="coupon-list">
            {coupons
              .filter((c) => !c.featured)
              .map((c) => (
                <CouponCard
                  key={c.id}
                  c={c}
                  selected={picked.has(c.id)}
                  inBasket={!!basket[c.id]}
                  onToggle={() => toggle(c.id)}
                  best={bestSellerText(bestSellerOf?.(c) ?? c.bestSeller)}
                  claim={byOffer.get(c.id)}
                  onRedeem={claimsOn ? () => setRedeem(c) : undefined}
                />
              ))}
          </div>
          <p className="muted small cp-note">{t('Sample offers and prices for this demo.')}</p>
          {picked.size > 0 && (
            <div className="cp-bar">
              <span>
                <b>{t('{n} selected', { n: picked.size })}</b>
                <small>{t('Save {amount}', { amount: money(pickedSaving) })}</small>
              </span>
              <button className="btn primary" onClick={addPicked}>
                <ShoppingBasket size={18} /> {t('Add to basket')}
              </button>
            </div>
          )}
        </div>
      ) : tab === 'claims' ? (
        <ClaimsTab
          store={store}
          claims={claims}
          error={claimsError}
          totals={ct}
          onRefresh={() => reloadClaims()}
          onResubmit={(id) => {
            const c = coupons.find((x) => x.id === id);
            if (c) setRedeem(c);
          }}
        />
      ) : (
        <div className="cp-body">
          {!lines.length ? (
            <div className="cp-empty">
              <ShoppingBasket size={36} />
              <p>{t('Your basket is empty.')}</p>
              <button className="btn" onClick={() => setTab('offers')}>
                <TicketPercent size={18} /> {t('See offers')}
              </button>
            </div>
          ) : (
            <>
              <ul className="basket-list">
                {lines.map((l) => {
                  const short = l.coupon.minCases - l.cases;
                  return (
                    <li key={l.coupon.id} className="basket-line">
                      <span className="coupon-img small">{l.coupon.imageUrl ? <img src={l.coupon.imageUrl} alt="" /> : null}</span>
                      <span className="basket-info">
                        <b>{l.coupon.product}</b>
                        <small>
                          {packText(l.coupon.pack)} · {t('{amount} each', { amount: money(l.coupon.casePrice) })}
                        </small>
                        {l.saving ? (
                          <small className="basket-ok">
                            <Check size={12} strokeWidth={3} /> {t('Coupon "{offer}"', { offer: offerText(l.coupon.offer) })} −{money(l.saving)}
                          </small>
                        ) : (
                          <small className="basket-warn">
                            {t('Add {n} more to use "{offer}"', { n: short, offer: offerText(l.coupon.offer) })}
                          </small>
                        )}
                      </span>
                      <span className="basket-qty">
                        <span className="stepper">
                          <button onClick={() => setCases(l.coupon.id, l.cases - 1)} aria-label={t('One case fewer')}>
                            {l.cases === 1 ? <Trash2 size={14} /> : <Minus size={14} />}
                          </button>
                          <b>{l.cases}</b>
                          <button onClick={() => setCases(l.coupon.id, l.cases + 1)} aria-label={t('One case more')}>
                            <Plus size={14} />
                          </button>
                        </span>
                        <b>{money(l.cost)}</b>
                      </span>
                    </li>
                  );
                })}
              </ul>
              <div className="basket-totals">
                <span>{t('Subtotal')}</span>
                <span>{money(totals.subtotal)}</span>
                <span className="basket-ok">{t('Coupon savings')}</span>
                <span className="basket-ok">−{money(totals.savings)}</span>
                <b>{t('Total')}</b>
                <b>{money(totals.total)}</b>
              </div>
              <button className="btn primary full" onClick={send}>
                <Send size={18} /> {t('Send order to wholesaler')}
              </button>
              {amazon && (
                <a
                  className="btn full amazon-btn"
                  href={amazon.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => track('basket_amazon', `${amazon.count} item${amazon.count > 1 ? 's' : ''} · ${money(totals.total)}`)}
                >
                  <ExternalLink size={18} /> {t('Send to Amazon basket')}
                </a>
              )}
              {amazon && (
                <p className="muted small cp-note" style={{ margin: '6px 2px 0' }}>
                  {t('Proof of concept: opens Amazon UK with {n} items in your basket. Amazon prices, coupons not applied.', { n: amazon.count })}
                  {amazon.missing.length ? ` ${t('Not on Amazon: {list}.', { list: amazon.missing.join(', ') })}` : ''}
                </p>
              )}
              <button
                className="btn ghost full"
                onClick={() => {
                  if (confirm(t('Empty the basket?'))) setBasket({});
                }}
              >
                <Trash2 size={16} /> {t('Empty basket')}
              </button>
              <p className="muted small cp-note">
                {t('Sample offers and prices for this demo. The order opens your share sheet, ready to send.')}
              </p>
            </>
          )}
        </div>
      )}
      <nav className="cp-tabbar" aria-label={t('Offers')}>
        <button className={tab === 'offers' ? 'on' : ''} onClick={() => setTab('offers')}>
          <TicketPercent size={20} />
          <span>{t('Offers')}</span>
        </button>
        <button className={tab === 'basket' ? 'on' : ''} onClick={() => setTab('basket')}>
          <ShoppingBasket size={20} />
          <span>{t('Basket')}</span>
          {lines.length > 0 && <b className="cp-tab-count">{lines.length}</b>}
        </button>
        {claimsOn && (
          <button className={tab === 'claims' ? 'on' : ''} onClick={() => setTab('claims')}>
            <Receipt size={20} />
            <span>{t('My claims')}</span>
            {ct.pendingCount > 0 && <b className="cp-tab-count pending">{ct.pendingCount}</b>}
          </button>
        )}
      </nav>
      {redeem && (
        <RedeemView
          coupons={coupons}
          initial={redeem}
          store={store}
          catalog={catalog}
          sales={sales}
          settings={settings}
          onClose={() => setRedeem(null)}
          onSent={(c) => {
            setRedeem(null);
            setClaims((cs) => [c, ...(cs ?? []).filter((x) => x.key !== c.key)]);
            setTab('claims');
            setToast(t('Claim sent: we will review it shortly'));
          }}
        />
      )}
      {toast && <div className="cp-toast">{toast}</div>}
    </div>
  );
}

function ClaimsTab({
  store,
  claims,
  error,
  totals,
  onRefresh,
  onResubmit,
}: {
  store: string;
  claims: Claim[] | null;
  error: string | null;
  totals: ReturnType<typeof claimTotals>;
  onRefresh: () => void;
  onResubmit: (offerId: string) => void;
}) {
  if (!store)
    return (
      <div className="cp-body">
        <p className="muted">{t('Pick your store on the home screen to see its claims.')}</p>
      </div>
    );
  return (
    <div className="cp-body">
      <div className="cp-summary">
        <div>
          <span className="cp-summary-label">
            <Clock size={15} /> {t('Pending')}
          </span>
          <b>{money(totals.pending)}</b>
          <small>{tn(totals.pendingCount, '{n} claim', '{n} claims')}</small>
        </div>
        <div>
          <span className="cp-summary-label">
            <Wallet size={15} /> {t('Your balance')}
          </span>
          <b>{money(totals.balance)}</b>
          <small>
            {t('{n} approved', { n: totals.paidCount })} · {store}
          </small>
        </div>
      </div>
      {error && <div className="notice error">{error}</div>}
      {!claims ? (
        <p className="muted">{t('Loading…')}</p>
      ) : !claims.length ? (
        <div className="cp-empty">
          <Receipt size={36} />
          <p>{t('No claims yet. Bought an offer? Tap Redeem on it and photograph it on your shelf.')}</p>
        </div>
      ) : (
        <ul className="claim-list">
          {claims.map((c) => (
            <li key={c.key} className="claim-row">
              <span className="claim-text">
                <b>{claimTitle(c.title)}</b>
                <small>
                  {c.product} · {t('sent {when}', { when: date(c.at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })}
                </small>
                {c.status === 'rejected' && c.reason && <small className="claim-reason">{t('Not approved: {reason}', { reason: t(c.reason) })}</small>}
              </span>
              {c.status === 'pending' ? (
                <span className="claim-badge pending">
                  <Clock size={14} /> {t('Pending')}
                </span>
              ) : c.status === 'approved' ? (
                <span className="claim-badge approved">
                  <Check size={14} /> {money(c.saving)}
                </span>
              ) : (
                <span className="claim-side">
                  <span className="claim-badge rejected">
                    <X size={14} /> {t('Rejected')}
                  </span>
                  <button className="btn ghost" onClick={() => onResubmit(c.offerId)}>
                    <RotateCcw size={14} /> {t('Resubmit')}
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <button className="btn ghost full" onClick={onRefresh}>
        <RotateCcw size={16} /> {t('Refresh')}
      </button>
      <p className="muted small cp-note">
        <CircleAlert size={12} /> {t('Claims are checked by the ShelfScan team. Approved savings are added to your balance.')}
      </p>
    </div>
  );
}
