import {
  getClientIp,
  readBoundedJson,
  recordAdminAuditLog,
} from '../../_security';
import {
  ALLOWED_ORDER_STATUSES,
  errorResponse,
  jsonResponse,
  type Env,
  type OrderRow,
} from '../../_shared/types';
import { requireAdminAuth } from '../_auth';

export const onRequestPatch: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    const id = Number.parseInt(String(context.params.id || ''), 10);
    if (!Number.isFinite(id) || id <= 0) {
      return errorResponse('Невалиден ID на нарачка.', 400);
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

    if (!(ALLOWED_ORDER_STATUSES as readonly string[]).includes(status)) {
      return errorResponse(
        `Невалиден статус. Дозволени статуси: ${ALLOWED_ORDER_STATUSES.join(', ')}.`,
        400
      );
    }

    const updated = await context.env.DB.prepare(
      'UPDATE orders SET status = ? WHERE id = ?'
    )
      .bind(status, id)
      .run();

    if ((updated.meta?.changes ?? 0) === 0) {
      return errorResponse('Нарачката не е пронајдена.', 404);
    }

    const order = await context.env.DB.prepare(
      `SELECT id, customer_name, customer_email, phone, address, note, items_json, total_mkd, status, created_at
       FROM orders WHERE id = ?`
    )
      .bind(id)
      .first<OrderRow>();

    await recordAdminAuditLog(
      context.env.DB,
      'order_status_update',
      `order:${id}->${status}`,
      getClientIp(context.request)
    );

    return jsonResponse({ ok: true, order }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    console.error('PATCH /api/admin/orders/:id error:', err);
    return errorResponse('Грешка при ажурирање на нарачката.', 500);
  }
};

export const onRequestDelete: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    const id = Number.parseInt(String(context.params.id || ''), 10);
    if (!Number.isFinite(id) || id <= 0) {
      return errorResponse('Невалиден ID на нарачка.', 400);
    }

    const res = await context.env.DB.prepare('DELETE FROM orders WHERE id = ?')
      .bind(id)
      .run();

    if ((res.meta?.changes ?? 0) === 0) {
      return errorResponse('Нарачката не е пронајдена.', 404);
    }

    await recordAdminAuditLog(
      context.env.DB,
      'order_delete',
      `order:${id}`,
      getClientIp(context.request)
    );

    return jsonResponse({ ok: true, deletedId: id }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    console.error('DELETE /api/admin/orders/:id error:', err);
    return errorResponse('Грешка при бришење на нарачката.', 500);
  }
};
