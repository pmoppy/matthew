import { History, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CardHead, useOpen } from './CardHead';
import { clearScans, deleteScan, listScans, type HistoryMeta } from '../lib/history';
import { date, t, tn } from '../lib/i18n';

function when(at: number): string {
  const d = new Date(at);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400000);
  const time = date(d, { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) return t('Today {time}', { time });
  if (d.toDateString() === yesterday.toDateString()) return t('Yesterday {time}', { time });
  return `${date(d, { day: 'numeric', month: 'short' })} ${time}`;
}

/** Saved bays are named in English ("Soft drinks & Crisps bay"); show them in the app language. */
export function bayLabel(bay: string): string {
  if (bay === 'Shelf') return t('Shelf');
  const m = bay.match(/^(.+) bay$/);
  return m ? t('{cats} bay', { cats: m[1].split(' & ').map((c) => t(c)).join(' & ') }) : bay;
}

function Thumb({ blob }: { blob: Blob }) {
  const url = useMemo(() => URL.createObjectURL(blob), [blob]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return <img className="hist-thumb" src={url} alt="" />;
}

/** Recent scans on the home screen: tap to reopen, with photo, boxes and results. */
export function HistoryCard({ onOpen, refreshKey, page = false }: { onOpen: (id: string) => void; refreshKey: number; page?: boolean }) {
  const [items, setItems] = useState<HistoryMeta[] | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [expandedState, toggle] = useOpen('history');
  const expanded = page || expandedState;

  useEffect(() => {
    listScans()
      .then(setItems)
      .catch(() => setItems([]));
  }, [refreshKey]);

  if (!items || items.length === 0) return page ? <p className="muted">{t('No scans saved on this phone yet.')}</p> : null;
  const shown = showAll || page ? items : items.slice(0, 4);

  return (
    <section className="card hist">
      {!page && (
      <CardHead
        icon={<History size={20} />}
        title={t('Scan history')}
        open={expanded}
        onToggle={toggle}
        sub={`${t('{n} saved on this phone', { n: items.length })} · ${t('last {when}', { when: when(items[0].at) })}`}
      />
      )}
      {expanded && (
        <>
          <ul className="hist-list">
            {shown.map((m) => (
              <li key={m.id}>
                <button className="hist-open" onClick={() => onOpen(m.id)}>
                  <Thumb blob={m.thumb} />
                  <span className="hist-text">
                    <b>{m.store ? `${m.store} · ${bayLabel(m.bay)}` : bayLabel(m.bay)}</b>
                    <small>
                      {when(m.at)} · {m.total ? t('{n}/{total} top sellers', { n: m.present, total: m.total }) : tn(m.facings, '{n} product', '{n} products')}
                      {m.photos && m.photos > 1 ? ` · ${t('{n} photos', { n: m.photos })}` : ''}
                      {m.planogramScore !== undefined ? ` · ${t('planogram {pct}%', { pct: Math.round(m.planogramScore * 100) })}` : ''}
                    </small>
                  </span>
                  {m.total > 0 && (
                    <span className={`pill ${m.missing ? 'bad' : 'good'}`}>{m.missing ? t('{n} missing', { n: m.missing }) : t('All in')}</span>
                  )}
                </button>
                <button
                  className="shop-remove"
                  aria-label={t('Delete scan')}
                  onClick={async () => {
                    await deleteScan(m.id);
                    setItems((xs) => (xs ?? []).filter((x) => x.id !== m.id));
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </li>
            ))}
          </ul>
          <div className="row wrap">
            {items.length > 4 && (
              <button className="btn ghost" onClick={() => setShowAll((v) => !v)}>
                {showAll ? t('Show fewer') : t('Show all {n}', { n: items.length })}
              </button>
            )}
            <button
              className="btn ghost"
              onClick={async () => {
                if (confirm(t('Delete all saved scans from this phone?'))) {
                  await clearScans();
                  setItems([]);
                }
              }}
            >
              <Trash2 size={16} /> {t('Clear history')}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
