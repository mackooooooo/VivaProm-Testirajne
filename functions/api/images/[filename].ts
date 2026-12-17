import {
  detectVerifiedImageType,
  isSafePublicImageFilename,
  SECURITY_RESPONSE_HEADERS,
} from '../_security';
import { getUploadedProductImage } from '../_r2Catalog';
import {
  getEdgeCachedResponse,
  putEdgeCachedResponse,
} from '../_shared/catalogFallback';
import { errorResponse, type Env } from '../_shared/types';

const ALLOWED_SERVE_MIMES = new Set(['image/webp', 'image/png', 'image/jpeg']);

interface StoredImageRow {
  content_type: string;
  image_data: string;
  updated_at: string;
}

function decodeBase64(base64: string): Uint8Array<ArrayBuffer> | null {
  try {
    const clean = base64.includes(',') ? base64.slice(base64.indexOf(',') + 1) : base64;
    const binary = atob(clean);
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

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

    // 1. Primary: R2 `IMAGES` or KV `DATA_KV` (0 D1 reads!)
    const uploaded = await getUploadedProductImage(
      context.env,
      slikaKod,
      versionParam
    );
    if (uploaded) {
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
    }

    // 2. Legacy D1 fallback ONLY if neither R2 nor KV had this image
    let row: StoredImageRow | null = null;
    try {
      row = await context.env.DB.prepare(
        'SELECT content_type, image_data, updated_at FROM product_images WHERE slika_kod = ?'
      )
        .bind(slikaKod)
        .first<StoredImageRow>();
    } catch {
      row = null;
    }

    if (!row || !row.image_data) {
      return new Response('Not found', {
        status: 404,
        headers: {
          ...SECURITY_RESPONSE_HEADERS,
          'Cache-Control': 'no-store',
        },
      });
    }

    const etag = `W/"${slikaKod}-${row.updated_at || '1'}"`;
    if (context.request.headers.get('If-None-Match') === etag) {
      return new Response(null, {
        status: 304,
        headers: {
          ...SECURITY_RESPONSE_HEADERS,
          ETag: etag,
          'Cache-Control': cacheControl,
        },
      });
    }

    const bytes = decodeBase64(row.image_data);
    if (!bytes || bytes.byteLength === 0) {
      return new Response('Not found', {
        status: 404,
        headers: {
          ...SECURITY_RESPONSE_HEADERS,
          'Cache-Control': 'no-store',
        },
      });
    }

    const verifiedMime = detectVerifiedImageType(bytes);
    if (!verifiedMime) {
      return new Response('Not found', {
        status: 404,
        headers: {
          ...SECURITY_RESPONSE_HEADERS,
          'Cache-Control': 'no-store',
        },
      });
    }

    const ct = (row.content_type || '').toLowerCase();
    const safeContentType = ALLOWED_SERVE_MIMES.has(ct) ? ct : verifiedMime;

    const response = new Response(bytes, {
      status: 200,
      headers: {
        ...SECURITY_RESPONSE_HEADERS,
        'Content-Type': safeContentType,
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Content-Disposition': 'inline',
        'Cache-Control': cacheControl,
        ETag: etag,
      },
    });
    putEdgeCachedResponse(context, cacheKeyRequest, response);
    return response;
  } catch (err) {
    console.error('GET /api/images/[filename] error:', err);
    return new Response('Image temporarily unavailable', {
      status: 503,
      headers: {
        ...SECURITY_RESPONSE_HEADERS,
        'Cache-Control': 'no-store',
      },
    });
  }
};
