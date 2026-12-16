import { errorResponse, type Env } from '../_shared/types';

const DEFAULT_ADMIN_PASSWORD = 'viva1996';
const TOKEN_TTL_SECONDS = 60 * 60 * 12; // 12 hours max session lifetime
const SIGNING_PREFIX = 'vivaprom-admin-hmac-v2:';

export function getExpectedAdminPassword(env: Env): string {
  const configured = env.ADMIN_PASSWORD?.trim();
  return configured && configured.length > 0 ? configured : DEFAULT_ADMIN_PASSWORD;
}

export function getAdminSigningSecret(env: Env): string {
  const explicitSecret = env.ADMIN_SECRET?.trim();
  if (explicitSecret && explicitSecret.length > 0) {
    return explicitSecret;
  }
  return getExpectedAdminPassword(env);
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
  const payload = {
    sub: 'admin',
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

export async function verifyAdminToken(token: string, env: Env): Promise<boolean> {
  if (!token || token.length > 1024) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return false;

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
    if (!validSig) return false;

    const payloadJson = new TextDecoder().decode(base64UrlToBytes(payloadB64));
    const payload = JSON.parse(payloadJson) as {
      sub?: unknown;
      iat?: unknown;
      exp?: unknown;
    };
    const now = Math.floor(Date.now() / 1000);
    if (payload.sub !== 'admin') return false;
    if (typeof payload.iat !== 'number' || typeof payload.exp !== 'number') {
      return false;
    }
    if (!Number.isFinite(payload.iat) || !Number.isFinite(payload.exp)) {
      return false;
    }
    if (payload.exp <= now || payload.iat > now + 60) {
      return false;
    }
    if (payload.exp - payload.iat > TOKEN_TTL_SECONDS) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function requireAdminAuth(
  request: Request,
  env: Env
): Promise<Response | null> {
  const authHeader = request.headers.get('Authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return errorResponse('Потребна е администраторска најава.', 401);
  }

  const ok = await verifyAdminToken(match[1].trim(), env);
  if (!ok) {
    return errorResponse('Невалидна или истечена сесија. Најавете се повторно.', 401);
  }

  return null;
}
