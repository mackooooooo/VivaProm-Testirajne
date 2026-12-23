/**
 * Shared defensive security primitives for Viva Prom Cloudflare Pages Functions:
 * - Strict HTML escaping for outbound emails & Telegram HTML messages
 * - Client IP extraction
 * - Bounded JSON body reading (DoS / oversized payload protection)
 * - Free Edge Cache (`caches.default`) rate limiting with isolate fallback (0 D1, 0 KV!)
 * - Optional Cloudflare Turnstile verification
 * - R2-backed admin audit logging (0 D1, 0 KV!)
 * - Binary magic-byte image verification (WebP, PNG, JPEG)
 * - Strict filename, order ID, & slika_kod validation (anti path-traversal)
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

interface AuditEntry {
  action: string;
  target: string;
  ip: string;
  created_at: string;
}

/**
 * Records a security-relevant admin event in R2 `security/audit_log.json` (rolling last 200).
 * Uses 0 D1 writes and 0 KV writes; non-fatal on concurrent conflicts.
 */
export async function recordAdminAuditLog(
  dataBucket: R2Bucket | undefined,
  action: string,
  target: string,
  ip: string
): Promise<void> {
  if (!dataBucket) return;
  try {
    const key = 'security/audit_log.json';
    const existingObj = await dataBucket.get(key);
    let entries: AuditEntry[] = [];
    if (existingObj) {
      const parsed = (await existingObj.json().catch(() => null)) as AuditEntry[] | null;
      if (Array.isArray(parsed)) entries = parsed;
    }
    entries.unshift({
      action: action.slice(0, 64),
      target: target.slice(0, 160),
      ip: ip.slice(0, 64),
      created_at: new Date().toISOString(),
    });
    if (entries.length > 200) entries.length = 200;
    await dataBucket.put(key, JSON.stringify(entries), {
      httpMetadata: { contentType: 'application/json; charset=utf-8' },
    });
  } catch {
    // Non-fatal
  }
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

// In-isolate mirror so rate limiting is exact even in local dev where caches.default may be ephemeral
const memoryRateLimits = new Map<string, { count: number; windowStart: number }>();

/**
 * Free Edge Cache (`caches.default`) rate limiter — ZERO D1 writes and ZERO KV puts!
 * Key format: `https://ratelimit.internal/${namespace}/${encodeURIComponent(id)}`
 */
export async function checkEdgeRateLimit(
  namespace: string,
  key: string,
  maxRequests: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const safeNs = namespace.replace(/[^a-z0-9_-]/gi, '').slice(0, 32) || 'api';
  const safeKey = encodeURIComponent(key.slice(0, 140));
  const cacheUrl = `https://ratelimit.internal/${safeNs}/${safeKey}`;
  const nowSec = Math.floor(Date.now() / 1000);
  const ttlSec = Math.max(60, Math.floor(windowSeconds));

  let state: { count: number; windowStart: number } | null = null;

  const mem = memoryRateLimits.get(cacheUrl);
  if (mem && nowSec - mem.windowStart < ttlSec) {
    state = mem;
  }

  let cache: Cache | undefined;
  try {
    cache = (caches as unknown as { default?: Cache }).default;
    if (cache) {
      const hit = await cache.match(new Request(cacheUrl, { method: 'GET' }));
      if (hit) {
        const cached = (await hit.json().catch(() => null)) as {
          count?: number;
          windowStart?: number;
        } | null;
        if (
          cached &&
          typeof cached.count === 'number' &&
          typeof cached.windowStart === 'number' &&
          nowSec - cached.windowStart < ttlSec
        ) {
          if (!state || cached.count > state.count) {
            state = { count: cached.count, windowStart: cached.windowStart };
          }
        }
      }
    }
  } catch {
    // Non-fatal if Cache API unavailable locally
  }

  if (!state || nowSec - state.windowStart >= ttlSec) {
    const fresh = { count: 1, windowStart: nowSec };
    memoryRateLimits.set(cacheUrl, fresh);
    if (memoryRateLimits.size > 1000) {
      for (const [k, v] of memoryRateLimits.entries()) {
        if (nowSec - v.windowStart >= ttlSec) memoryRateLimits.delete(k);
      }
    }
    if (cache) {
      await cache
        .put(
          new Request(cacheUrl, { method: 'GET' }),
          new Response(JSON.stringify(fresh), {
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': `public, max-age=${ttlSec}`,
            },
          })
        )
        .catch(() => null);
    }
    return { allowed: true, count: 1, retryAfterSeconds: 0 };
  }

  if (state.count >= maxRequests) {
    const retryAfter = Math.max(1, ttlSec - (nowSec - state.windowStart));
    return { allowed: false, count: state.count, retryAfterSeconds: retryAfter };
  }

  const next = { count: state.count + 1, windowStart: state.windowStart };
  memoryRateLimits.set(cacheUrl, next);
  const remainingSec = Math.max(1, ttlSec - (nowSec - state.windowStart));
  if (cache) {
    await cache
      .put(
        new Request(cacheUrl, { method: 'GET' }),
        new Response(JSON.stringify(next), {
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': `public, max-age=${remainingSec}`,
          },
        })
      )
      .catch(() => null);
  }
  return { allowed: true, count: next.count, retryAfterSeconds: 0 };
}

/**
 * Verifies a Cloudflare Turnstile token when `TURNSTILE_SECRET_KEY` is configured.
 */
export async function verifyTurnstileToken(
  token: string,
  ip: string,
  secretKey?: string
): Promise<boolean> {
  const secret = secretKey?.trim();
  if (!secret) return true; // Turnstile not enabled
  const cleanToken = token.trim();
  if (!cleanToken) return false;

  try {
    const form = new URLSearchParams();
    form.set('secret', secret);
    form.set('response', cleanToken);
    if (ip && ip !== 'local') form.set('remoteip', ip);

    const res = await fetch(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      {
        method: 'POST',
        body: form,
      }
    );
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean };
    return Boolean(data?.success);
  } catch {
    return false;
  }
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
 * Validates R2 entity IDs (orders like `VP-20261223-A7K9M2` or legacy `13`, inquiries `INQ-...`).
 */
export function isSafeRecordId(value: string): boolean {
  return (
    typeof value === 'string' &&
    /^[A-Za-z0-9_-]{1,64}$/.test(value) &&
    !value.includes('..')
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
