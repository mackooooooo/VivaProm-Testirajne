import { getClientIp, readBoundedJson } from '../_security';
import { errorResponse, jsonResponse, type Env } from '../_shared/types';
import {
  createAdminToken,
  getExpectedAdminPassword,
  timingSafeEqualStrings,
} from './_auth';

const MAX_LOGIN_BODY_BYTES = 4 * 1024; // 4 KB
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

interface LoginAttemptRow {
  failed_count: number;
  locked_until: string;
  is_locked: number;
}

export const onRequestPost: PagesFunction<Env> = async (context) => {
  try {
    const ip = getClientIp(context.request);

    // 1. Check active brute-force lockout BEFORE parsing password
    const existing = await context.env.DB.prepare(
      `SELECT
         failed_count,
         locked_until,
         CASE WHEN locked_until != '' AND locked_until > datetime('now') THEN 1 ELSE 0 END AS is_locked
       FROM admin_login_attempts
       WHERE ip = ?`
    )
      .bind(ip)
      .first<LoginAttemptRow>();

    if (existing && Number(existing.is_locked) === 1) {
      return jsonResponse(
        {
          ok: false,
          error: 'Премногу неуспешни обиди. Обидете се повторно за 15 минути.',
        },
        429,
        {
          'Cache-Control': 'no-store',
          'Retry-After': String(LOCKOUT_MINUTES * 60),
        }
      );
    }

    const parsed = await readBoundedJson<{ password?: unknown }>(
      context.request,
      MAX_LOGIN_BODY_BYTES
    );
    if (!parsed.ok) {
      return errorResponse(parsed.error, parsed.status);
    }

    const password =
      typeof parsed.data.password === 'string' ? parsed.data.password : '';
    if (!password) {
      return errorResponse('Внесете лозинка.', 400);
    }

    const expected = getExpectedAdminPassword(context.env);
    const matches = await timingSafeEqualStrings(password, expected);

    if (!matches) {
      // If a previous lockout already expired, restart failure counter from 1
      const hadExpiredLock = Boolean(
        existing && existing.locked_until && Number(existing.is_locked) === 0
      );
      const nextCount = hadExpiredLock
        ? 1
        : (Number(existing?.failed_count) || 0) + 1;
      const shouldLock = nextCount >= MAX_FAILED_ATTEMPTS;

      if (shouldLock) {
        await context.env.DB.prepare(
          `INSERT INTO admin_login_attempts (ip, failed_count, locked_until)
           VALUES (?, ?, datetime('now', '+15 minutes'))
           ON CONFLICT(ip) DO UPDATE SET
             failed_count = excluded.failed_count,
             locked_until = datetime('now', '+15 minutes')`
        )
          .bind(ip, nextCount)
          .run();
      } else {
        await context.env.DB.prepare(
          `INSERT INTO admin_login_attempts (ip, failed_count, locked_until)
           VALUES (?, ?, '')
           ON CONFLICT(ip) DO UPDATE SET
             failed_count = excluded.failed_count,
             locked_until = ''`
        )
          .bind(ip, nextCount)
          .run();
      }

      return errorResponse('Погрешна лозинка. Обидете се повторно.', 401);
    }

    // Successful login: reset failed attempt counter & lockout
    await context.env.DB.prepare(
      `INSERT INTO admin_login_attempts (ip, failed_count, locked_until)
       VALUES (?, 0, '')
       ON CONFLICT(ip) DO UPDATE SET failed_count = 0, locked_until = ''`
    )
      .bind(ip)
      .run();

    const token = await createAdminToken(context.env);
    return jsonResponse({ ok: true, token }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    console.error('POST /api/admin/login error:', err);
    return errorResponse('Грешка при најава.', 500);
  }
};
