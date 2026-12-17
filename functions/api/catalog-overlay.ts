import {
  getEdgeCachedResponse,
  putEdgeCachedResponse,
  type ProductOverrideRow,
} from './_shared/catalogFallback';
import { jsonResponse, type Env } from './_shared/types';

/**
 * Tiny real-time admin overlay endpoint (reads ONLY edited products + custom uploaded images,
 * typically 0–50 rows instead of scanning all 14,997 catalog rows).
 * Gracefully returns empty overlay with HTTP 200 if D1 free-tier read quota is reached.
 */
export const onRequestGet: PagesFunction<Env> = async (context) => {
  const url = new URL(context.request.url);
  const bypassCache = url.searchParams.has('t');

  if (!bypassCache) {
    const cached = await getEdgeCachedResponse(context.request);
    if (cached) return cached;
  }

  try {
    let coreReadFailed = false;

    const [overridesRes, imagesRes, defaultActiveRow, imageStatusRes] = await Promise.all([
      context.env.DB.prepare(
        `SELECT id, deleted, parent_sku, parent_naziv, varijanta_tip, varijanta_vrednost,
                sifra, slika_kod, naziv_mk, prodcenad, kategorija, podkategorija,
                pod_podkategorija, aktiven, opis_mk, updated_at
         FROM product_overrides`
      )
        .all<ProductOverrideRow>()
        .catch(() => {
          coreReadFailed = true;
          return { results: [] as ProductOverrideRow[] };
        }),
      context.env.DB.prepare(
        `SELECT slika_kod, updated_at FROM product_images`
      )
        .all<{ slika_kod: string; updated_at: string }>()
        .catch(() => {
          coreReadFailed = true;
          return { results: [] as { slika_kod: string; updated_at: string }[] };
        }),
      context.env.DB.prepare(
        `SELECT value FROM catalog_settings WHERE key = 'default_active' LIMIT 1`
      )
        .first<{ value: string }>()
        .catch(() => {
          // Table may not exist yet or D1 quota error — mark degraded only if overrides/images failed too
          return null;
        }),
      context.env.DB.prepare(
        `SELECT parent_sku, image_status FROM image_status_overrides`
      )
        .all<{ parent_sku: string; image_status: string }>()
        .catch(() => ({
          results: [] as { parent_sku: string; image_status: string }[],
        })),
    ]);

    const defaultActive = defaultActiveRow?.value !== '0';

    const images: Record<string, string> = {};
    for (const row of imagesRes.results ?? []) {
      if (row.slika_kod && row.updated_at) {
        images[row.slika_kod] = row.updated_at;
      }
    }

    const imageStatuses: Record<string, string> = {};
    for (const row of imageStatusRes.results ?? []) {
      if (row.parent_sku && row.image_status) {
        imageStatuses[row.parent_sku] = row.image_status;
      }
    }

    // NEVER cache a partial/degraded response (e.g. if product_images failed transiently while overrides succeeded)
    const response = jsonResponse(
      {
        ok: true,
        defaultActive,
        overrides: overridesRes.results ?? [],
        images,
        imageStatuses,
        ...(coreReadFailed ? { degraded: true } : {}),
      },
      200,
      {
        'Cache-Control':
          bypassCache || coreReadFailed
            ? 'no-store'
            : 'public, max-age=15, s-maxage=15',
      }
    );

    if (!bypassCache && !coreReadFailed) {
      putEdgeCachedResponse(context, context.request, response);
    }

    return response;
  } catch (err) {
    console.warn('GET /api/catalog-overlay degraded fallback:', err);
    return jsonResponse(
      {
        ok: true,
        defaultActive: true,
        overrides: [],
        images: {},
        imageStatuses: {},
        degraded: true,
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  }
};
