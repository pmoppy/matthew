/**
 * Which app this build is. The same code builds two apps:
 * - ShelfScan (default): the full shelf checker.
 * - Top sellers portal (VITE_APP=portal): only Top sellers / Top NPD, offers and the shopping list.
 */
export const PORTAL: boolean = import.meta.env.VITE_APP === 'portal';
export const APP_NAME = PORTAL ? 'Top sellers portal' : 'ShelfScan';
export const APP_ICON = `${import.meta.env.BASE_URL}${PORTAL ? 'portal-icon.svg' : 'icon.svg'}`;
