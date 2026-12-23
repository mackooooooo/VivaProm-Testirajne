import {
  deleteR2Order,
  getR2Order,
  hasCatalogStore,
  updateR2OrderStatus,
} from '../../_r2Catalog';
import {
  getClientIp,
  isSafeRecordId,
  readBoundedJson,
  recordAdminAuditLog,
} from '../../_security';
import {
  ALLOWED_ORDER_STATUSES,
  errorResponse,
  jsonResponse,
  type Env,
} from '../../_shared/types';
import { requireAdminAuth } from '../_auth';

/**
 * GET /api/admin/orders/:id
 * Reads individual order record from R2 `orders/items/{id}.json`.
 */
export const onRequestGet: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    if (!hasCatalogStore(context.env)) {
      return errorResponse('R2 складиштето (DATA) не е поврзано.', 503);
    }

    const orderId = decodeURIComponent(String(context.params.id || '')).trim();
    if (!isSafeRecordId(orderId)) {
      return errorResponse('Невалиден ID на нарачка.', 400);
    }

    const order = await getR2Order(context.env, orderId);
    if (!order) {
      return errorResponse('Нарачката не е пронајдена.', 404);
    }

    return jsonResponse({ ok: true, order }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    console.error('GET /api/admin/orders/:id error:', err);
    return errorResponse('Грешка при вчитување на нарачката.', 500);
  }
};

/**
 * PATCH /api/admin/orders/:id
 * Updates order status in R2 `orders/items/{id}.json` + `orders/index.json`.
 */
export const onRequestPatch: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    if (!hasCatalogStore(context.env)) {
      return errorResponse('R2 складиштето (DATA) не е поврзано.', 503);
    }

    const orderId = decodeURIComponent(String(context.params.id || '')).trim();
    if (!isSafeRecordId(orderId)) {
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

    const updatedOrder = await updateR2OrderStatus(context.env, orderId, status);
    if (!updatedOrder) {
      return errorResponse('Нарачката не е пронајдена.', 404);
    }

    await recordAdminAuditLog(
      context.env.DATA,
      'order_status_update',
      `order:${orderId}->${status}`,
      getClientIp(context.request)
    );

    return jsonResponse({ ok: true, order: updatedOrder }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    console.error('PATCH /api/admin/orders/:id error:', err);
    return errorResponse('Грешка при ажурирање на нарачката.', 500);
  }
};

/**
 * DELETE /api/admin/orders/:id
 * Deletes `orders/items/{id}.json` and removes it from `orders/index.json`.
 */
export const onRequestDelete: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    if (!hasCatalogStore(context.env)) {
      return errorResponse('R2 складиштето (DATA) не е поврзано.', 503);
    }

    const orderId = decodeURIComponent(String(context.params.id || '')).trim();
    if (!isSafeRecordId(orderId)) {
      return errorResponse('Невалиден ID на нарачка.', 400);
    }

    const deleted = await deleteR2Order(context.env, orderId);
    if (!deleted) {
      return errorResponse('Нарачката не е пронајдена.', 404);
    }

    await recordAdminAuditLog(
      context.env.DATA,
      'order_delete',
      `order:${orderId}`,
      getClientIp(context.request)
    );

    return jsonResponse({ ok: true, deletedId: orderId }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    console.error('DELETE /api/admin/orders/:id error:', err);
    return errorResponse('Грешка при бришење на нарачката.', 500);
  }
};
