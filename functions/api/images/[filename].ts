import {
  detectVerifiedImageType,
  isSafePublicImageFilename,
  SECURITY_RESPONSE_HEADERS,
} from '../_security';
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
    const hasVersion = Boolean(url.searchParams.get('v'));
    // Versioned URLs (?v=<timestamp>) are content-addressed per upload -> safe to cache for 1 year
    const cacheControl = hasVersion
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=3600, must-revalidate';

    // Strip any transient retry parameter (?r=1) from edge cache key so retries hit the same cache entry
    const canonicalUrl = new URL(context.request.url);
    canonicalUrl.searchParams.delete('r');
    const cacheKeyRequest = new Request(canonicalUrl.toString(), { method: 'GET' });

    const cached = await getEdgeCachedResponse(cacheKeyRequest);
    if (cached) return cached;

    // 1. Try R2 bucket if configured
    if (context.env.IMAGES) {
      const obj = await context.env.IMAGES.get(rawName);
      if (obj) {
        const headers = new Headers(SECURITY_RESPONSE_HEADERS);
        obj.writeHttpMetadata(headers);
        const ct = (headers.get('Content-Type') || '').toLowerCase();
        if (!ALLOWED_SERVE_MIMES.has(ct)) {
          headers.set('Content-Type', 'image/webp');
        }
        headers.set('Content-Security-Policy', "default-src 'none'; sandbox");
        headers.set('Content-Disposition', 'inline');
        headers.set('Cache-Control', cacheControl);
        headers.set('ETag', obj.httpEtag);
        const res = new Response(obj.body, { status: 200, headers });
        putEdgeCachedResponse(context, cacheKeyRequest, res);
        return res;
      }
    }

    // 2. Serve admin-uploaded image stored in D1 product_images table (with 1 automatic retry on transient D1 error)
    const slikaKod = rawName.slice(0, -5); // strip validated ".webp"
    let row: StoredImageRow | null = null;
    try {
      row = await context.env.DB.prepare(
        'SELECT content_type, image_data, updated_at FROM product_images WHERE slika_kod = ?'
      )
        .bind(slikaKod)
        .first<StoredImageRow>();
    } catch (firstErr) {
      // Single brief retry for transient edge/D1 hiccup
      await new Promise((resolve) => setTimeout(resolve, 150));
      row = await context.env.DB.prepare(
        'SELECT content_type, image_data, updated_at FROM product_images WHERE slika_kod = ?'
      )
        .bind(slikaKod)
        .first<StoredImageRow>()
        .catch(() => {
          throw firstErr;
        });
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
