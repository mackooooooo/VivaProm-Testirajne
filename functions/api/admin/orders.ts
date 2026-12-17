import { readFallbackOrders } from '../_r2Catalog';
import { isD1QuotaError } from '../_shared/catalogFallback';
import {
  ALLOWED_ORDER_STATUSES,
  errorResponse,
  jsonResponse,
  type Env,
  type OrderItemPayload,
  type OrderRow,
} from '../_shared/types';
import { requireAdminAuth } from './_auth';

function parseOrderItems(itemsJson: string): OrderItemPayload[] {
  try {
    const parsed = JSON.parse(itemsJson);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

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
    let d1Rows: OrderRow[] = [];
    let d1Failed = false;

    try {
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
      d1Rows = rows.results ?? [];
    } catch (dbErr) {
      if (!isD1QuotaError(dbErr)) throw dbErr;
      d1Failed = true;
    }

    const fallbackRows = await readFallbackOrders(context.env);
    const mergedMap = new Map<number, OrderRow>();

    for (const row of d1Rows) {
      mergedMap.set(row.id, row);
    }
    if (d1Failed || fallbackRows.length > 0) {
      for (const fb of fallbackRows) {
        if (statusFilter && fb.status !== statusFilter) continue;
        if (!mergedMap.has(fb.id)) {
          mergedMap.set(fb.id, fb);
        }
      }
    }

    const orders = Array.from(mergedMap.values())
      .sort((a, b) => b.id - a.id)
      .slice(0, 200)
      .map((row) => ({
        ...row,
        items: parseOrderItems(row.items_json),
      }));

    return jsonResponse({ ok: true, orders }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    console.error('GET /api/admin/orders error:', err);
    return errorResponse('Грешка при вчитување на нарачките.', 500);
  }
};
