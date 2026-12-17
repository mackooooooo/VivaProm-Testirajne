import type { Env, ProductRow } from './types';

export interface ProductOverrideRow {
  id: number;
  deleted: number;
  parent_sku: string;
  parent_naziv: string;
  varijanta_tip: string;
  varijanta_vrednost: string;
  sifra: string;
  slika_kod: string;
  naziv_mk: string;
  prodcenad: number;
  kategorija: string;
  podkategorija: string;
  pod_podkategorija: string;
  aktiven: number;
  opis_mk: string;
  updated_at: string;
}

export function isD1QuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('D1_ERROR') ||
    msg.includes('daily row read limit') ||
    msg.includes('exceeded') ||
    msg.includes('quota')
  );
}

export function computePriceShardKey(sifra: string): string {
  let h = 0;
  for (let i = 0; i < sifra.length; i++) {
    h = (Math.imul(h, 31) + sifra.charCodeAt(i)) >>> 0;
  }
  return (h % 16).toString(16);
}

export async function fetchStaticAssetJson<T>(
  env: Env,
  requestUrl: string,
  assetPath: string
): Promise<T | null> {
  if (!env.ASSETS) return null;
  try {
    const origin = new URL(requestUrl).origin;
    const assetReq = new Request(`${origin}${assetPath}`, { method: 'GET' });
    const res = await env.ASSETS.fetch(assetReq);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function recordProductOverride(
  db: D1Database,
  product: Pick<
    ProductRow,
    | 'id'
    | 'parent_sku'
    | 'parent_naziv'
    | 'varijanta_tip'
    | 'varijanta_vrednost'
    | 'sifra'
    | 'slika_kod'
    | 'naziv_mk'
    | 'prodcenad'
    | 'kategorija'
    | 'podkategorija'
    | 'pod_podkategorija'
    | 'aktiven'
    | 'opis_mk'
  >
): Promise<void> {
  const now = String(Date.now());
  await db
    .prepare(
      `INSERT INTO product_overrides (
         id, deleted, parent_sku, parent_naziv, varijanta_tip, varijanta_vrednost,
         sifra, slika_kod, naziv_mk, prodcenad, kategorija, podkategorija,
         pod_podkategorija, aktiven, opis_mk, updated_at
       ) VALUES (?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         deleted = 0,
         parent_sku = excluded.parent_sku,
         parent_naziv = excluded.parent_naziv,
         varijanta_tip = excluded.varijanta_tip,
         varijanta_vrednost = excluded.varijanta_vrednost,
         sifra = excluded.sifra,
         slika_kod = excluded.slika_kod,
         naziv_mk = excluded.naziv_mk,
         prodcenad = excluded.prodcenad,
         kategorija = excluded.kategorija,
         podkategorija = excluded.podkategorija,
         pod_podkategorija = excluded.pod_podkategorija,
         aktiven = excluded.aktiven,
         opis_mk = excluded.opis_mk,
         updated_at = excluded.updated_at`
    )
    .bind(
      product.id,
      product.parent_sku,
      product.parent_naziv,
      product.varijanta_tip || '',
      product.varijanta_vrednost || '',
      product.sifra,
      product.slika_kod,
      product.naziv_mk,
      Number(product.prodcenad) || 0,
      product.kategorija,
      product.podkategorija,
      product.pod_podkategorija,
      Number(product.aktiven) === 1 ? 1 : 0,
      product.opis_mk || '',
      now
    )
    .run()
    .catch((err) => {
      console.warn('Non-fatal product_overrides upsert error:', err);
    });
}

export async function recordProductDeleted(
  db: D1Database,
  id: number
): Promise<void> {
  const now = String(Date.now());
  await db
    .prepare(
      `INSERT INTO product_overrides (id, deleted, updated_at)
       VALUES (?, 1, ?)
       ON CONFLICT(id) DO UPDATE SET deleted = 1, updated_at = excluded.updated_at`
    )
    .bind(id, now)
    .run()
    .catch((err) => {
      console.warn('Non-fatal product_overrides delete mark error:', err);
    });
}

export async function getEdgeCachedResponse(
  request: Request
): Promise<Response | null> {
  try {
    const cache = (caches as unknown as { default?: Cache }).default;
    if (!cache) return null;
    const hit = await cache.match(new Request(request.url, { method: 'GET' }));
    return hit ?? null;
  } catch {
    return null;
  }
}

export function putEdgeCachedResponse(
  ctx: { waitUntil?: (p: Promise<unknown>) => void },
  request: Request,
  response: Response
): void {
  try {
    const cache = (caches as unknown as { default?: Cache }).default;
    if (!cache) return;
    const putPromise = cache.put(
      new Request(request.url, { method: 'GET' }),
      response.clone()
    );
    if (ctx.waitUntil) {
      ctx.waitUntil(putPromise);
    }
  } catch {
    // ignore cache errors in local dev
  }
}

export async function purgeCatalogOverlayEdgeCache(
  requestUrl: string
): Promise<void> {
  try {
    const cache = (caches as unknown as { default?: Cache }).default;
    if (!cache) return;
    const origin = new URL(requestUrl).origin;
    await cache.delete(
      new Request(`${origin}/api/catalog-overlay`, { method: 'GET' })
    );
  } catch {
    // ignore cache errors in local dev
  }
}
