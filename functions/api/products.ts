import {
  ALL_SHARD_IDS,
  hasCatalogStore,
  readCatalogJson,
  type CatalogMeta,
  type SifraShardIndex,
} from './_r2Catalog';
import {
  errorResponse,
  jsonResponse,
  type Env,
  type GroupedProduct,
} from './_shared/types';

/**
 * Lightweight zero-D1-read compatibility endpoint for direct GET /api/products calls.
 * The SPA storefront reads directly from /api/catalog/meta + /api/catalog/shard/:id
 * cached in browser IndexedDB for zero latency.
 */
export const onRequestGet: PagesFunction<Env> = async (context) => {
  try {
    if (!hasCatalogStore(context.env)) {
      return errorResponse('Складиштето за каталог не е поврзано.', 503);
    }

    const url = new URL(context.request.url);
    const q = (url.searchParams.get('q') || '').trim().slice(0, 120);
    const kategorija = (url.searchParams.get('kategorija') || '').trim();
    const excludeOwn =
      url.searchParams.get('exclude_own') === '1' && !kategorija;
    const rawPage = Number.parseInt(url.searchParams.get('page') || '1', 10);
    const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
    const rawLimit = Number.parseInt(url.searchParams.get('limit') || '24', 10);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(60, Math.max(1, rawLimit))
      : 24;

    const metaRes = await readCatalogJson<CatalogMeta>(
      context.env,
      'catalog_meta.json'
    );
    if (!metaRes?.data) {
      return jsonResponse({ items: [], total: 0, page: 1, totalPages: 1 }, 200, {
        'Cache-Control': 'no-store',
      });
    }

    // If searching an exact sifra, resolve O(1) via sifra_index
    if (q) {
      const idxRes = await readCatalogJson<SifraShardIndex>(
        context.env,
        'sifra_index.json'
      );
      const sid = idxRes?.data?.[q] || idxRes?.data?.[q.toLowerCase()];
      if (sid) {
        const shardGroups =
          (
            await readCatalogJson<GroupedProduct[]>(
              context.env,
              `public_shards/${sid}.json`
            )
          )?.data ?? [];
        const exact = shardGroups.filter(
          (g) =>
            g.parent_sku.toLowerCase() === q.toLowerCase() ||
            g.variants.some((v) => v.sifra.toLowerCase() === q.toLowerCase())
        );
        return jsonResponse(
          { items: exact, total: exact.length, page: 1, totalPages: 1 },
          200,
          { 'Cache-Control': 'no-store' }
        );
      }
      // Safe SQLi-proof empty response for arbitrary non-exact server query (SPA searches locally!)
      return jsonResponse({ items: [], total: 0, page: 1, totalPages: 1 }, 200, {
        'Cache-Control': 'no-store',
      });
    }

    // Non-search browse: stream only enough non-empty public shards to satisfy page 1
    const nonEmptyShardIds = ALL_SHARD_IDS.filter(
      (sid) => (metaRes.data.publicShardCounts?.[sid] ?? 0) > 0
    );
    const items: GroupedProduct[] = [];
    for (const sid of nonEmptyShardIds) {
      if (items.length >= page * limit) break;
      const groups =
        (
          await readCatalogJson<GroupedProduct[]>(
            context.env,
            `public_shards/${sid}.json`
          )
        )?.data ?? [];
      for (const g of groups) {
        if (kategorija && g.kategorija !== kategorija) continue;
        if (excludeOwn && g.kategorija === 'Наши производи') continue;
        items.push(g);
      }
    }

    const total = Math.max(items.length, metaRes.data.activeArticles);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (Math.min(page, totalPages) - 1) * limit;

    return jsonResponse(
      {
        items: items.slice(offset, offset + limit),
        total,
        page: Math.min(page, totalPages),
        totalPages,
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  } catch (err) {
    console.error('GET /api/products error:', err);
    return errorResponse('Грешка при вчитување на производите.', 500);
  }
};
