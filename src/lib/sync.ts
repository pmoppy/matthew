import { buildCatalog, catalogFromIndex, listFromWorker, saveCatalog, type CatalogState } from './catalog';
import { parseSales } from './sales';
import { getSession, isModelCached } from './ort';
import { getEmbedder, type Settings } from './types';

/**
 * Where the product library comes from. Set VITE_CATALOG_URL at build time
 * (e.g. your R2 catalogue Worker) so field users never see any set-up. The
 * built-in starter library in public/starter is used otherwise.
 */
export const DEFAULT_CATALOG_URL: string = (import.meta.env.VITE_CATALOG_URL as string | undefined)?.trim() || `${import.meta.env.BASE_URL}starter`;

export function catalogSource(s: Settings): string {
  return s.catalogUrl.trim() || DEFAULT_CATALOG_URL;
}

const MAX_AGE_MS = 6 * 60 * 60 * 1000;

export function needsSync(catalog: CatalogState | null, s: Settings): 'full' | 'refresh' | null {
  if (!catalog || catalog.source !== catalogSource(s) || catalog.embedderId !== s.embedderId) return 'full';
  if (Date.now() - catalog.updatedAt > MAX_AGE_MS) return 'refresh';
  return null;
}

export interface SyncResult {
  catalog: CatalogState;
  salesCsv: string | null;
  detectorUrl?: string;
}

/** Download the manifest, learn any new product photos and fetch the sales ranking. */
export async function syncLibrary(s: Settings, onProgress: (msg: string, frac: number) => void): Promise<SyncResult> {
  const base = catalogSource(s);
  onProgress('Checking product library', 0);
  const { refs, salesUrl, detectorUrl, version, indexes, categories, aspects } = await listFromWorker(base);
  if (!refs.length) throw new Error('The product library is empty.');
  let salesCsv: string | null = null;
  if (salesUrl) {
    const r = await fetch(salesUrl, { cache: 'no-store' });
    if (r.ok) {
      salesCsv = await r.text();
      parseSales(salesCsv); // validate
    }
  }
  // Prefer pre-computed fingerprints; fall back to learning each photo on the device.
  const index = indexes[s.embedderId];
  let catalog: CatalogState;
  try {
    if (!index) throw new Error('no index');
    catalog = await catalogFromIndex(refs, index, s.embedderId, base, onProgress);
  } catch (e) {
    if (index) console.warn('Fingerprint index unusable, learning photos on device', e);
    catalog = await buildCatalog(refs, s.embedderId, base, onProgress);
  }
  catalog.version = version;
  catalog.categories = categories;
  catalog.aspects = aspects;
  await saveCatalog(catalog);
  return { catalog, salesCsv, detectorUrl };
}

/** Cheap check (manifest only) whether the published library changed since the last sync. */
export async function libraryChanged(catalog: CatalogState, s: Settings): Promise<boolean> {
  try {
    const base = catalogSource(s).replace(/\/+$/, '');
    const res = await fetch(new URL(`${base}/manifest.json`, location.href).toString(), { cache: 'no-store' });
    if (!res.ok) return false;
    const m = (await res.json()) as { generated?: string };
    return !!m.generated && m.generated !== catalog.version;
  } catch {
    return false; // offline: keep using the cached library
  }
}

/**
 * Download (first run) and load the detector + recognition models up front,
 * so the first scan is fast and works offline in-store.
 */
export async function prepareModels(s: Settings, onProgress: (msg: string, frac: number) => void): Promise<void> {
  const emb = getEmbedder(s.embedderId);
  const jobs: { label: string; run: (p: (f: number) => void) => Promise<unknown> }[] = [];
  if (s.detectorUrl) jobs.push({ label: 'Downloading product detector', run: (p) => getSession(s.detectorUrl, p) });
  jobs.push({ label: 'Downloading recognition model', run: (p) => getSession(emb.url, p, emb.dataUrl) });
  for (let i = 0; i < jobs.length; i++) {
    await jobs[i].run((f) => onProgress(jobs[i].label, (i + f) / jobs.length));
  }
}

export async function modelsCached(s: Settings): Promise<boolean> {
  const emb = getEmbedder(s.embedderId);
  const urls = [s.detectorUrl, emb.dataUrl ?? emb.url].filter(Boolean) as string[];
  return (await Promise.all(urls.map(isModelCached))).every(Boolean);
}

/**
 * The published sales ranking, fetched on every launch (it is only a few KB),
 * so ranking changes reach phones even if the library version stamp did not
 * change. Returns null when offline or when there is no sales file.
 */
export async function fetchLibrarySales(s: Settings): Promise<string | null> {
  try {
    const base = catalogSource(s).replace(/\/+$/, '');
    const res = await fetch(new URL(`${base}/manifest.json`, location.href).toString(), { cache: 'no-store' });
    if (!res.ok) return null;
    const m = (await res.json()) as { sales?: string | null };
    if (!m.sales) return null;
    const url = new URL(`${base}/file/${m.sales.split('/').map(encodeURIComponent).join('/')}`, location.href).toString();
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) return null;
    const text = await r.text();
    parseSales(text); // validate before using
    return text;
  } catch {
    return null;
  }
}
