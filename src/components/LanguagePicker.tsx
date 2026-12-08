import { Check, Globe, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { lang, LANGS, setLang, t } from '../lib/i18n';
import { track } from '../lib/usage';

/** Globe button in the top bar: shows the current language and opens the list. */
export function LanguageButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="lang-btn" onClick={() => setOpen(true)} aria-label={t('Language')} title={t('Language')}>
        <Globe size={16} />
        <span>{lang().code.toUpperCase()}</span>
      </button>
      {open && <LanguageSheet onClose={() => setOpen(false)} />}
    </>
  );
}

export function LanguageSheet({ onClose }: { onClose: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const cur = lang().code;
  const pick = async (code: string) => {
    if (code === cur) return onClose();
    setBusy(code);
    await setLang(code);
    track('language', code);
    onClose();
  };
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet lang-sheet" role="dialog" aria-label={t('Language')} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <h3>{t('Language')}</h3>
        <p className="muted small">{t('Screens, categories and offers change language. Product names stay in English.')}</p>
        <div className="lang-list">
          {LANGS.map((l) => (
            <button key={l.code} className={`lang-row ${l.code === cur ? 'on' : ''}`} onClick={() => pick(l.code)} lang={l.code} dir={l.rtl ? 'rtl' : 'ltr'}>
              <span className="lang-code">{l.code.toUpperCase()}</span>
              <b>{l.name}</b>
              <small lang="en" dir="ltr">
                {l.english}
              </small>
              {busy === l.code ? (
                <Loader2 size={18} className="spin" />
              ) : (
                l.code === cur && (
                  <span className="lang-tick">
                    <Check size={14} strokeWidth={3} />
                  </span>
                )
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
