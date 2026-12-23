import {
  deleteR2Inquiry,
  hasCatalogStore,
  updateR2InquiryStatus,
} from '../../_r2Catalog';
import {
  getClientIp,
  isSafeRecordId,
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

export const onRequestPatch: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    if (!hasCatalogStore(context.env)) {
      return errorResponse('R2 складиштето (DATA) не е поврзано.', 503);
    }

    const id = decodeURIComponent(String(context.params.id || '')).trim();
    if (!isSafeRecordId(id)) {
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

    const updatedQuote = await updateR2InquiryStatus(context.env, id, status);
    if (!updatedQuote) {
      return errorResponse('Барањето за понуда не е пронајдено.', 404);
    }

    await recordAdminAuditLog(
      context.env.DATA,
      'quote_status_update',
      `quote:${id}->${status}`,
      getClientIp(context.request)
    );

    return jsonResponse({ ok: true, quote: updatedQuote }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    console.error('PATCH /api/admin/quotes/:id error:', err);
    return errorResponse('Грешка при ажурирање на барањето за понуда.', 500);
  }
};

export const onRequestDelete: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    if (!hasCatalogStore(context.env)) {
      return errorResponse('R2 складиштето (DATA) не е поврзано.', 503);
    }

    const id = decodeURIComponent(String(context.params.id || '')).trim();
    if (!isSafeRecordId(id)) {
      return errorResponse('Невалиден ID на барање.', 400);
    }

    const deleted = await deleteR2Inquiry(context.env, id);
    if (!deleted) {
      return errorResponse('Барањето за понуда не е пронајдено.', 404);
    }

    await recordAdminAuditLog(
      context.env.DATA,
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
