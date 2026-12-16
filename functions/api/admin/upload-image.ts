import {
  detectVerifiedImageType,
  isValidSlikaKod,
} from '../_security';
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
    const verifiedMime = detectVerifiedImageType(new Uint8Array(imageBuffer));
    if (!verifiedMime) {
      return errorResponse(
        'Невалиден фајл. Дозволени се само вистински WebP, PNG или JPEG фотографии.',
        400
      );
    }

    if (!context.env.IMAGES) {
      return errorResponse(
        'R2 складиштето (IMAGES) не е поврзано во Cloudflare Pages.',
        503
      );
    }

    const key = `${slikaKod}.webp`;

    await context.env.IMAGES.put(key, imageBuffer, {
      httpMetadata: {
        contentType: verifiedMime,
        cacheControl: 'public, max-age=3600, must-revalidate',
      },
    });

    const basePublic = (
      context.env.VITE_R2_PUBLIC_URL ||
      context.env.R2_PUBLIC_URL ||
      ''
    ).replace(/\/+$/, '');
    const publicUrl = basePublic ? `${basePublic}/${key}` : `/api/images/${key}`;

    return jsonResponse(
      {
        ok: true,
        key,
        contentType: verifiedMime,
        url: publicUrl,
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  } catch (err) {
    console.error('POST /api/admin/upload-image error:', err);
    return errorResponse('Грешка при прикачување на сликата во R2.', 500);
  }
};
