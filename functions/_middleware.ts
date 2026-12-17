import { SECURITY_RESPONSE_HEADERS } from './api/_security';
import { errorResponse, type Env } from './api/_shared/types';

const MAX_URL_LENGTH = 2048;
const ALLOWED_API_METHODS = new Set([
  'GET',
  'HEAD',
  'POST',
  'PATCH',
  'PUT',
  'DELETE',
  'OPTIONS',
]);
const MUTATION_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

function isLocalHostname(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]'
  );
}

function isAllowedOrigin(originHeader: string, requestUrl: URL): boolean {
  try {
    const parsedOrigin = new URL(originHeader);
    if (parsedOrigin.protocol !== 'https:' && parsedOrigin.protocol !== 'http:') {
      return false;
    }
    if (parsedOrigin.host.toLowerCase() === requestUrl.host.toLowerCase()) {
      return true;
    }
    if (
      isLocalHostname(requestUrl.hostname) &&
      isLocalHostname(parsedOrigin.hostname)
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function applyApiSecurityHeaders(
  response: Response,
  requestUrl: URL
): Response {
  const headers = new Headers(response.headers);

  for (const [k, v] of Object.entries(SECURITY_RESPONSE_HEADERS)) {
    if (!headers.has(k)) headers.set(k, v);
  }
  if (!headers.has('Permissions-Policy')) {
    headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  }
  if (!headers.has('Cross-Origin-Resource-Policy')) {
    headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  }
  if (requestUrl.protocol === 'https:' && !headers.has('Strict-Transport-Security')) {
    headers.set(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains'
    );
  }

  const ct = (headers.get('Content-Type') || '').toLowerCase();
  if (!headers.has('Content-Security-Policy')) {
    if (ct.startsWith('image/')) {
      headers.set('Content-Security-Policy', "default-src 'none'; sandbox");
    } else {
      headers.set(
        'Content-Security-Policy',
        "default-src 'none'; frame-ancestors 'none'"
      );
    }
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const rawUrl = context.request.url;
  if (rawUrl.length > MAX_URL_LENGTH) {
    return applyApiSecurityHeaders(
      errorResponse('URL адресата е предолга.', 414),
      new URL('https://vivaprom.pages.dev/')
    );
  }

  // Reject encoded or literal NUL bytes anywhere in path or query string
  if (/%00|\0/i.test(rawUrl)) {
    return applyApiSecurityHeaders(
      errorResponse('Невалидно барање.', 400),
      new URL('https://vivaprom.pages.dev/')
    );
  }

  const url = new URL(rawUrl);
  const method = context.request.method.toUpperCase();

  // Block dangerous diagnostic/proxy HTTP verbs everywhere (TRACE, TRACK, CONNECT)
  if (!ALLOWED_API_METHODS.has(method)) {
    return applyApiSecurityHeaders(
      errorResponse('Методот не е дозволен.', 405),
      url
    );
  }

  const isApiPath = url.pathname.startsWith('/api/');
  if (!isApiPath) {
    return context.next();
  }

  if (method === 'OPTIONS') {
    return applyApiSecurityHeaders(
      new Response(null, {
        status: 204,
        headers: {
          Allow: 'GET, HEAD, POST, PATCH, DELETE, OPTIONS',
          'Cache-Control': 'no-store',
        },
      }),
      url
    );
  }

  // Cross-origin CSRF / forged fetch guard on all mutating /api/* endpoints
  if (MUTATION_METHODS.has(method)) {
    const originHeader = context.request.headers.get('Origin')?.trim() || '';
    if (originHeader && !isAllowedOrigin(originHeader, url)) {
      return applyApiSecurityHeaders(
        errorResponse('Забрането барање од надворешен домен.', 403),
        url
      );
    }

    const secFetchSite = (
      context.request.headers.get('Sec-Fetch-Site') || ''
    )
      .trim()
      .toLowerCase();
    if (secFetchSite === 'cross-site') {
      return applyApiSecurityHeaders(
        errorResponse('Забрането барање од надворешен домен.', 403),
        url
      );
    }
  }

  const response = await context.next();
  return applyApiSecurityHeaders(response, url);
};
