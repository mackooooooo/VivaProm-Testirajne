import {
  detectVerifiedImageType,
  getClientIp,
  isValidSlikaKod,
  recordAdminAuditLog,
  SECURITY_RESPONSE_HEADERS,
} from '../_security';
import {
  getShardId,
  hasCatalogStore,
  mutateShardWithRetry,
  putUploadedProductImage,
  resolveShardForIdentifier,
} from '../_r2Catalog';
import { putEdgeCachedResponse } from '../_shared/catalogFallback';
import { errorResponse, jsonResponse, type Env } from '../_shared/types';
import { requireAdminAuth } from './_auth';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    const contentLengthHeader = context.request.headers.get('Content-Length');
    if (contentLengthHeader) {
      const declared = Number.parseInt(contentLengthHeader, 10);
      if (Number.isFinite(declared) && declared > MAX_IMAGE_BYTES + 256 * 1024) {
        return errorResponse('Сликата е преголема (максимум 5MB).', 413);
      }
    }

    const contentType = context.request.headers.get('Content-Type') || '';
    const url = new URL(context.request.url);
    let slikaKod = '';
    let imageBuffer: ArrayBuffer | null = null;

    if (contentType.includes('multipart/form-data')) {
      const formData = await context.request.formData();
      const rawKod = formData.get('slika_kod');
      slikaKod = typeof rawKod === 'string' ? rawKod.trim() : '';

      const file = formData.get('file') ?? formData.get('image');
      if (file && typeof file !== 'string') {
        imageBuffer = await file.arrayBuffer();
      }
    } else {
      slikaKod = (
        context.request.headers.get('X-Slika-Kod') ||
        url.searchParams.get('slika_kod') ||
        ''
      ).trim();
      imageBuffer = await context.request.arrayBuffer();
    }

    // Strict slika_kod check (anti path-traversal, 1-64 safe chars, no "..")
    if (!isValidSlikaKod(slikaKod)) {
      return errorResponse('Невалиден slika_kod за прикачување на слика.', 400);
    }

    if (!imageBuffer || imageBuffer.byteLength === 0) {
      return errorResponse('Не е прикачена слика.', 400);
    }
    if (imageBuffer.byteLength > MAX_IMAGE_BYTES) {
      return errorResponse('Сликата е преголема (максимум 5MB).', 413);
    }

    // Verify real binary image magic bytes (WebP / PNG / JPEG) — reject spoofed HTML/SVG/JS/PHP/PDF/ZIP/EXE
    const bytes = new Uint8Array(imageBuffer);
    const verifiedMime = detectVerifiedImageType(bytes);
    if (!verifiedMime) {
      return errorResponse(
        'Невалиден фајл. Дозволени се само вистински WebP, PNG или JPEG фотографии.',
        400
      );
    }

    const key = `${slikaKod}.webp`;
    const imgV = Date.now();
    const updatedAt = String(imgV);

    // 1. Store image binary in R2 `IMAGES` or KV `DATA_KV` (0 D1 reads/writes!)
    const storage = await putUploadedProductImage(
      context.env,
      slikaKod,
      bytes,
      verifiedMime,
      imgV
    );

    if (!storage) {
      return errorResponse(
        'Складиштето за слики (R2 / KV) не е поврзано.',
        503
      );
    }

    // 2. Immediately update `img_v` and `image_status = 'verified'` inside the product's
    //    R2/KV shard + public_shard + catalog_meta.json so the storefront updates within 1s!
    //    CRITICAL: Use mode='slika_kod' so numeric codes like "4840" NEVER collide with row `id:4840`!
    let shardUpdated = false;
    if (hasCatalogStore(context.env)) {
      const resolved = await resolveShardForIdentifier(
        context.env,
        slikaKod,
        'slika_kod'
      );
      const targetShardId = resolved?.shardId || getShardId(slikaKod);
      const mutRes = await mutateShardWithRetry(
        context.env,
        targetShardId,
        (rows) => {
          const directMatches = rows.filter(
            (r) => r.slika_kod === slikaKod || r.sifra === slikaKod
          );
          if (directMatches.length === 0) {
            return { changed: false, result: false };
          }
          const parentSkus = new Set(directMatches.map((r) => r.parent_sku));
          for (const r of rows) {
            if (r.slika_kod === slikaKod || r.sifra === slikaKod) {
              r.img_v = imgV;
              r.image_status = 'verified';
            } else if (parentSkus.has(r.parent_sku)) {
              r.image_status = 'verified';
            }
          }
          return { changed: true, result: true };
        }
      );
      shardUpdated = Boolean(mutRes.result);
    }

    const apiUrl = `/api/images/${encodeURIComponent(slikaKod)}.webp?v=${updatedAt}`;

    // 3. Pre-warm Cloudflare Edge cache with immutable 1-year headers
    try {
      const origin = new URL(context.request.url).origin;
      const cacheKeyReq = new Request(`${origin}${apiUrl}`, { method: 'GET' });
      const warmRes = new Response(bytes, {
        status: 200,
        headers: {
          ...SECURITY_RESPONSE_HEADERS,
          'Content-Type': verifiedMime,
          'Content-Security-Policy': "default-src 'none'; sandbox",
          'Content-Disposition': 'inline',
          'Cache-Control': 'public, max-age=31536000, immutable',
          ETag: `W/"${slikaKod}-${updatedAt}"`,
        },
      });
      putEdgeCachedResponse(context, cacheKeyReq, warmRes);
    } catch {
      // non-fatal in local dev
    }

    await recordAdminAuditLog(
      context.env.DB,
      'image_upload',
      `${storage}:${slikaKod}:v${imgV}`,
      getClientIp(context.request)
    ).catch(() => null);

    return jsonResponse(
      {
        ok: true,
        key,
        contentType: verifiedMime,
        url: apiUrl,
        img_v: imgV,
        updatedAt,
        storage,
        shardUpdated,
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  } catch (err) {
    console.error('POST /api/admin/upload-image error:', err);
    return errorResponse('Грешка при прикачување на сликата.', 500);
  }
};
