import {
  checkAndIncrementRateLimit,
  getClientIp,
  SECURITY_RESPONSE_HEADERS,
} from '../../_security';
import { isD1QuotaError } from '../../_shared/catalogFallback';
import { errorResponse, jsonResponse, type Env } from '../../_shared/types';
import { requireAdminAuth, timingSafeEqualStrings } from '../../admin/_auth';

const SAFE_QUOTE_PHOTO_MIMES = new Set(['image/webp', 'image/png', 'image/jpeg']);
const PHOTO_FAIL_LIMIT = 15;
const PHOTO_FAIL_WINDOW_MINUTES = 15;

interface QuotePhotoRow {
  reference: string;
  photo_key: string;
  photo_data: string;
}

function decodeDataUrl(dataUrl: string): { mime: string; bytes: Uint8Array<ArrayBuffer> } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  const mime = match[1];
  const binary = atob(match[2]);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { mime, bytes };
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  try {
    const id = Number.parseInt(String(context.params.id || ''), 10);
    if (!Number.isFinite(id) || id <= 0) {
      return errorResponse('Невалиден ID на барање.', 400);
    }

    const url = new URL(context.request.url);
    const refParam = url.searchParams.get('ref')?.trim() || '';
    const adminAuthError = await requireAdminAuth(context.request, context.env);
    const isAdmin = adminAuthError === null;

    // Without admin auth, require a plausibly formatted reference BEFORE touching quote existence
    // to prevent unauthenticated quote ID enumeration / IDOR probing.
    if (!isAdmin && !/^PN-\d{8}-[A-Z0-9]{6,12}$/i.test(refParam)) {
      return errorResponse('Пристапот до фотографијата е забранет.', 401);
    }

    const row = await context.env.DB.prepare(
      `SELECT reference, photo_key, photo_data FROM quotes WHERE id = ?`
    )
      .bind(id)
      .first<QuotePhotoRow>();

    if (!isAdmin) {
      const refMatches = Boolean(
        row && (await timingSafeEqualStrings(refParam.toUpperCase(), row.reference.toUpperCase()))
      );
      if (!refMatches) {
        const ip = getClientIp(context.request);
        try {
          const rl = await checkAndIncrementRateLimit(
            context.env.DB,
            `quote_photo_fail:ip:${ip}`,
            PHOTO_FAIL_LIMIT,
            PHOTO_FAIL_WINDOW_MINUTES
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
        } catch (rlErr) {
          if (!isD1QuotaError(rlErr)) throw rlErr;
        }
        // Uniform 401 whether ID exists or ref is wrong (prevents ID enumeration)
        return errorResponse('Пристапот до фотографијата е забранет.', 401);
      }
    }

    if (!row) {
      return errorResponse('Фотографијата не е пронајдена.', 404);
    }

    if (row.photo_key && context.env.IMAGES) {
      const obj = await context.env.IMAGES.get(row.photo_key);
      if (obj) {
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
      }
    }

    if (row.photo_data) {
      const decoded = decodeDataUrl(row.photo_data);
      if (decoded && SAFE_QUOTE_PHOTO_MIMES.has(decoded.mime.toLowerCase())) {
        return new Response(decoded.bytes, {
          status: 200,
          headers: {
            ...SECURITY_RESPONSE_HEADERS,
            'Content-Type': decoded.mime,
            'Content-Security-Policy': "default-src 'none'; sandbox",
            'Content-Disposition': 'inline',
            'Cache-Control': 'private, max-age=3600',
          },
        });
      }
    }

    return errorResponse('Фотографијата не е пронајдена.', 404);
  } catch (err) {
    console.error('GET /api/quotes/photo/:id error:', err);
    return errorResponse('Грешка при вчитување на фотографијата.', 500);
  }
};
