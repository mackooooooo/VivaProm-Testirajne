import { getR2Inquiry } from '../../_r2Catalog';
import {
  checkEdgeRateLimit,
  getClientIp,
  isSafeRecordId,
  SECURITY_RESPONSE_HEADERS,
} from '../../_security';
import { errorResponse, jsonResponse, type Env } from '../../_shared/types';
import { requireAdminAuth, timingSafeEqualStrings } from '../../admin/_auth';

const SAFE_QUOTE_PHOTO_MIMES = new Set(['image/webp', 'image/png', 'image/jpeg']);
const PHOTO_FAIL_LIMIT = 15;
const PHOTO_FAIL_WINDOW_SECONDS = 15 * 60;

export const onRequestGet: PagesFunction<Env> = async (context) => {
  try {
    const id = decodeURIComponent(String(context.params.id || '')).trim();
    if (!isSafeRecordId(id)) {
      return errorResponse('Невалиден ID на барање.', 400);
    }

    const url = new URL(context.request.url);
    const refParam = url.searchParams.get('ref')?.trim() || '';
    const adminAuthError = await requireAdminAuth(context.request, context.env);
    const isAdmin = adminAuthError === null;

    if (!isAdmin && !/^PN-\d{8}-[A-Z0-9]{6,12}$/i.test(refParam)) {
      return errorResponse('Пристапот до фотографијата е забранет.', 401);
    }

    const inquiry = await getR2Inquiry(context.env, id);

    if (!isAdmin) {
      const refMatches = Boolean(
        inquiry &&
          (await timingSafeEqualStrings(
            refParam.toUpperCase(),
            inquiry.reference.toUpperCase()
          ))
      );
      if (!refMatches) {
        const ip = getClientIp(context.request);
        const rl = await checkEdgeRateLimit(
          'quote_photo_fail',
          `ip:${ip}`,
          PHOTO_FAIL_LIMIT,
          PHOTO_FAIL_WINDOW_SECONDS
        );
        if (!rl.allowed) {
          return jsonResponse(
            { ok: false, error: 'Премногу неуспешни обиди. Обидете се подоцна.' },
            429,
            {
              'Cache-Control': 'no-store',
              'Retry-After': String(rl.retryAfterSeconds),
            }
          );
        }
        return errorResponse('Пристапот до фотографијата е забранет.', 401);
      }
    }

    if (!inquiry || !inquiry.photo_key || !context.env.DATA) {
      return errorResponse('Фотографијата не е пронајдена.', 404);
    }

    const obj = await context.env.DATA.get(inquiry.photo_key);
    if (!obj) {
      return errorResponse('Фотографијата не е пронајдена.', 404);
    }

    const headers = new Headers(SECURITY_RESPONSE_HEADERS);
    obj.writeHttpMetadata(headers);
    const ct = (headers.get('Content-Type') || '').toLowerCase();
    if (!SAFE_QUOTE_PHOTO_MIMES.has(ct)) {
      headers.set('Content-Type', 'image/webp');
    }
    headers.set('Content-Security-Policy', "default-src 'none'; sandbox");
    headers.set('Content-Disposition', 'inline');
    headers.set('Cache-Control', 'private, max-age=3600');
    return new Response(obj.body, { status: 200, headers });
  } catch (err) {
    console.error('GET /api/quotes/photo/:id error:', err);
    return errorResponse('Грешка при вчитување на фотографијата.', 500);
  }
};
