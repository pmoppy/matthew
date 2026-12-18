import { Barcode, CircleSlash, Loader2, LockKeyhole, Trophy } from 'lucide-react';
import { useState } from 'react';
import { signedInAs, signIn } from '../lib/auth';
import { track } from '../lib/usage';
import { t } from '../lib/i18n';
import { LanguageButton } from './LanguagePicker';
import { APP_ICON, APP_NAME, PORTAL } from '../lib/app';

/** Shows the sign-in screen until the tester has signed in on this device (remembered after that). */
export function SignInGate({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState(() => signedInAs());
  const [name, setName] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (user) return <>{children}</>;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (await signIn(name, pass)) {
        setUser(name.trim());
        track('sign_in');
      }
      else setError(t('Wrong username or password.'));
    } catch {
      setError(t("Couldn't check the password on this browser."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`signin ${PORTAL ? 'with-intro' : ''}`}>
      <div className="signin-lang">
        <LanguageButton />
      </div>
      {PORTAL && (
        // Wide screens only: what the portal is, beside the sign-in form.
        <aside className="signin-intro">
          <img src={APP_ICON} alt="" width={84} height={84} />
          <h2>{APP_NAME}</h2>
          <p>{t('Top sellers and new lines for your store, all in one place.')}</p>
          <ul>
            <li>
              <Trophy size={20} /> {t('See what sells best in stores like yours')}
            </li>
            <li>
              <CircleSlash size={20} /> {t('Spot the lines your store is missing')}
            </li>
            <li>
              <Barcode size={20} /> {t('Wholesale offers, and a shopping list with barcodes')}
            </li>
          </ul>
        </aside>
      )}
      <form className="signin-card card" onSubmit={submit}>
        <img src={APP_ICON} alt="" width={56} height={56} />
        <h1>{APP_NAME}</h1>
        <p className="muted">{t('Sign in to try the app.')}</p>
        <label>
          <span>{t('Username')}</span>
          <input
            className="input"
            autoComplete="username"
            autoCapitalize="none"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>
        <label>
          <span>{t('Password')}</span>
          <input
            className="input"
            type="password"
            autoComplete="current-password"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
            required
          />
        </label>
        {error && <div className="notice error">{error}</div>}
        <button className="btn primary full" disabled={busy || !name || !pass}>
          {busy ? <Loader2 size={18} className="spin" /> : <LockKeyhole size={18} />} {t('Sign in')}
        </button>
      </form>
    </div>
  );
}
