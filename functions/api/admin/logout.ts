import { getClientIp, recordAdminAuditLog } from '../_security';
import { errorResponse, jsonResponse, type Env } from '../_shared/types';
import {
  extractBearerToken,
  requireAdminAuth,
  revokeAdminToken,
} from './_auth';

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    const token = extractBearerToken(context.request);
    const ip = getClientIp(context.request);
    await revokeAdminToken(token, context.env);
    await recordAdminAuditLog(context.env.DATA, 'logout', ip, ip);

    return jsonResponse({ ok: true }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    console.error('POST /api/admin/logout error:', err);
    return errorResponse('Грешка при одјава.', 500);
  }
};
