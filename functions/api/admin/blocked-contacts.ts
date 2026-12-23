import {
  hasCatalogStore,
  listBlockedContacts,
  removeBlockedContactInR2,
} from '../_r2Catalog';
import {
  getClientIp,
  isSafeRecordId,
  readBoundedJson,
  recordAdminAuditLog,
} from '../_security';
import { errorResponse, jsonResponse, type Env } from '../_shared/types';
import { requireAdminAuth } from './_auth';

/**
 * GET /api/admin/blocked-contacts
 * DELETE /api/admin/blocked-contacts?id=... (or JSON body `{ id }`)
 * Manages `security/blocked_contacts.json` strictly in R2 (`env.DATA`).
 */
export const onRequestGet: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    if (!hasCatalogStore(context.env)) {
      return errorResponse('R2 складиштето (DATA) не е поврзано.', 503);
    }

    const blocked = await listBlockedContacts(context.env);
    return jsonResponse({ ok: true, blocked }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    console.error('GET /api/admin/blocked-contacts error:', err);
    return errorResponse('Грешка при вчитување на блок-листата.', 500);
  }
};

export const onRequestDelete: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    if (!hasCatalogStore(context.env)) {
      return errorResponse('R2 складиштето (DATA) не е поврзано.', 503);
    }

    const url = new URL(context.request.url);
    let id = url.searchParams.get('id')?.trim() || '';
    if (!id) {
      const parsed = await readBoundedJson<{ id?: unknown }>(
        context.request,
        4 * 1024
      );
      if (parsed.ok && typeof parsed.data.id === 'string') {
        id = parsed.data.id.trim();
      }
    }

    if (!isSafeRecordId(id)) {
      return errorResponse('Невалиден ID за отстранување од блок-листата.', 400);
    }

    const removed = await removeBlockedContactInR2(context.env, id);
    if (!removed) {
      return errorResponse('Записот не е пронајден во блок-листата.', 404);
    }

    await recordAdminAuditLog(
      context.env.DATA,
      'unblock_contact',
      id,
      getClientIp(context.request)
    );

    return jsonResponse({ ok: true, deletedId: id }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    console.error('DELETE /api/admin/blocked-contacts error:', err);
    return errorResponse('Грешка при бришење од блок-листата.', 500);
  }
};
