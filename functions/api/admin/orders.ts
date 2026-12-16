import {
  ALLOWED_ORDER_STATUSES,
  errorResponse,
  jsonResponse,
  type Env,
  type OrderItemPayload,
  type OrderRow,
} from '../_shared/types';
import { requireAdminAuth } from './_auth';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    const url = new URL(context.request.url);
    const rawStatus = url.searchParams.get('status')?.trim() || '';
    const statusFilter = (ALLOWED_ORDER_STATUSES as readonly string[]).includes(rawStatus)
      ? rawStatus
      : '';

    const whereSql = statusFilter ? 'WHERE status = ?' : '';
    const stmt = context.env.DB.prepare(
      `SELECT id, customer_name, customer_email, phone, address, note, items_json, total_mkd, status, created_at
       FROM orders
       ${whereSql}
       ORDER BY id DESC
       LIMIT 200`
    );

    const rows = statusFilter
      ? await stmt.bind(statusFilter).all<OrderRow>()
      : await stmt.all<OrderRow>();

    const orders = (rows.results ?? []).map((row) => {
      let items: OrderItemPayload[] = [];
      try {
        const parsed = JSON.parse(row.items_json);
        if (Array.isArray(parsed)) items = parsed;
      } catch {
        items = [];
      }
      return {
        ...row,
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
