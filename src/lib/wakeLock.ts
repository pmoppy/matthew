import { useEffect } from 'react';

/**
 * Keeps the screen on while the component is shown (e.g. barcodes being scanned at a counter),
 * where the browser supports it (Chrome/Edge/Samsung, Safari 16.4+, Firefox 126+). Silently does
 * nothing elsewhere. The browser drops the lock when the tab is hidden, so it is taken again on return.
 */
export function useWakeLock(active = true) {
  useEffect(() => {
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock;
    if (!active || !wl) return;
    let lock: { release: () => Promise<void> } | null = null;
    let live = true;
    const take = () => {
      if (document.visibilityState !== 'visible') return;
      wl.request('screen')
        .then((l) => {
          if (live) lock = l;
          else void l.release();
        })
        .catch(() => {});
    };
    take();
    document.addEventListener('visibilitychange', take);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', take);
      void lock?.release().catch(() => {});
    };
  }, [active]);
}
