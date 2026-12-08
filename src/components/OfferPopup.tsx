import { Sparkles, Star, TicketPercent, TrendingUp, X } from 'lucide-react';
import type { Coupon } from '../lib/coupons';
import { date, lang, offerText, packText, t } from '../lib/i18n';
import { couponTitle } from '../lib/coupons';

/**
 * Pop-up on opening the app that promotes one offer (the one marked "popup"
 * in coupons.json, otherwise the first featured offer).
 */
export function OfferPopup({
  coupon,
  onClose,
  onGo,
  best,
}: {
  coupon: Coupon;
  onClose: () => void;
  onGo: () => void;
  best?: string | null;
}) {
  return (
    <div className="sheet-backdrop popup-backdrop" onClick={onClose}>
      <div
        className="offer-popup"
        role="dialog"
        aria-label={`${coupon.brand} ${offerText(coupon.offer)}`}
        style={{ '--cp': coupon.colour ?? 'var(--brand)' } as React.CSSProperties}
        onClick={(e) => e.stopPropagation()}
      >
        <button className="popup-x" onClick={onClose} aria-label={t('Close')}>
          <X size={18} />
        </button>
        <span className="popup-tag">
          <Star size={13} fill="currentColor" /> {coupon.featured ? t('Star buy') : t('Offer for you')}
        </span>
        <span className="popup-img">{coupon.imageUrl ? <img src={coupon.imageUrl} alt="" /> : <TicketPercent size={40} />}</span>
        <small className="popup-brand">{coupon.brand}</small>
        <b className="popup-offer">{offerText(coupon.offer)}</b>
        <p className="popup-title">{couponTitle(coupon)}</p>
        {coupon.label ? (
          <span className="coupon-best coupon-label popup-best">
            <Sparkles size={14} />{' '}
            {coupon.label === 'NPD' && lang().code !== 'en'
              ? t('new product launch') // "NPD" translates to "new", so the two together would repeat
              : `${t(coupon.label)}${coupon.label === 'NPD' ? ` · ${t('new product launch')}` : ''}`}
          </span>
        ) : (
          best && (
            <span className="coupon-best popup-best">
              <TrendingUp size={14} /> {best} {t('in stores like yours')}
            </span>
          )
        )}
        <p className="muted small popup-meta">
          {packText(coupon.pack)}
          {coupon.ends ? ` · ${t('ends {date}', { date: date(new Date(`${coupon.ends}T12:00:00`), { day: 'numeric', month: 'short' }) })}` : ''}
        </p>
        <div className="popup-btns">
          <button className="btn" onClick={onClose}>
            {t('Close')}
          </button>
          <button className="btn primary" onClick={onGo}>
            <TicketPercent size={18} /> {t('Go to offers')}
          </button>
        </div>
      </div>
    </div>
  );
}
