import { hasCatalogStore, listR2Orders } from '../_r2Catalog';
import {
  ALLOWED_ORDER_STATUSES,
  errorResponse,
  jsonResponse,
  type Env,
} from '../_shared/types';
import { requireAdminAuth } from './_auth';

/**
 * GET /api/admin/orders
 * Pure R2 (`orders/index.json`, with automatic `orders/items/` rebuild if missing).
 */
export const onRequestGet: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    if (!hasCatalogStore(context.env)) {
      return errorResponse('R2 складиштето (DATA) не е поврзано.', 503);
    }

    const url = new URL(context.request.url);
    const rawStatus = url.searchParams.get('status')?.trim() || '';
    const statusFilter = (ALLOWED_ORDER_STATUSES as readonly string[]).includes(rawStatus)
      ? rawStatus
      : '';

    const allOrders = await listR2Orders(context.env);
    const orders = (
      statusFilter
        ? allOrders.filter((o) => o.status === statusFilter)
        : allOrders
    )
      .slice(0, 200)
      .map((o) => {
        let items = Array.isArray(o.items) ? o.items : [];
        if (items.length === 0 && o.items_json) {
          try {
            const parsed = JSON.parse(o.items_json);
            if (Array.isArray(parsed)) items = parsed;
          } catch {
            items = [];
          }
        }
        return {
          ...o,
          items,
        };
      });

    return jsonResponse({ ok: true, orders }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    console.error('GET /api/admin/orders error:', err);
    return errorResponse('Грешка при вчитување на нарачките.', 500);
  }
};
