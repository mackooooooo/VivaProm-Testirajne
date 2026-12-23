import { hasCatalogStore, listR2Inquiries } from '../_r2Catalog';
import {
  ALLOWED_QUOTE_STATUSES,
  errorResponse,
  jsonResponse,
  type Env,
} from '../_shared/types';
import { requireAdminAuth } from './_auth';

/**
 * GET /api/admin/quotes
 * Pure R2 (`inquiries/index.json`, with automatic `inquiries/items/` rebuild if missing).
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
    const statusFilter = (ALLOWED_QUOTE_STATUSES as readonly string[]).includes(rawStatus)
      ? rawStatus
      : '';

    const allQuotes = await listR2Inquiries(context.env);
    const quotes = (
      statusFilter
        ? allQuotes.filter((q) => q.status === statusFilter)
        : allQuotes
    ).slice(0, 200);

    return jsonResponse({ ok: true, quotes }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    console.error('GET /api/admin/quotes error:', err);
    return errorResponse('Грешка при вчитување на барањата за понуда.', 500);
  }
};
