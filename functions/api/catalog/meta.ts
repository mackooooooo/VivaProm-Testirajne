import {
  hasCatalogStore,
  readCatalogJson,
  stripInternalMetaFields,
  type CatalogMeta,
} from '../_r2Catalog';
import { errorResponse, jsonResponse, type Env } from '../_shared/types';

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
      return errorResponse('Каталогот сè уште не е иницијализиран.', 503);
    }

    return jsonResponse(
      {
        ok: true,
        ...stripInternalMetaFields(metaRes.data),
      },
      200,
      {
        'Cache-Control': 'no-store, max-age=0',
      }
    );
  } catch (err) {
    console.error('GET /api/catalog/meta error:', err);
    return errorResponse('Грешка при вчитување на каталогот.', 500);
  }
};
