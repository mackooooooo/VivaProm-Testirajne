import {
  isSafePublicImageFilename,
  SECURITY_RESPONSE_HEADERS,
} from '../_security';
import { errorResponse, type Env } from '../_shared/types';

const ALLOWED_SERVE_MIMES = new Set(['image/webp', 'image/png', 'image/jpeg']);

export const onRequestGet: PagesFunction<Env> = async (context) => {
  try {
    const rawName = String(context.params.filename || '').trim();
    if (!isSafePublicImageFilename(rawName)) {
      return errorResponse('Невалидно име на слика.', 400);
    }

    if (!context.env.IMAGES) {
      return new Response('Not found', {
        status: 404,
        headers: SECURITY_RESPONSE_HEADERS,
      });
    }

    const obj = await context.env.IMAGES.get(rawName);
    if (!obj) {
      return new Response('Not found', {
        status: 404,
        headers: SECURITY_RESPONSE_HEADERS,
      });
    }

    const headers = new Headers(SECURITY_RESPONSE_HEADERS);
    obj.writeHttpMetadata(headers);
    const ct = (headers.get('Content-Type') || '').toLowerCase();
    if (!ALLOWED_SERVE_MIMES.has(ct)) {
      headers.set('Content-Type', 'image/webp');
    }
    headers.set('Cache-Control', 'public, max-age=3600, must-revalidate');
    headers.set('ETag', obj.httpEtag);

    return new Response(obj.body, { status: 200, headers });
  } catch (err) {
    console.error('GET /api/images/[filename] error:', err);
    return new Response('Not found', {
      status: 404,
      headers: SECURITY_RESPONSE_HEADERS,
    });
  }
};
