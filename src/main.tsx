import { lazy, StrictMode, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { SignInGate } from './components/SignIn';
import { initLang, onLangChange } from './lib/i18n';
import '@fontsource-variable/source-sans-3';
import '@fontsource-variable/fraunces';
import './styles.css';

// The installed web app updates itself via its service worker; the APK checks GitHub Releases instead.
if (!__NATIVE__) registerSW({ immediate: true });

// One codebase, two apps: VITE_APP=portal builds the Top sellers portal (no shelf recognition bundled).
const AppMain = lazy(() => (import.meta.env.VITE_APP === 'portal' ? import('./PortalApp') : import('./App')));

/** Re-renders everything when the language changes (text comes from t(), read at render time). */
function Root() {
  const [, setLang] = useState('');
  useEffect(() => {
    const off = onLangChange(setLang);
    return () => {
      off();
    };
  }, []);
  return (
    <SignInGate>
      <Suspense fallback={null}>
        <AppMain />
      </Suspense>
    </SignInGate>
  );
}

initLang().finally(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Root />
    </StrictMode>,
  ),
);
