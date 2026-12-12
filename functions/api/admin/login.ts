import {
  createAdminToken,
  resolveAdminPassword,
  timingSafeEqualStrings,
} from '../_shared/auth';
import { errorResponse, jsonResponse, type Env } from '../_shared/types';

export const onRequestPost: PagesFunction<Env> = async (context) => {
  try {
    const expected = resolveAdminPassword(context.env, context.request);
    if (!expected) {
      return errorResponse('ADMIN_PASSWORD не е конфигуриран на серверот.', 503);
    }

    const body = (await context.request.json().catch(() => null)) as {
      password?: unknown;
    } | null;
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!password) {
      return errorResponse('Внесете лозинка.', 400);
    }

    const matches = await timingSafeEqualStrings(password, expected);
    if (!matches) {
      return errorResponse('Погрешна лозинка.', 401);
    }

    const token = await createAdminToken(expected);
    return jsonResponse({ ok: true, token }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    console.error('POST /api/admin/login error:', err);
    return errorResponse('Грешка при најава.', 500);
  }
};
