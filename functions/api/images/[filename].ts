import { getUploadedProductImage } from '../_r2Catalog';
import {
  isSafePublicImageFilename,
  SECURITY_RESPONSE_HEADERS,
} from '../_security';
import {
  getEdgeCachedResponse,
  putEdgeCachedResponse,
} from '../_shared/catalogFallback';
import { errorResponse, type Env } from '../_shared/types';

const ALLOWED_SERVE_MIMES = new Set(['image/webp', 'image/png', 'image/jpeg']);

/**
 * Serves owner/admin-uploaded product images strictly from Cloudflare R2 (`env.IMAGES`).
 * Zero D1 reads, zero KV reads.
 */
export const onRequestGet: PagesFunction<Env> = async (context) => {
  try {
    const rawName = String(context.params.filename || '').trim();
    if (!isSafePublicImageFilename(rawName)) {
      return errorResponse('Невалидно име на слика.', 400);
    }

    const url = new URL(context.request.url);
    const versionParam = url.searchParams.get('v');
    const hasVersion = Boolean(versionParam);
    const cacheControl = hasVersion
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=3600, must-revalidate';

    const canonicalUrl = new URL(context.request.url);
    canonicalUrl.searchParams.delete('r');
    const cacheKeyRequest = new Request(canonicalUrl.toString(), { method: 'GET' });

    const cached = await getEdgeCachedResponse(cacheKeyRequest);
    if (cached) return cached;

    const slikaKod = rawName.slice(0, -5); // strip validated ".webp"

    const uploaded = await getUploadedProductImage(
      context.env,
      slikaKod,
      versionParam
    );
    if (!uploaded) {
      return new Response('Not found', {
        status: 404,
        headers: {
          ...SECURITY_RESPONSE_HEADERS,
          'Cache-Control': 'no-store',
        },
      });
    }

    if (context.request.headers.get('If-None-Match') === uploaded.etag) {
      return new Response(null, {
        status: 304,
        headers: {
          ...SECURITY_RESPONSE_HEADERS,
          ETag: uploaded.etag,
          'Cache-Control': cacheControl,
        },
      });
    }

    const ct = (uploaded.contentType || '').toLowerCase();
    const safeCt = ALLOWED_SERVE_MIMES.has(ct) ? ct : 'image/webp';
    const response = new Response(uploaded.body, {
      status: 200,
      headers: {
        ...SECURITY_RESPONSE_HEADERS,
        'Content-Type': safeCt,
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Content-Disposition': 'inline',
        'Cache-Control': cacheControl,
        ETag: uploaded.etag,
      },
    });
    putEdgeCachedResponse(context, cacheKeyRequest, response);
    return response;
  } catch (err) {
    console.error('GET /api/images/:filename error:', err);
    return errorResponse('Грешка при вчитување на сликата.', 500);
  }
};
