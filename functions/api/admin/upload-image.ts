import {
  detectVerifiedImageType,
  getClientIp,
  isValidSlikaKod,
  recordAdminAuditLog,
  SECURITY_RESPONSE_HEADERS,
} from '../_security';
import {
  isD1QuotaError,
  purgeCatalogOverlayEdgeCache,
  putEdgeCachedResponse,
} from '../_shared/catalogFallback';
import { errorResponse, jsonResponse, type Env } from '../_shared/types';
import { requireAdminAuth } from './_auth';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB (R2 limit)
const MAX_IMAGE_BYTES_D1 = 700 * 1024; // 700 KB raw (~933 KB base64, safely under D1 1 MB limit)

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    for (let j = 0; j < slice.length; j++) {
      binary += String.fromCharCode(slice[j]);
    }
  }
  return btoa(binary);
}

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
    const updatedAt = String(Date.now());

    if (context.env.IMAGES) {
      await context.env.IMAGES.put(key, imageBuffer, {
        httpMetadata: {
          contentType: verifiedMime,
          cacheControl: 'public, max-age=3600, must-revalidate',
        },
      });

      await context.env.DB.prepare(
        `UPDATE products
         SET image_status = 'verified'
         WHERE slika_kod = ?
            OR parent_sku = (SELECT parent_sku FROM products WHERE slika_kod = ? LIMIT 1)`
      )
        .bind(slikaKod, slikaKod)
        .run()
        .catch(() => null);

      const basePublic = (
        context.env.VITE_R2_PUBLIC_URL ||
        context.env.R2_PUBLIC_URL ||
        ''
      ).replace(/\/+$/, '');
      const publicUrl = basePublic ? `${basePublic}/${key}` : `/api/images/${encodeURIComponent(slikaKod)}.webp?v=${updatedAt}`;

      await purgeCatalogOverlayEdgeCache(context.request.url);

      await recordAdminAuditLog(
        context.env.DB,
        'image_upload',
        `r2:${slikaKod}`,
        getClientIp(context.request)
      );

      return jsonResponse(
        {
          ok: true,
          key,
          contentType: verifiedMime,
          url: publicUrl,
          updatedAt,
          storage: 'r2',
        },
        200,
        { 'Cache-Control': 'no-store' }
      );
    }

    // D1 fallback storage (active when Cloudflare R2 bucket binding is not enabled)
    if (bytes.byteLength > MAX_IMAGE_BYTES_D1) {
      return errorResponse(
        'Сликата е преголема по компресија (максимум 700 KB). Обидете се со помала фотографија.',
        413
      );
    }

    const base64Data = uint8ToBase64(bytes);

    await context.env.DB.prepare(
      `INSERT INTO product_images (slika_kod, content_type, image_data, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(slika_kod) DO UPDATE SET
         content_type = excluded.content_type,
         image_data = excluded.image_data,
         updated_at = excluded.updated_at`
    )
      .bind(slikaKod, verifiedMime, base64Data, updatedAt)
      .run();

    await context.env.DB.prepare(
      `UPDATE products
       SET image_status = 'verified'
       WHERE slika_kod = ?
          OR parent_sku = (SELECT parent_sku FROM products WHERE slika_kod = ? LIMIT 1)`
    )
      .bind(slikaKod, slikaKod)
      .run()
      .catch(() => null);

    const apiUrl = `/api/images/${encodeURIComponent(slikaKod)}.webp?v=${updatedAt}`;

    // Immediately pre-warm Cloudflare Edge cache with immutable 1-year headers so the
    // owner's uploaded photo is served instantly from Edge with 0 D1 reads on subsequent views!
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

    await purgeCatalogOverlayEdgeCache(context.request.url);

    await recordAdminAuditLog(
      context.env.DB,
      'image_upload',
      `d1:${slikaKod}`,
      getClientIp(context.request)
    );

    return jsonResponse(
      {
        ok: true,
        key,
        contentType: verifiedMime,
        url: apiUrl,
        updatedAt,
        storage: 'd1',
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  } catch (err) {
    if (isD1QuotaError(err)) {
      return errorResponse(
        'Дневниот бесплатен лимит на Cloudflare D1 базата е исполнет за денес (се ресетира автоматски во 01:00 по полноќ).',
        503
      );
    }
    console.error('POST /api/admin/upload-image error:', err);
    return errorResponse('Грешка при прикачување на сликата.', 500);
  }
};
