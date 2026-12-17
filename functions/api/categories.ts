import {
  hasCatalogStore,
  readCatalogJson,
  type CatalogMeta,
} from './_r2Catalog';
import {
  errorResponse,
  jsonResponse,
  type Env,
} from './_shared/types';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  try {
    if (!hasCatalogStore(context.env)) {
      return errorResponse('Складиштето за каталог не е поврзано.', 503);
    }

    const metaRes = await readCatalogJson<CatalogMeta>(
      context.env,
      'catalog_meta.json'
    );
    if (!metaRes?.data) {
      return errorResponse('Категориите сè уште не се иницијализирани.', 503);
    }

    const meta = metaRes.data;
    return jsonResponse(
      {
        total_parent_articles: meta.activeArticles,
        total_skus: meta.activeSkus,
        total_products: meta.activeArticles,
        categories: meta.categories ?? [],
      },
      200,
      {
        'Cache-Control': 'no-store, max-age=0',
      }
    );
  } catch (err) {
    console.error('GET /api/categories error:', err);
    return errorResponse('Грешка при вчитување на категориите.', 500);
  }
};
