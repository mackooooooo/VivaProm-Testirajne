import { SECURITY_RESPONSE_HEADERS } from '../../../_security';
import {
  hasCatalogStore,
  isValidShardId,
  readCatalogRawText,
} from '../../../_r2Catalog';
import { errorResponse, type Env } from '../../../_shared/types';
import { requireAdminAuth } from '../../_auth';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    const id = String(context.params.id || '').trim();
    if (!isValidShardId(id)) {
      return errorResponse('Невалиден ID на шард.', 400);
    }

    if (!hasCatalogStore(context.env)) {
      return errorResponse('Складиштето за каталог не е поврзано.', 503);
    }

    const url = new URL(context.request.url);
    const vParam = url.searchParams.get('v');
    const raw = await readCatalogRawText(
      context.env,
      `shards/${id}.json`,
      vParam
    );

    if (!raw) {
      return new Response('[]', {
        status: 200,
        headers: {
          ...SECURITY_RESPONSE_HEADERS,
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store, max-age=0',
        },
      });
    }

    const cacheControl =
      vParam && /^\d{1,20}$/.test(vParam)
        ? 'private, max-age=31536000, immutable'
        : 'no-store, max-age=0';

    return new Response(raw.body, {
      status: 200,
      headers: {
        ...SECURITY_RESPONSE_HEADERS,
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': cacheControl,
        ...(raw.etag ? { ETag: raw.etag } : {}),
      },
    });
  } catch (err) {
    console.error('GET /api/admin/catalog/shard/:id error:', err);
    return errorResponse('Грешка при вчитување на админ шардот.', 500);
  }
};
