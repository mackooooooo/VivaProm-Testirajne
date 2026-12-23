import {
  getClientIp,
  readBoundedJson,
  recordAdminAuditLog,
} from '../_security';
import { isD1QuotaError } from '../_shared/catalogFallback';
import { errorResponse, jsonResponse, type Env } from '../_shared/types';
import {
  createAdminToken,
  getExpectedAdminPassword,
  timingSafeEqualStrings,
} from './_auth';

const MAX_LOGIN_BODY_BYTES = 4 * 1024; // 4 KB
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
const LOCKOUT_MS = LOCKOUT_MINUTES * 60 * 1000;
const GLOBAL_MAX_FAILED_ATTEMPTS = 25;

interface LoginAttemptRow {
  failed_count: number;
  locked_until: string;
  is_locked: number;
}

// Fail-safe in-isolate brute-force tracker (active even if D1 read quota is exceeded)
const memoryLoginAttempts = new Map<
  string,
  { failedCount: number; lockedUntilMs: number }
>();

function checkMemoryLock(ip: string, nowMs: number): boolean {
  const entry = memoryLoginAttempts.get(ip);
  if (entry && entry.lockedUntilMs > nowMs) return true;
  const globalEntry = memoryLoginAttempts.get('__global__');
  if (globalEntry && globalEntry.lockedUntilMs > nowMs) return true;
  return false;
}

function recordMemoryFailure(ip: string, nowMs: number): boolean {
  const cur = memoryLoginAttempts.get(ip);
  const expired = Boolean(cur && cur.lockedUntilMs > 0 && cur.lockedUntilMs <= nowMs);
  const nextCount = expired ? 1 : (cur?.failedCount ?? 0) + 1;
  const locked = nextCount >= MAX_FAILED_ATTEMPTS;
  memoryLoginAttempts.set(ip, {
    failedCount: nextCount,
    lockedUntilMs: locked ? nowMs + LOCKOUT_MS : 0,
  });

  // Track distributed login abuse across all IPs in isolate memory
  const gCur = memoryLoginAttempts.get('__global__');
  const gExpired = Boolean(gCur && gCur.lockedUntilMs > 0 && gCur.lockedUntilMs <= nowMs);
  const gNext = gExpired ? 1 : (gCur?.failedCount ?? 0) + 1;
  const gLocked = gNext >= GLOBAL_MAX_FAILED_ATTEMPTS;
  memoryLoginAttempts.set('__global__', {
    failedCount: gNext,
    lockedUntilMs: gLocked ? nowMs + LOCKOUT_MS : 0,
  });

  return locked || gLocked;
}

function resetMemoryFailure(ip: string): void {
  memoryLoginAttempts.delete(ip);
}

export const onRequestPost: PagesFunction<Env> = async (context) => {
  try {
    const ip = getClientIp(context.request);
    const nowMs = Date.now();

    // 1a. Check fail-safe in-isolate lockout immediately
    if (checkMemoryLock(ip, nowMs)) {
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

    // 1b. Check D1 persistent brute-force lockout (gracefully degraded if D1 quota is exceeded)
    let existing: LoginAttemptRow | null = null;
    let d1Available = true;
    try {
      existing = await context.env.DB.prepare(
        `SELECT
           failed_count,
           locked_until,
           CASE WHEN locked_until != '' AND locked_until > datetime('now') THEN 1 ELSE 0 END AS is_locked
         FROM admin_login_attempts
         WHERE ip = ?`
      )
        .bind(ip)
        .first<LoginAttemptRow>();
    } catch (dbErr) {
      if (!isD1QuotaError(dbErr)) throw dbErr;
      d1Available = false;
      console.warn('Admin login D1 lockout read degraded (using in-memory guard):', dbErr);
    }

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

    // Trim accidental leading/trailing whitespace (common with mobile phone keyboards)
    const password =
      typeof parsed.data.password === 'string' ? parsed.data.password.trim() : '';
    if (!password) {
      return errorResponse('Внесете лозинка.', 400);
    }

    const expected = getExpectedAdminPassword(context.env);
    const matches = await timingSafeEqualStrings(password, expected);

    if (!matches) {
      const memLocked = recordMemoryFailure(ip, nowMs);

      let dbLocked = false;
      if (d1Available) {
        try {
          const hadExpiredLock = Boolean(
            existing && existing.locked_until && Number(existing.is_locked) === 0
          );
          const nextCount = hadExpiredLock
            ? 1
            : (Number(existing?.failed_count) || 0) + 1;
          dbLocked = nextCount >= MAX_FAILED_ATTEMPTS;

          if (dbLocked) {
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
        } catch (writeErr) {
          console.warn('Admin login D1 failure record error:', writeErr);
        }
      }

      await recordAdminAuditLog(
        context.env.DATA,
        dbLocked || memLocked ? 'login_locked' : 'login_failed',
        ip,
        ip
      );

      return errorResponse('Погрешна лозинка. Обидете се повторно.', 401);
    }

    // Successful login: reset failed attempt counters & issue signed HMAC token
    resetMemoryFailure(ip);
    if (d1Available) {
      await context.env.DB.prepare(
        `INSERT INTO admin_login_attempts (ip, failed_count, locked_until)
         VALUES (?, 0, '')
         ON CONFLICT(ip) DO UPDATE SET failed_count = 0, locked_until = ''`
      )
        .bind(ip)
        .run()
        .catch(() => null);
    }

    await recordAdminAuditLog(context.env.DATA, 'login_success', ip, ip);

    const token = await createAdminToken(context.env);
    return jsonResponse({ ok: true, token }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    console.error('POST /api/admin/login error:', err);
    return errorResponse('Грешка при најава.', 500);
  }
};
