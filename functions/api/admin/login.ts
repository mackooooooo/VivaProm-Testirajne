import { errorResponse, jsonResponse, type Env } from '../_shared/types';
import {
  createAdminToken,
  getExpectedAdminPassword,
  timingSafeEqualStrings,
} from './_auth';

export const onRequestPost: PagesFunction<Env> = async (context) => {
  try {
    const expected = getExpectedAdminPassword(context.env);
    const body = (await context.request.json().catch(() => null)) as {
      password?: unknown;
    } | null;
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!password) {
      return errorResponse('Внесете лозинка.', 400);
    }

    const matches = await timingSafeEqualStrings(password, expected);
    if (!matches) {
      return errorResponse('Погрешна лозинка. Обидете се повторно.', 401);
    }

    const token = await createAdminToken(context.env);
    return jsonResponse({ ok: true, token }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    console.error('POST /api/admin/login error:', err);
    return errorResponse('Грешка при најава.', 500);
  }
};
