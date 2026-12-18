// After `vite build` for the Top sellers portal (website hosting, e.g. Cloudflare Pages):
// drop the shelf-recognition files the portal never loads, and write hosting headers.
import { rmSync, writeFileSync } from 'node:fs';

const out = process.argv[2] || 'dist';
for (const p of ['starter/file', 'starter/manifest.json']) rmSync(`${out}/${p}`, { recursive: true, force: true });

// The portal has no on-device recognition, so it doesn't need ShelfScan's cross-origin isolation.
writeFileSync(
  `${out}/_headers`,
  `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()

/assets/*
  Cache-Control: public, max-age=31536000, immutable

/sw.js
  Cache-Control: no-cache
`,
);
console.log(`Trimmed ${out} for website hosting.`);
