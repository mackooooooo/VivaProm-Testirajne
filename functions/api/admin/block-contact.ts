import { addBlockedContactInR2, hasCatalogStore } from '../_r2Catalog';
import {
  getClientIp,
  readBoundedJson,
  recordAdminAuditLog,
  stripControlChars,
} from '../_security';
import { errorResponse, jsonResponse, type Env } from '../_shared/types';
import { requireAdminAuth } from './_auth';

/**
 * POST /api/admin/block-contact
 * Adds a phone number, email, or IP to `security/blocked_contacts.json` in R2 (`env.DATA`).
 */
export const onRequestPost: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    if (!hasCatalogStore(context.env)) {
      return errorResponse('R2 складиштето (DATA) не е поврзано.', 503);
    }

    const parsed = await readBoundedJson<Record<string, unknown>>(
      context.request,
      8 * 1024
    );
    if (!parsed.ok) {
      return errorResponse(parsed.error, parsed.status);
    }
    const body = parsed.data;
    const phone =
      typeof body.phone === 'string' ? stripControlChars(body.phone).trim() : '';
    const email =
      typeof body.email === 'string'
        ? stripControlChars(body.email).trim().toLowerCase()
        : '';
    const ip =
      typeof body.ip === 'string' ? stripControlChars(body.ip).trim() : '';
    const reason =
      typeof body.reason === 'string' ? stripControlChars(body.reason).trim() : '';

    if (!phone && !email && !ip) {
      return errorResponse(
        'Внесете барем телефон, е-пошта или IP адреса за блокирање.',
        400
      );
    }

    const entry = await addBlockedContactInR2(context.env, {
      phone,
      email,
      ip,
      reason,
    });

    await recordAdminAuditLog(
      context.env.DATA,
      'block_contact',
      `${entry.id}:${phone || email || ip}`,
      getClientIp(context.request)
    );

    return jsonResponse({ ok: true, blocked: entry }, 201, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    console.error('POST /api/admin/block-contact error:', err);
    return errorResponse('Грешка при блокирање на контактот.', 500);
  }
};
