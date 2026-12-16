import {
  fetchStaticAssetJson,
  getEdgeCachedResponse,
  putEdgeCachedResponse,
} from './_shared/catalogFallback';
import {
  errorResponse,
  jsonResponse,
  MAIN_CATEGORY_ORDER,
  type Env,
} from './_shared/types';

interface CategoryCountRow {
  kategorija: string;
  podkategorija: string;
  pod_podkategorija: string;
  article_count: number;
  sku_count: number;
}

interface SubSubNode {
  name: string;
  article_count: number;
  sku_count: number;
  count: number;
}

interface SubNode {
  name: string;
  article_count: number;
  sku_count: number;
  count: number;
  children: SubSubNode[];
}

interface MainNode {
  name: string;
  article_count: number;
  sku_count: number;
  count: number;
  children: SubNode[];
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const cached = await getEdgeCachedResponse(context.request);
  if (cached) return cached;

  try {
    // Fast zero-scan path: if no admin overrides exist (or D1 quota is reached), serve static 30 KB categories.json
    let hasOverrides = false;
    let d1Available = true;
    try {
      const ovCount = await context.env.DB.prepare(
        'SELECT COUNT(*) AS cnt FROM product_overrides'
      ).first<{ cnt: number }>();
      hasOverrides = Number(ovCount?.cnt ?? 0) > 0;
    } catch {
      d1Available = false;
    }

    if (!hasOverrides || !d1Available) {
      const staticCats = await fetchStaticAssetJson<Record<string, unknown>>(
        context.env,
        context.request.url,
        '/data/categories.json'
      );
      if (staticCats) {
        const res = jsonResponse(staticCats, 200, {
          'Cache-Control': 'public, max-age=120, s-maxage=600',
        });
        putEdgeCachedResponse(context, context.request, res);
        return res;
      }
    }

    const query = `
      SELECT
        kategorija,
        podkategorija,
        pod_podkategorija,
        COUNT(DISTINCT parent_sku) AS article_count,
        COUNT(*) AS sku_count
      FROM products
      WHERE aktiven = 1
      GROUP BY kategorija, podkategorija, pod_podkategorija
    `;
    const result = await context.env.DB.prepare(query).all<CategoryCountRow>();
    const rows = result.results ?? [];

    const mainMap = new Map<
      string,
      {
        article_count: number;
        sku_count: number;
        subs: Map<
          string,
          { article_count: number; sku_count: number; subSubs: SubSubNode[] }
        >;
      }
    >();

    let totalArticles = 0;
    let totalSkus = 0;

    for (const row of rows) {
      const aCnt = Number(row.article_count) || 0;
      const sCnt = Number(row.sku_count) || 0;
      totalArticles += aCnt;
      totalSkus += sCnt;

      let mainEntry = mainMap.get(row.kategorija);
      if (!mainEntry) {
        mainEntry = { article_count: 0, sku_count: 0, subs: new Map() };
        mainMap.set(row.kategorija, mainEntry);
      }
      mainEntry.article_count += aCnt;
      mainEntry.sku_count += sCnt;

      let subEntry = mainEntry.subs.get(row.podkategorija);
      if (!subEntry) {
        subEntry = { article_count: 0, sku_count: 0, subSubs: [] };
        mainEntry.subs.set(row.podkategorija, subEntry);
      }
      subEntry.article_count += aCnt;
      subEntry.sku_count += sCnt;
      subEntry.subSubs.push({
        name: row.pod_podkategorija,
        article_count: aCnt,
        sku_count: sCnt,
        count: aCnt,
      });
    }

    const orderIndex = (name: string): number => {
      const idx = (MAIN_CATEGORY_ORDER as readonly string[]).indexOf(name);
      return idx === -1 ? 999 : idx;
    };

    const categories: MainNode[] = Array.from(mainMap.entries())
      .sort((a, b) => {
        const diff = orderIndex(a[0]) - orderIndex(b[0]);
        if (diff !== 0) return diff;
        return b[1].article_count - a[1].article_count;
      })
      .map(([name, mainEntry]) => ({
        name,
        article_count: mainEntry.article_count,
        sku_count: mainEntry.sku_count,
        count: mainEntry.article_count,
        children: Array.from(mainEntry.subs.entries())
          .sort(
            (a, b) =>
              b[1].article_count - a[1].article_count ||
              b[1].sku_count - a[1].sku_count ||
              a[0].localeCompare(b[0], 'mk')
          )
          .map(([subName, subEntry]) => ({
            name: subName,
            article_count: subEntry.article_count,
            sku_count: subEntry.sku_count,
            count: subEntry.article_count,
            children: subEntry.subSubs.sort(
              (a, b) =>
                b.article_count - a.article_count ||
                b.sku_count - a.sku_count ||
                a.name.localeCompare(b.name, 'mk')
            ),
          })),
      }));

    const response = jsonResponse(
      {
        total_parent_articles: totalArticles,
        total_skus: totalSkus,
        total_products: totalSkus,
        categories,
      },
      200,
      {
        'Cache-Control': 'public, max-age=120, s-maxage=600',
      }
    );
    putEdgeCachedResponse(context, context.request, response);
    return response;
  } catch (err) {
    console.error('GET /api/categories error:', err);
    const staticCats = await fetchStaticAssetJson<Record<string, unknown>>(
      context.env,
      context.request.url,
      '/data/categories.json'
    );
    if (staticCats) {
      return jsonResponse(staticCats, 200, {
        'Cache-Control': 'public, max-age=120, s-maxage=600',
      });
    }
    return errorResponse('Грешка при вчитување на категориите.', 500);
  }
};
