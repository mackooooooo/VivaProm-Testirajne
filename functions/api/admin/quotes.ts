import { readFallbackQuotes, type FallbackQuoteRecord } from '../_r2Catalog';
import { isD1QuotaError } from '../_shared/catalogFallback';
import {
  ALLOWED_QUOTE_STATUSES,
  errorResponse,
  jsonResponse,
  type Env,
} from '../_shared/types';
import { requireAdminAuth } from './_auth';

interface AdminQuoteListRow {
  id: number;
  reference: string;
  customer_name: string;
  phone: string;
  email: string;
  delivery_place: string;
  materials_list: string;
  has_photo: number;
  status: string;
  created_at: string;
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    const url = new URL(context.request.url);
    const rawStatus = url.searchParams.get('status')?.trim() || '';
    const statusFilter = (ALLOWED_QUOTE_STATUSES as readonly string[]).includes(rawStatus)
      ? rawStatus
      : '';

    const whereSql = statusFilter ? 'WHERE status = ?' : '';
    let d1Quotes: FallbackQuoteRecord[] = [];

    try {
      const stmt = context.env.DB.prepare(
        `SELECT
           id,
           reference,
           customer_name,
           phone,
           email,
           delivery_place,
           materials_list,
           CASE WHEN (photo_key IS NOT NULL AND TRIM(photo_key) != '') OR (photo_data IS NOT NULL AND TRIM(photo_data) != '') THEN 1 ELSE 0 END AS has_photo,
           status,
           created_at
         FROM quotes
         ${whereSql}
         ORDER BY id DESC
         LIMIT 200`
      );
      const rows = statusFilter
        ? await stmt.bind(statusFilter).all<AdminQuoteListRow>()
        : await stmt.all<AdminQuoteListRow>();

      d1Quotes = (rows.results ?? []).map((row) => ({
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
      }));
    } catch (dbErr) {
      if (!isD1QuotaError(dbErr)) throw dbErr;
    }

    const fallbackQuotes = await readFallbackQuotes(context.env);
    const merged = new Map<number, FallbackQuoteRecord>();
    for (const q of d1Quotes) merged.set(q.id, q);
    for (const fb of fallbackQuotes) {
      if (statusFilter && fb.status !== statusFilter) continue;
      if (!merged.has(fb.id)) merged.set(fb.id, fb);
    }

    const quotes = Array.from(merged.values())
      .sort((a, b) => b.id - a.id)
      .slice(0, 200);

    return jsonResponse({ ok: true, quotes }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    console.error('GET /api/admin/quotes error:', err);
    return errorResponse('Грешка при вчитување на барањата за понуда.', 500);
  }
};
