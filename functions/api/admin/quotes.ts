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

    const quotes = (rows.results ?? []).map((row) => ({
      ...row,
      has_photo: Boolean(row.has_photo),
      photo_url: row.has_photo
        ? `/api/quotes/photo/${row.id}?ref=${encodeURIComponent(row.reference)}`
        : '',
    }));

    return jsonResponse({ ok: true, quotes }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    console.error('GET /api/admin/quotes error:', err);
    return errorResponse('Грешка при вчитување на барањата за понуда.', 500);
  }
};
