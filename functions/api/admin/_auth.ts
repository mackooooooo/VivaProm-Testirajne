import { errorResponse, type Env } from '../_shared/types';

const DEFAULT_ADMIN_PASSWORD = 'viva1996';
const TOKEN_TTL_SECONDS = 60 * 60 * 12; // 12 hours max session lifetime
const SIGNING_PREFIX = 'vivaprom-admin-hmac-v3:';

// In-isolate revocation cache so logout works immediately even if D1 read quota is reached
const inMemoryRevokedJtis = new Map<string, number>();

export interface AdminTokenPayload {
  sub: 'admin';
  jti: string;
  iat: number;
  exp: number;
}

export function getExpectedAdminPassword(env: Env): string {
  const configured = env.ADMIN_PASSWORD?.trim();
  return configured && configured.length > 0 ? configured : DEFAULT_ADMIN_PASSWORD;
}

/**
 * Derives signing key material from BOTH ADMIN_SECRET (if configured) and ADMIN_PASSWORD,
 * ensuring rotating ADMIN_PASSWORD immediately invalidates all previously issued tokens.
 */
export function getAdminSigningSecret(env: Env): string {
  const explicitSecret = env.ADMIN_SECRET?.trim() || '';
  const expectedPassword = getExpectedAdminPassword(env);
  return explicitSecret ? `${explicitSecret}:${expectedPassword}` : expectedPassword;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str: string): Uint8Array<ArrayBuffer> {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function generateJti(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    'raw',
    enc.encode(SIGNING_PREFIX + secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

/**
 * Constant-time string comparison backed by Web Crypto HMAC-SHA256 `verify`.
 * Uses a fresh random per-call HMAC key so neither length nor prefix leaks timing.
 */
export async function timingSafeEqualStrings(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const ephemeralKeyBytes = new Uint8Array(32);
  crypto.getRandomValues(ephemeralKeyBytes);
  const key = await crypto.subtle.importKey(
    'raw',
    ephemeralKeyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
  const sigA = await crypto.subtle.sign('HMAC', key, enc.encode(a));
  return crypto.subtle.verify('HMAC', key, sigA, enc.encode(b));
}

export async function createAdminToken(env: Env): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload: AdminTokenPayload = {
    sub: 'admin',
    jti: generateJti(),
    iat: now,
    exp: now + TOKEN_TTL_SECONDS,
  };
  const enc = new TextEncoder();
  const payloadB64 = bytesToBase64Url(enc.encode(JSON.stringify(payload)));
  const key = await importHmacKey(getAdminSigningSecret(env));
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(payloadB64));
  const sigB64 = bytesToBase64Url(new Uint8Array(sigBuf));
  return `${payloadB64}.${sigB64}`;
}

async function verifySignedTokenPayload(
  token: string,
  env: Env
): Promise<AdminTokenPayload | null> {
  if (!token || token.length > 1024) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const enc = new TextEncoder();
    const key = await importHmacKey(getAdminSigningSecret(env));
    const sigBytes = base64UrlToBytes(sigB64);
    const validSig = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      enc.encode(payloadB64)
    );
    if (!validSig) return null;

    const payloadJson = new TextDecoder().decode(base64UrlToBytes(payloadB64));
    const payload = JSON.parse(payloadJson) as {
      sub?: unknown;
      jti?: unknown;
      iat?: unknown;
      exp?: unknown;
    };
    const now = Math.floor(Date.now() / 1000);
    if (payload.sub !== 'admin') return null;
    if (typeof payload.iat !== 'number' || typeof payload.exp !== 'number') {
      return null;
    }
    if (!Number.isFinite(payload.iat) || !Number.isFinite(payload.exp)) {
      return null;
    }
    if (payload.exp <= now || payload.iat > now + 60) {
      return null;
    }
    if (payload.exp - payload.iat > TOKEN_TTL_SECONDS) {
      return null;
    }
    const jti = typeof payload.jti === 'string' ? payload.jti.trim() : '';
    return {
      sub: 'admin',
      jti,
      iat: payload.iat,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

export async function verifyAdminToken(token: string, env: Env): Promise<boolean> {
  const payload = await verifySignedTokenPayload(token, env);
  if (!payload) return false;

  if (payload.jti) {
    const now = Math.floor(Date.now() / 1000);
    const memExp = inMemoryRevokedJtis.get(payload.jti);
    if (memExp && memExp > now) {
      return false;
    }

    // Check D1 server-side revocation table (1 indexed PRIMARY KEY read; fail-open only on D1 outage)
    try {
      const revoked = await env.DB.prepare(
        'SELECT jti FROM revoked_admin_tokens WHERE jti = ? AND expires_at > ? LIMIT 1'
      )
        .bind(payload.jti, now)
        .first<{ jti: string }>();
      if (revoked?.jti) {
        inMemoryRevokedJtis.set(payload.jti, payload.exp);
        return false;
      }
    } catch {
      // Non-fatal if table absent or D1 quota reached — in-memory check still enforced
    }
  }

  return true;
}

export async function revokeAdminToken(
  token: string,
  env: Env
): Promise<boolean> {
  const payload = await verifySignedTokenPayload(token, env);
  if (!payload || !payload.jti) return false;

  const now = Math.floor(Date.now() / 1000);
  inMemoryRevokedJtis.set(payload.jti, payload.exp);

  // Prune stale in-memory entries
  if (inMemoryRevokedJtis.size > 200) {
    for (const [k, exp] of inMemoryRevokedJtis.entries()) {
      if (exp <= now) inMemoryRevokedJtis.delete(k);
    }
  }

  await env.DB.prepare(
    `INSERT INTO revoked_admin_tokens (jti, expires_at)
     VALUES (?, ?)
     ON CONFLICT(jti) DO UPDATE SET expires_at = excluded.expires_at`
  )
    .bind(payload.jti, payload.exp)
    .run()
    .catch(() => null);

  // Opportunistic cleanup of expired tokens
  await env.DB.prepare('DELETE FROM revoked_admin_tokens WHERE expires_at <= ?')
    .bind(now)
    .run()
    .catch(() => null);

  return true;
}

export function extractBearerToken(request: Request): string {
  const authHeader = request.headers.get('Authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

export async function requireAdminAuth(
  request: Request,
  env: Env
): Promise<Response | null> {
  const token = extractBearerToken(request);
  if (!token) {
    return errorResponse('Потребна е администраторска најава.', 401);
  }

  const ok = await verifyAdminToken(token, env);
  if (!ok) {
    return errorResponse('Невалидна или истечена сесија. Најавете се повторно.', 401);
  }

  return null;
}
