import { Download, Monitor, Moon, Sun, TicketPercent } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { useEffect, useRef, useState } from 'react';
import { CouponsView } from './components/CouponsView';
import { LanguageButton } from './components/LanguagePicker';
import { RankingsView, useRankings } from './components/RankingsView';
import { ShoppingListCard } from './components/ShoppingListCard';
import { ToolPage } from './components/ToolPage';
import { APP_ICON, APP_NAME } from './lib/app';
import { signedInAs, signOut } from './lib/auth';
import { useCoupons } from './lib/coupons';
import { t } from './lib/i18n';
import { loadSettings } from './lib/settings';
import { useShoppingList } from './lib/shopping';
import { loadStore, saveStore } from './lib/stores';
import { catalogSource } from './lib/sync';
import { applyTheme, loadTheme, NEXT_THEME, type ThemeChoice } from './lib/theme';
import { checkForApkUpdate, type UpdateInfo } from './lib/update';
import { trackOpen } from './lib/usage';

/** Top sellers portal: the rankings are the home screen; offers and the shopping list open over it. */
export default function PortalApp() {
  const [settings] = useState(loadSettings);
  const libraryBase = catalogSource(settings);
  const offers = useCoupons(libraryBase);
  const coupons = offers.coupons;
  const list = useShoppingList();
  const rankings = useRankings(libraryBase);
  const [store, setStoreState] = useState(loadStore);
  const setStore = (v: string) => {
    setStoreState(v);
    saveStore(v);
  };
  const [theme, setTheme] = useState<ThemeChoice>(loadTheme);
  useEffect(() => applyTheme(theme), [theme]);
  const [page, setPage] = useState<'home' | 'offers' | 'list'>('home');
  const [preselect, setPreselect] = useState<string | undefined>();
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const pageRef = useRef(page);
  pageRef.current = page;

  useEffect(() => {
    trackOpen();
    checkForApkUpdate().then(setUpdate).catch(() => {});
  }, []);

  // Android back button: close the page on top, else leave the app.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let remove: (() => void) | undefined;
    import('@capacitor/app').then(({ App: CapApp }) =>
      CapApp.addListener('backButton', () => {
        if (pageRef.current !== 'home') setPage('home');
        else CapApp.exitApp();
      }).then((h) => (remove = () => h.remove())),
    );
    return () => remove?.();
  }, []);

  const head = (
    <header className="cp-head portal-head">
      <span className="brand">
        <img src={APP_ICON} alt="" width={30} height={30} />
        <span>{APP_NAME}</span>
      </span>
      <span className="topbar-actions">
        {coupons.length > 0 && (
          <button className="coupon-btn" onClick={() => setPage('offers')} aria-label={t('Wholesale offers')} title={t('Wholesale offers')}>
            <TicketPercent size={20} />
            <span className="coupon-badge">{coupons.length}</span>
          </button>
        )}
        <button className="theme-btn" onClick={() => setTheme(NEXT_THEME[theme])} aria-label={t('Light / dark mode')} title={t('Light / dark mode')}>
          {theme === 'light' ? <Sun size={15} /> : theme === 'dark' ? <Moon size={15} /> : <Monitor size={15} />}
        </button>
        <LanguageButton />
      </span>
    </header>
  );

  return (
    <>
      <RankingsView
        libraryBase={libraryBase}
        initial="top"
        offers={coupons}
        onOpenOffer={(id) => {
          setPreselect(id);
          setPage('offers');
        }}
        list={list}
        onOpenList={() => setPage('list')}
        store={store}
        onStoreChange={setStore}
        head={
          <>
            {head}
            {update && (
              <div className="update-banner">
                <span>
                  <b>{t('New version available')}</b> ({t('build {n}', { n: update.build })})
                </span>
                <button className="btn primary" onClick={() => (window.location.href = update.url)}>
                  <Download size={16} /> {t('Download')}
                </button>
              </div>
            )}
          </>
        }
      >
        <button
          className="btn ghost signout"
          onClick={() => {
            if (confirm(t('Sign out on this device?'))) {
              signOut();
              location.reload();
            }
          }}
        >
          {t('Signed in as {name}', { name: signedInAs() ?? 'tester' })} · {t('Sign out')}
        </button>
        <p className="app-version">
          {__BUILD_NUMBER__
            ? `${APP_NAME} build ${__BUILD_NUMBER__}`
            : `${APP_NAME} web · updated ${new Date(__BUILT_AT__).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`}
        </p>
      </RankingsView>
      {page === 'list' && (
        <ToolPage title={t('Shopping list')} onClose={() => setPage('home')}>
          <ShoppingListCard list={list} page rankings={rankings.data} />
        </ToolPage>
      )}
      {page === 'offers' && (
        <CouponsView
          coupons={coupons}
          balance={offers.balance}
          balanceNote={offers.balanceNote}
          preselect={preselect}
          catalog={null}
          sales={null}
          settings={settings}
          claimsOn={false}
          onClose={() => {
            setPage('home');
            setPreselect(undefined);
          }}
        />
      )}
    </>
  );
}
