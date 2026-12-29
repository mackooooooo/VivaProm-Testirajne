/**
 * Shared defensive security primitives for Viva Prom Cloudflare Pages Functions:
 * - Strict HTML escaping for outbound emails & Telegram HTML messages
 * - Client IP extraction
 * - Bounded JSON body reading (DoS / oversized payload protection)
 * - D1-backed sliding-window rate limiting
 * - Binary magic-byte image verification (WebP, PNG, JPEG)
 * - Strict filename & slika_kod validation (anti path-traversal)
 */

export const SECURITY_RESPONSE_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Permitted-Cross-Domain-Policies': 'none',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

/**
 * Strips NUL bytes and non-printable ASCII control characters (preserving tabs/newlines).
 */
export function stripControlChars(value: string): string {
  return String(value ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
}

/**
 * Escapes HTML special characters so user-supplied values can never inject
 * scripts or markup into HTML confirmation emails or Telegram HTML messages.
 */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeIpToken(raw: string): string {
  const cleaned = raw.trim().replace(/[^0-9a-fA-F:.]/g, '').slice(0, 64);
  return cleaned.length >= 3 ? cleaned : '';
}

/**
 * Extracts caller IP strictly from Cloudflare's edge-verified `CF-Connecting-IP` header.
 * Ignores client-spoofable `X-Forwarded-For` on production domains.
 */
export function getClientIp(request: Request): string {
  const cfIp = sanitizeIpToken(request.headers.get('CF-Connecting-IP') || '');
  if (cfIp) return cfIp;

  try {
    const host = new URL(request.url).hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') {
      const xff = sanitizeIpToken(
        (request.headers.get('X-Forwarded-For') || '').split(',')[0] || ''
      );
      if (xff) return xff;
    }
  } catch {
    // ignore URL parse errors
  }

  return 'local';
}

/**
 * Records a security-relevant admin event in `admin_audit_log` (non-fatal).
 */
export async function recordAdminAuditLog(
  db: D1Database,
  action: string,
  target: string,
  ip: string
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO admin_audit_log (action, target, ip) VALUES (?, ?, ?)`
    )
    .bind(action.slice(0, 64), target.slice(0, 160), ip.slice(0, 64))
    .run()
    .catch(() => null);
}

/**
 * Reads and parses a JSON request body while strictly enforcing `maxBytes`
 * against both the declared Content-Length header and the actual byte size.
 */
export async function readBoundedJson<T = Record<string, unknown>>(
  request: Request,
  maxBytes: number
): Promise<
  | { ok: true; data: T }
  | { ok: false; status: 400 | 413; error: string }
> {
  const contentLengthHeader = request.headers.get('Content-Length');
  if (contentLengthHeader) {
    const declared = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {
        ok: false,
        status: 413,
        error: 'Барањето ја надминува дозволената големина.',
      };
    }
  }

  const rawBuf = await request.arrayBuffer().catch(() => null);
  if (!rawBuf) {
    return { ok: false, status: 400, error: 'Невалидно барање.' };
  }
  if (rawBuf.byteLength > maxBytes) {
    return {
      ok: false,
      status: 413,
      error: 'Барањето ја надминува дозволената големина.',
    };
  }

  try {
    const text = new TextDecoder().decode(rawBuf);
    const parsed = JSON.parse(text) as T;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, status: 400, error: 'Невалидно барање (очекуван JSON).' };
    }
    return { ok: true, data: parsed };
  } catch {
    return { ok: false, status: 400, error: 'Невалидно барање (очекуван JSON).' };
  }
}

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  retryAfterSeconds: number;
}

/**
 * D1-backed rate limiter using the `rate_limits` table.
 * Allows at most `maxRequests` within a `windowMinutes`-minute window per key.
 */
export async function checkAndIncrementRateLimit(
  db: D1Database,
  key: string,
  maxRequests: number,
  windowMinutes: number
): Promise<RateLimitResult> {
  const safeKey = key.slice(0, 180);
  const nowSec = Math.floor(Date.now() / 1000);
  const windowSec = Math.max(60, Math.floor(windowMinutes * 60));

  const row = await db
    .prepare('SELECT count, window_start FROM rate_limits WHERE key = ?')
    .bind(safeKey)
    .first<{ count: number; window_start: number }>();

  if (!row || nowSec - Number(row.window_start) >= windowSec) {
    await db
      .prepare(
        `INSERT INTO rate_limits (key, count, window_start)
         VALUES (?, 1, ?)
         ON CONFLICT(key) DO UPDATE SET count = 1, window_start = excluded.window_start`
      )
      .bind(safeKey, nowSec)
      .run();
    return { allowed: true, count: 1, retryAfterSeconds: 0 };
  }

  const currentCount = Number(row.count) || 0;
  if (currentCount >= maxRequests) {
    const retryAfter = Math.max(1, windowSec - (nowSec - Number(row.window_start)));
    return { allowed: false, count: currentCount, retryAfterSeconds: retryAfter };
  }

  const nextCount = currentCount + 1;
  await db
    .prepare('UPDATE rate_limits SET count = ? WHERE key = ?')
    .bind(nextCount, safeKey)
    .run();

  return { allowed: true, count: nextCount, retryAfterSeconds: 0 };
}

export type VerifiedImageMime = 'image/webp' | 'image/png' | 'image/jpeg';

/**
 * Inspects actual binary magic bytes to verify the upload is a real WebP, PNG,
 * or JPEG image — rejecting spoofed HTML, SVG, JS, PHP, PDF, ZIP, or EXE files.
 */
export function detectVerifiedImageType(bytes: Uint8Array): VerifiedImageMime | null {
  if (!bytes || bytes.length < 12) {
    return null;
  }

  // WebP: bytes 0..3 = "RIFF" (52 49 46 46) AND bytes 8..11 = "WEBP" (57 45 42 50)
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  return null;
}

/**
 * Validates `slika_kod` strictly: 1-64 safe chars, no path traversal (`..`).
 */
export function isValidSlikaKod(value: string): boolean {
  return (
    typeof value === 'string' &&
    /^[A-Za-z0-9_.-]{1,64}$/.test(value) &&
    !value.includes('..') &&
    !value.startsWith('.') &&
    !value.endsWith('.')
  );
}

/**
 * Validates public R2 image filenames strictly: `<safe>.webp`, no path traversal.
 */
export function isSafePublicImageFilename(value: string): boolean {
  return (
    typeof value === 'string' &&
    /^[A-Za-z0-9_.-]{1,64}\.webp$/.test(value) &&
    !value.includes('..') &&
    !value.startsWith('.')
  );
}
