import { ArrowLeft, Camera, CheckCircle2, CircleAlert, Loader2, RotateCcw, Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { CatalogState } from '../lib/catalog';
import { detectOffer, giveClaimConsent, hasClaimConsent, previousScanNote, submitClaim, type Claim, type Detection } from '../lib/claims';
import { money, type Coupon } from '../lib/coupons';
import { loadImageToCanvas } from '../lib/image';
import type { SalesInfo } from '../lib/sales';
import { saveStore } from '../lib/stores';
import type { Settings } from '../lib/types';
import { track } from '../lib/usage';
import { StorePicker } from './StorePicker';
import { date, offerText, t, tMsg, tn } from '../lib/i18n';

/** Draw the photo with the offer's product outlined in green. */
function PhotoWithBoxes({ image, boxes }: { image: HTMLCanvasElement; boxes: number[][] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const scale = Math.min(1, 1000 / Math.max(image.width, image.height));
    c.width = Math.round(image.width * scale);
    c.height = Math.round(image.height * scale);
    const ctx = c.getContext('2d')!;
    ctx.drawImage(image, 0, 0, c.width, c.height);
    const lw = Math.max(3, c.width / 160);
    for (const [x1, y1, x2, y2] of boxes) {
      ctx.lineWidth = lw + 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.strokeRect(x1 * scale, y1 * scale, (x2 - x1) * scale, (y2 - y1) * scale);
      ctx.lineWidth = lw;
      ctx.strokeStyle = '#3b7a55';
      ctx.strokeRect(x1 * scale, y1 * scale, (x2 - x1) * scale, (y2 - y1) * scale);
    }
  }, [image, boxes]);
  return <canvas ref={ref} className="redeem-photo" />;
}

/**
 * Redeem an offer: choose the offer, take a photo of the shelf in the app,
 * see whether the product was spotted, then send the claim for review.
 */
