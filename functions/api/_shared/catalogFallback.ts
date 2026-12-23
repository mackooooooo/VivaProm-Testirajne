export function isD1QuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('D1_ERROR') ||
    msg.includes('daily row read limit') ||
    msg.includes('exceeded') ||
    msg.includes('quota')
  );
}

export async function getEdgeCachedResponse(
  request: Request
): Promise<Response | null> {
  try {
    const cache = (caches as unknown as { default?: Cache }).default;
    if (!cache) return null;
    const hit = await cache.match(new Request(request.url, { method: 'GET' }));
    return hit ?? null;
  } catch {
    return null;
  }
}

export function putEdgeCachedResponse(
  context: { waitUntil: (promise: Promise<unknown>) => void },
  request: Request,
  response: Response
): void {
  try {
    const cache = (caches as unknown as { default?: Cache }).default;
    if (!cache) return;
    context.waitUntil(
      cache.put(new Request(request.url, { method: 'GET' }), response.clone())
    );
  } catch {
    // Non-fatal in local environments without Cloudflare Cache API
  }
}
