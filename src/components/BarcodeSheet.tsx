import { ArrowLeft, Check, Sun } from 'lucide-react';
import { gbp, packText, t, tn } from '../lib/i18n';
import type { ShoppingItem, ShoppingList } from '../lib/shopping';
import { EanBars } from './EanBars';
import { useWakeLock } from '../lib/wakeLock';

/**
 * Every shopping-list barcode on one screen, large and black on white, so a wholesaler's
 * scanner can read them off the phone one after another. Tap a barcode to tick it off.
 */
export function BarcodeSheet({
  list,
  barcodeOf,
  onClose,
}: {
  list: ShoppingList;
  barcodeOf: (i: ShoppingItem) => string | undefined;
  onClose: () => void;
}) {
  useWakeLock();
  // Still to get first, then the ticked ones.
  const items = [...list.items.filter((i) => !i.done), ...list.items.filter((i) => i.done)];
  const left = list.items.filter((i) => !i.done && barcodeOf(i)).length;
  return (
    <div className="cp-screen bc-screen" role="dialog" aria-label={t('Barcodes')}>
      <header className="cp-head">
        <button className="btn ghost icon-only" onClick={onClose} aria-label={t('Back')}>
          <ArrowLeft size={20} className="flip-rtl" />
        </button>
        <h2 className="tool-title">{t('Barcodes')}</h2>
        <span className="bc-count">{tn(left, '{n} to scan', '{n} to scan')}</span>
      </header>
      <div className="cp-body bc-body">
        <p className="bc-tip">
          <Sun size={16} /> {t('Turn your screen brightness up, then scan each barcode. Tap one to tick it off.')}
        </p>
        <ol className="bc-list">
          {items.map((i) => {
            const code = barcodeOf(i);
            return (
              <li key={i.id} className={i.done ? 'done' : ''}>
                <button className="bc-card" onClick={() => list.toggle(i.id)} aria-pressed={i.done} disabled={!code && !i.done}>
                  <span className="bc-name" lang="en" dir="auto">
                    {i.name}
                  </span>
                  <span className="bc-detail">
                    {[i.productId && t('ID {id}', { id: i.productId }), i.caseSize && packText(i.caseSize), i.caseCost !== undefined && gbp(i.caseCost)]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  {code ? <EanBars code={code} className="bc-ean" /> : <span className="bc-none">{t('No barcode for this product')}</span>}
                  {i.done && (
                    <span className="bc-done">
                      <Check size={18} strokeWidth={3} /> {t('Done')}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
