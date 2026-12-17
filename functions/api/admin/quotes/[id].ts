import {
  getClientIp,
  readBoundedJson,
  recordAdminAuditLog,
} from '../../_security';
import {
  ALLOWED_QUOTE_STATUSES,
  errorResponse,
  jsonResponse,
  type Env,
} from '../../_shared/types';
import { requireAdminAuth } from '../_auth';

interface AdminQuoteRow {
  id: number;
  reference: string;
  customer_name: string;
  phone: string;
  email: string;
  delivery_place: string;
  materials_list: string;
  photo_key: string;
  has_photo: number;
  status: string;
  created_at: string;
}

export const onRequestPatch: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    const id = Number.parseInt(String(context.params.id || ''), 10);
    if (!Number.isFinite(id) || id <= 0) {
      return errorResponse('Невалиден ID на барање.', 400);
    }

    const parsed = await readBoundedJson<{ status?: unknown }>(
      context.request,
      8 * 1024
    );
    if (!parsed.ok) {
      return errorResponse(parsed.error, parsed.status);
    }
    const status =
      typeof parsed.data.status === 'string' ? parsed.data.status.trim() : '';

    if (!(ALLOWED_QUOTE_STATUSES as readonly string[]).includes(status)) {
      return errorResponse(
        `Невалиден статус. Дозволени статуси: ${ALLOWED_QUOTE_STATUSES.join(', ')}.`,
        400
      );
    }

    const updated = await context.env.DB.prepare(
      'UPDATE quotes SET status = ? WHERE id = ?'
    )
      .bind(status, id)
      .run();

    if ((updated.meta?.changes ?? 0) === 0) {
      return errorResponse('Барањето за понуда не е пронајдено.', 404);
    }

    const row = await context.env.DB.prepare(
      `SELECT
         id,
         reference,
         customer_name,
         phone,
         email,
         delivery_place,
         materials_list,
         photo_key,
         CASE WHEN (photo_key IS NOT NULL AND TRIM(photo_key) != '') OR (photo_data IS NOT NULL AND TRIM(photo_data) != '') THEN 1 ELSE 0 END AS has_photo,
         status,
         created_at
       FROM quotes WHERE id = ?`
    )
      .bind(id)
      .first<AdminQuoteRow>();

    await recordAdminAuditLog(
      context.env.DB,
      'quote_status_update',
      `quote:${id}->${status}`,
      getClientIp(context.request)
    );

    return jsonResponse(
      {
        ok: true,
        quote: row
          ? {
              id: row.id,
              reference: row.reference,
              customer_name: row.customer_name,
              phone: row.phone,
              email: row.email,
              delivery_place: row.delivery_place,
              materials_list: row.materials_list,
              has_photo: Boolean(row.has_photo),
              photo_url: row.has_photo
                ? `/api/quotes/photo/${row.id}?ref=${encodeURIComponent(row.reference)}`
                : '',
              status: row.status,
              created_at: row.created_at,
            }
          : null,
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  } catch (err) {
    console.error('PATCH /api/admin/quotes/:id error:', err);
    return errorResponse('Грешка при ажурирање на барањето за понуда.', 500);
  }
};

export const onRequestDelete: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    const id = Number.parseInt(String(context.params.id || ''), 10);
    if (!Number.isFinite(id) || id <= 0) {
      return errorResponse('Невалиден ID на барање.', 400);
    }

    const existing = await context.env.DB.prepare(
      'SELECT photo_key FROM quotes WHERE id = ?'
    )
      .bind(id)
      .first<{ photo_key: string }>();

    if (!existing) {
      return errorResponse('Барањето за понуда не е пронајдено.', 404);
    }

    await context.env.DB.prepare('DELETE FROM quotes WHERE id = ?').bind(id).run();

    if (existing.photo_key && context.env.IMAGES) {
      try {
        await context.env.IMAGES.delete(existing.photo_key);
      } catch {
        // Ignore R2 cleanup error
      }
    }

    await recordAdminAuditLog(
      context.env.DB,
      'quote_delete',
      `quote:${id}`,
      getClientIp(context.request)
    );

    return jsonResponse({ ok: true, deletedId: id }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    console.error('DELETE /api/admin/quotes/:id error:', err);
    return errorResponse('Грешка при бришење на барањето за понуда.', 500);
  }
};
