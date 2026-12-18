import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ortVersion: string = JSON.parse(
  readFileSync(new URL('./node_modules/onnxruntime-web/package.json', import.meta.url), 'utf8'),
).version;

const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
};

export default defineConfig(({ mode }) => {
  // "capacitor" = the Android APK build: everything is bundled inside the app,
  // so the ONNX Runtime WASM ships locally and no service worker is needed.
  const native = mode === 'capacitor';
  // Web version on GitHub Pages lives under /<repo>/ (set by the Pages workflow).
  const base = native ? '/' : process.env.VITE_BASE || '/';
  // VITE_APP=portal builds the second app, the Top sellers portal (see src/lib/app.ts).
  const portal = process.env.VITE_APP === 'portal';
  return {
  base,
  plugins: [
    react(),
    portal && {
      name: 'portal-html',
      transformIndexHtml: (html: string) => {
        // Absolute address for link previews (WhatsApp, iMessage, LinkedIn...). Set VITE_SITE_URL once the
        // site has its own domain; on Cloudflare Pages it falls back to the deployment's own address.
        const site = (process.env.VITE_SITE_URL || process.env.CF_PAGES_URL || '').replace(/\/+$/, '');
        const abs = (path: string) => (site ? `${site}${base}${path}` : `${base}${path}`);
        const description = 'Top sellers and new lines for your store, what you are missing, and this week\'s wholesale offers.';
        const meta = [
          `<link rel="icon" href="${base}portal-192.png" type="image/png" sizes="192x192" />`,
          `<meta property="og:type" content="website" />`,
          `<meta property="og:title" content="Top sellers portal" />`,
          `<meta property="og:description" content="${description}" />`,
          `<meta property="og:image" content="${abs('portal-og.jpg')}" />`,
          `<meta property="og:image:width" content="1200" />`,
          `<meta property="og:image:height" content="630" />`,
          site ? `<meta property="og:url" content="${site}${base}" />` : '',
          `<meta name="twitter:card" content="summary_large_image" />`,
          // A test site behind a sign-in: keep it out of search results for now.
          `<meta name="robots" content="noindex" />`,
        ]
          .filter(Boolean)
          .join('\n    ');
        return html
          .replace(/ShelfScan/g, 'Top sellers portal')
          .replace('icon.svg', 'portal-icon.svg')
          .replace('apple-touch-icon.png', 'portal-apple-touch-icon.png')
          .replace(/Photograph a shelf, identify every product and get top-seller recommendations\./, description)
          .replace('</head>', `  ${meta}\n  </head>`);
      },
    },
    VitePWA({
      disable: native,
      registerType: 'autoUpdate',
      includeAssets: portal ? ['portal-icon.svg', 'portal-apple-touch-icon.png'] : ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: base,
        name: portal ? 'Top sellers portal' : 'ShelfScan – shelf & top-seller checker',
        short_name: portal ? 'Top sellers' : 'ShelfScan',
        description: portal
          ? 'Top sellers and new lines for your store, with wholesale offers.'
          : 'Photograph a shelf, identify every product and get top-seller recommendations.',
        theme_color: portal ? '#185752' : '#26374f',
        background_color: '#f3efe7',
        display: 'standalone',
        orientation: 'portrait',
        start_url: base,
        scope: base,
        icons: portal
          ? [
              { src: 'portal-192.png', sizes: '192x192', type: 'image/png' },
              { src: 'portal-512.png', sizes: '512x512', type: 'image/png' },
              { src: 'portal-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            ]
          : [
              { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
              { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
              { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // The portal web build shares ShelfScan's sample data (one level up), so leave its copy out.
        globIgnores: portal ? ['**/starter/**', '**/node_modules/**'] : ['**/node_modules/**'],
        // The portal lives at <base>portal/ with its own service worker: don't answer its pages with ShelfScan.
        navigateFallbackDenylist: portal ? [] : [/\/portal\//],
        // The ONNX Runtime WASM binaries are large; cache them at runtime instead of precaching.
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('/onnxruntime-web@'),
            handler: 'CacheFirst',
            options: { cacheName: 'ort-runtime', expiration: { maxEntries: 8 } },
          },
        ],
      },
    }),
  ],
  // Use the non-bundled ORT build so its ~28 MB WASM binary is not copied into
  // dist (Cloudflare Pages caps files at 25 MB). It is fetched from jsDelivr on
  // first use and cached by the service worker for offline use.
  resolve: {
    alias: native
      ? []
      : [
          {
            find: /^onnxruntime-web\/webgpu$/,
            replacement: fileURLToPath(new URL('./node_modules/onnxruntime-web/dist/ort.webgpu.min.mjs', import.meta.url)),
          },
        ],
  },
  define: {
    __ORT_WASM_BASE__: JSON.stringify(native ? '' : `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ortVersion}/dist/`),
    __NATIVE__: JSON.stringify(native),
    __BUILD_NUMBER__: JSON.stringify(Number(process.env.VITE_BUILD_NUMBER || 0)),
    __BUILT_AT__: JSON.stringify(new Date().toISOString()),
    __REPO__: JSON.stringify(process.env.GITHUB_REPOSITORY || 'pmoppy/matthew'),
  },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  server: { headers: isolation },
  preview: { headers: isolation },
};
});
