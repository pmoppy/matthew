import { Barcode, Check, ListChecks, Share2, Trash2, X } from 'lucide-react';
import { t, gbp, packText } from '../lib/i18n';
import { useState } from 'react';
import { CardHead, useOpen } from './CardHead';
import { shareList, type ShoppingItem, type ShoppingList } from '../lib/shopping';
import type { Rankings } from '../lib/rankings';
import { BarcodeSheet } from './BarcodeSheet';

/** The rep's list of missing top sellers to order or pull from the stockroom. Shown on the home screen. */
/** page = shown on its own screen (opened from the home-screen box): always open, no header. */
/** rankings = where barcodes come from for items added before they were stored, or from a scan. */
export function ShoppingListCard({ list, page = false, rankings }: { list: ShoppingList; page?: boolean; rankings?: Rankings | null }) {
  const [toast, setToast] = useState<string | null>(null);
  const [barcodes, setBarcodes] = useState(false);
  const barcodeOf = (i: ShoppingItem) =>
    i.barcode || rankings?.rows.find((r) => r.product.toLowerCase() === i.name.trim().toLowerCase())?.barcode;
  const withCode = list.items.filter((i) => barcodeOf(i)).length;
  const [expandedState, toggle] = useOpen('shopping');
  const expanded = page || expandedState;
  const open = list.items.filter((i) => !i.done).length;
  const done = list.items.length - open;

  if (!list.items.length) {
    return (
      <section className="card shop empty">
        <div className="shop-head">
          <span className="shop-icon">
            <ListChecks size={20} />
          </span>
          <div>
            <h3>{t('Shopping list')}</h3>
            <p className="muted small">{t('Missing top sellers you add after a scan will appear here.')}</p>
          </div>
        </div>
      </section>
    );
  }

  const share = async () => {
    const r = await shareList(list.items);
    if (r === 'copied') setToast(t('Copied to clipboard'));
    else if (r === 'failed') setToast(t("Couldn't share the list"));
    if (r !== 'shared') setTimeout(() => setToast(null), 2500);
  };

  return (
    <section className="card shop">
      {page ? (
        <div className="page-actions">
          <span className="muted small">{`${t('{n} to get', { n: open })}${done ? ` · ${t('{n} done', { n: done })}` : ''}`}</span>
          <button className="btn ghost" onClick={share}>
            <Share2 size={16} /> {t('Share list')}
          </button>
        </div>
      ) : (
      <CardHead
        icon={<ListChecks size={20} />}
        title={t('Shopping list')}
        open={expanded}
        onToggle={toggle}
        sub={`${open} to get${done ? ` · ${done} done` : ''}`}
        extra={
          <button className="btn ghost icon-only" onClick={share} aria-label={t('Share list')} title={t('Share list')}>
            <Share2 size={18} />
          </button>
        }
      />
      )}
      {expanded && (
        <>
          {page && withCode > 0 && (
            <button className="btn primary full shop-barcodes" onClick={() => setBarcodes(true)}>
              <Barcode size={18} /> {t('Show all barcodes')}
            </button>
          )}
          <ul className="shop-list">
            {list.items.map((i) => (
              <li key={i.id} className={i.done ? 'done' : ''}>
                <button className="shop-check" onClick={() => list.toggle(i.id)} aria-label={i.done ? t('Mark as not done') : t('Mark as done')}>
                  {i.done && <Check size={14} strokeWidth={3} />}
                </button>
                <span className="shop-name" onClick={() => list.toggle(i.id)}>
                  {i.name}
                  {i.category && <small>{t(i.category)}</small>}
                  {(i.productId || i.caseSize) && (
                    <small className="shop-detail">
                      {[i.productId && t('ID {id}', { id: i.productId }), i.caseSize && packText(i.caseSize), i.caseCost !== undefined && gbp(i.caseCost)]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  )}
                </span>
                <button className="shop-remove" onClick={() => list.remove(i.name)} aria-label={t('Remove')}>
                  <X size={16} />
                </button>
              </li>
            ))}
          </ul>
          <div className="row wrap">
            {done > 0 && (
              <button className="btn ghost" onClick={list.clearDone}>
                <Check size={16} /> {t('Clear done')}
              </button>
            )}
            <button
              className="btn ghost"
              onClick={() => {
                if (confirm(t('Clear the whole shopping list?'))) list.clearAll();
              }}
            >
              <Trash2 size={16} /> {t('Clear all')}
            </button>
          </div>
        </>
      )}
      {toast && <p className="muted small">{toast}</p>}
      {barcodes && <BarcodeSheet list={list} barcodeOf={barcodeOf} onClose={() => setBarcodes(false)} />}
    </section>
  );
}
