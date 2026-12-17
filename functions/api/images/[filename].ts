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

    const cached = await getEdgeCachedResponse(context.request);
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
        headers.set('Cache-Control', 'public, max-age=3600, must-revalidate');
        headers.set('ETag', obj.httpEtag);
        const res = new Response(obj.body, { status: 200, headers });
        putEdgeCachedResponse(context, context.request, res);
        return res;
      }
    }

    // 2. Serve admin-uploaded image stored in D1 product_images table
    const slikaKod = rawName.slice(0, -5); // strip validated ".webp"
    const row = await context.env.DB.prepare(
      'SELECT content_type, image_data, updated_at FROM product_images WHERE slika_kod = ?'
    )
      .bind(slikaKod)
      .first<StoredImageRow>();

    if (!row || !row.image_data) {
      return new Response('Not found', {
        status: 404,
        headers: SECURITY_RESPONSE_HEADERS,
      });
    }

    const etag = `W/"${slikaKod}-${row.updated_at || '1'}"`;
    if (context.request.headers.get('If-None-Match') === etag) {
      return new Response(null, {
        status: 304,
        headers: {
          ...SECURITY_RESPONSE_HEADERS,
          ETag: etag,
          'Cache-Control': 'public, max-age=3600, must-revalidate',
        },
      });
    }

    const bytes = decodeBase64(row.image_data);
    if (!bytes || bytes.byteLength === 0) {
      return new Response('Not found', {
        status: 404,
        headers: SECURITY_RESPONSE_HEADERS,
      });
    }

    const verifiedMime = detectVerifiedImageType(bytes);
    if (!verifiedMime) {
      return new Response('Not found', {
        status: 404,
        headers: SECURITY_RESPONSE_HEADERS,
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
        'Cache-Control': 'public, max-age=3600, must-revalidate',
        ETag: etag,
      },
    });
    putEdgeCachedResponse(context, context.request, response);
    return response;
  } catch (err) {
    console.error('GET /api/images/[filename] error:', err);
    return new Response('Not found', {
      status: 404,
      headers: SECURITY_RESPONSE_HEADERS,
    });
  }
};