export function RedeemView({
  coupons,
  initial,
  store: initialStore,
  catalog,
  sales,
  settings,
  onClose,
  onSent,
}: {
  coupons: Coupon[];
  initial: Coupon;
  store: string;
  catalog: CatalogState | null;
  sales: Map<string, SalesInfo> | null;
  settings: Settings;
  onClose: () => void;
  onSent: (c: Claim) => void;
}) {
  const [coupon, setCoupon] = useState(initial);
  const [store, setStore] = useState(initialStore);
  const [image, setImage] = useState<HTMLCanvasElement | null>(null);
  const [takenAt, setTakenAt] = useState(0);
  const [progress, setProgress] = useState<string | null>(null);
  const [det, setDet] = useState<Detection | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    if (waiting && image && catalog?.entries.length) {
      setWaiting(false);
      void run(image, coupon);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, catalog, image]);

  const run = async (img: HTMLCanvasElement, c: Coupon) => {
    setDet(null);
    setError(null);
    if (!catalog?.entries.length) {
      // Checked automatically as soon as the library is ready (see effect below).
      setProgress(t('Getting the product library ready…'));
      setWaiting(true);
      return;
    }
    setProgress(t('Checking the shelf…'));
    try {
      setDet(await detectOffer(img, c, catalog, sales, settings, (m) => setProgress(tMsg(m))));
    } catch (e) {
      setError(t("Couldn't check the photo: {error}", { error: (e as Error).message }));
    } finally {
      setProgress(null);
    }
  };

  const onPhoto = async (f: File | undefined) => {
    if (!f) return;
    try {
      const img = await loadImageToCanvas(f, 2400);
      setImage(img);
      setTakenAt(Date.now());
      await run(img, coupon);
    } catch (e) {
      setError(t('Could not open that image: {error}', { error: (e as Error).message }));
    }
  };

  const changeOffer = (id: string) => {
    const c = coupons.find((x) => x.id === id);
    if (!c) return;
    setCoupon(c);
    if (image) void run(image, c);
  };

  const submit = async () => {
    if (!image || !det || !store.trim()) return;
    if (!hasClaimConsent()) {
      if (!confirm(t('Your shelf photo will be sent to ShelfScan so we can check your claim. Shelf scans stay on your phone as before. Continue?'))) return;
      giveClaimConsent();
    }
    setSending(true);
    setError(null);
    try {
      const prev = await previousScanNote(store.trim(), coupon);
      const claim = await submitClaim({ coupon, store: store.trim(), image, detection: det, prev });
      track('offer_claim', `${store.trim()} · ${coupon.brand} ${coupon.offer} · ${det.found ? `spotted (${det.facings})` : 'not spotted'}`);
      onSent(claim);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="cp-screen redeem" role="dialog" aria-label={t('Redeem offer')}>
      <header className="cp-head">
        <button className="btn ghost icon-only" onClick={onClose} aria-label={t('Back')}>
          <ArrowLeft size={20} className="flip-rtl" />
        </button>
        <h2 className="tool-title">{t('Redeem offer')}</h2>
      </header>
      <div className="cp-body redeem-body">
        <h3 className="redeem-step">1 · {t('Offer')}</h3>
        <label className="redeem-offer">
          <span className="coupon-img small">{coupon.imageUrl ? <img src={coupon.imageUrl} alt="" /> : null}</span>
          <span className="redeem-offer-text">
            <b>{coupon.product}</b>
            <small>
              {offerText(coupon.offer)} · {t('{amount} when approved', { amount: money(coupon.saving) })}
            </small>
          </span>
          <select value={coupon.id} onChange={(e) => changeOffer(e.target.value)} aria-label={t('Change offer')}>
            {coupons.map((c) => (
              <option key={c.id} value={c.id}>
                {c.brand}: {offerText(c.offer)}
              </option>
            ))}
          </select>
          <span className="redeem-change">{t('Change')}</span>
        </label>

        {!initialStore && (
          <>
            <h3 className="redeem-step">{t('Store')}</h3>
            <StorePicker
              value={store}
              onChange={(v) => {
                setStore(v);
                saveStore(v);
              }}
              compact
            />
          </>
        )}

        <h3 className="redeem-step">2 · {t('Photo of the shelf')}</h3>
        <input
          ref={camRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => {
            void onPhoto(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {!image ? (
          <button className="redeem-shoot" onClick={() => camRef.current?.click()}>
            <Camera size={28} />
            <b>{t('Take a photo of the shelf')}</b>
            <small>{t('Show the {brand} product clearly, front-on', { brand: coupon.brand })}</small>
          </button>
        ) : (
          <div className="card redeem-card">
            <PhotoWithBoxes image={image} boxes={det?.boxes ?? []} />
            <div className="redeem-meta">
              <span className="muted small">
                {store || t('No store')} · {date(takenAt, { hour: '2-digit', minute: '2-digit' })}
              </span>
              <button className="btn ghost" onClick={() => camRef.current?.click()} disabled={!!progress || sending}>
                <RotateCcw size={15} /> {t('Retake')}
              </button>
            </div>
          </div>
        )}

        {progress && (
          <div className="redeem-result busy">
            <Loader2 size={18} className="spin" /> {progress}
          </div>
        )}
        {det &&
          (det.found ? (
            <div className="redeem-result ok">
              <CheckCircle2 size={20} />
              <span>
                <b>{t('{product} spotted on shelf', { product: coupon.product })}</b>
                <small>{tn(det.facings, "{n} facing found, outlined in green. We'll check your photo.", "{n} facings found, outlined in green. We'll check your photo.")}</small>
              </span>
            </div>
          ) : (
            <div className="redeem-result warn">
              <CircleAlert size={20} />
              <span>
                <b>{t("We couldn't spot {product}", { product: coupon.product })}</b>
                <small>{t("Retake closer and front-on, or send it anyway and we'll check by eye.")}</small>
              </span>
            </div>
          ))}

        {error && <div className="notice error">{error}</div>}

        <button className="btn primary full redeem-submit" onClick={submit} disabled={!image || !det || !store.trim() || sending || !!progress}>
          {sending ? <Loader2 size={18} className="spin" /> : <Send size={18} />} {t('Submit claim')}
        </button>
        <p className="muted small cp-note">
          {!store.trim() ? `${t('Pick your store first.')} ` : ''}
          {t("You'll see it under My claims as Pending until we approve it.")}
        </p>
      </div>
    </div>
  );
}
