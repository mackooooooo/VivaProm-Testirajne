import { SECURITY_RESPONSE_HEADERS } from '../../_security';
import { errorResponse, type Env } from '../../_shared/types';
import { requireAdminAuth, timingSafeEqualStrings } from '../../admin/_auth';

const SAFE_QUOTE_PHOTO_MIMES = new Set(['image/webp', 'image/png', 'image/jpeg']);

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

    const row = await context.env.DB.prepare(
      `SELECT reference, photo_key, photo_data FROM quotes WHERE id = ?`
    )
      .bind(id)
      .first<QuotePhotoRow>();

    if (!row) {
      return errorResponse('Фотографијата не е пронајдена.', 404);
    }

    const url = new URL(context.request.url);
    const refParam = url.searchParams.get('ref')?.trim() || '';
    const refMatches =
      refParam.length > 0 && (await timingSafeEqualStrings(refParam, row.reference));

    if (!refMatches) {
      const authError = await requireAdminAuth(context.request, context.env);
      if (authError) return authError;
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
