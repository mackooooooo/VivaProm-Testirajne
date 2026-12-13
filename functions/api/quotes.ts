import { dispatchQuoteNotifications } from './_shared/notifications';
import { errorResponse, jsonResponse, type Env } from './_shared/types';

const MAX_PHOTO_BYTES_R2 = 5 * 1024 * 1024; // 5 MB
const MAX_PHOTO_BYTES_D1_FALLBACK = 750 * 1024; // 750 KB (compressed WebP is ~80–250 KB)
const ALLOWED_MIME_TYPES = new Set([
  'image/webp',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/heic',
  'image/heif',
]);

function generateQuoteReference(now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    const val = i < bytes.length ? bytes[i] : bytes[i % bytes.length] ^ (i * 31);
    suffix += alphabet[val % alphabet.length];
  }
  return `PN-${y}${m}${d}-${suffix}`;
}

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

function normalizeImageMime(file: File): string | null {
  const rawType = (file.type || '').toLowerCase().trim();
  if (ALLOWED_MIME_TYPES.has(rawType)) {
    return rawType === 'image/jpg' ? 'image/jpeg' : rawType;
  }
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.heic')) return 'image/heic';
  if (name.endsWith('.heif')) return 'image/heif';
  return null;
}

function extensionForMime(mime: string): string {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/jpeg') return 'jpg';
  if (mime === 'image/heic' || mime === 'image/heif') return 'heic';
  return 'webp';
}

export const onRequestPost: PagesFunction<Env> = async (context) => {
  try {
    const contentType = (context.request.headers.get('Content-Type') || '').toLowerCase();

    let customer_name = '';
    let phone = '';
    let email = '';
    let delivery_place = '';
    let materials_list = '';
    let photoFile: File | null = null;

    if (contentType.includes('multipart/form-data')) {
      const formData = await context.request.formData();
      const getStr = (key: string) => {
        const val = formData.get(key);
        return typeof val === 'string' ? val.trim() : '';
      };
      customer_name = getStr('customer_name');
      phone = getStr('phone');
      email = getStr('email');
      delivery_place = getStr('delivery_place');
      materials_list = getStr('materials_list');

      const rawPhoto = formData.get('photo');
      if (rawPhoto && typeof rawPhoto !== 'string') {
        const candidate = rawPhoto as File;
        if (candidate.size > 0) {
          photoFile = candidate;
        }
      }
    } else {
      const body = (await context.request.json().catch(() => null)) as Record<
        string,
        unknown
      > | null;
      if (!body || typeof body !== 'object') {
        return errorResponse('Невалидно барање.', 400);
      }
      customer_name = typeof body.customer_name === 'string' ? body.customer_name.trim() : '';
      phone = typeof body.phone === 'string' ? body.phone.trim() : '';
      email = typeof body.email === 'string' ? body.email.trim() : '';
      delivery_place =
        typeof body.delivery_place === 'string' ? body.delivery_place.trim() : '';
      materials_list =
        typeof body.materials_list === 'string' ? body.materials_list.trim() : '';
    }

    if (customer_name.length < 2) {
      return errorResponse('Внесете ваше име.', 400);
    }

    const phoneDigits = phone.replace(/[^\d]/g, '');
    if (phoneDigits.length < 7) {
      return errorResponse('Внесете валиден телефонски број.', 400);
    }

    if (email.length > 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return errorResponse('Внесете валидна е-пошта.', 400);
    }

    if (!photoFile && materials_list.length < 5) {
      return errorResponse(
        'Опишете ги потребните материјали или прикачете фотографија од напишана листа.',
        400
      );
    }

    const reference = generateQuoteReference();
    let photoKey = '';
    let photoData = '';

    if (photoFile) {
      const mime = normalizeImageMime(photoFile);
      if (!mime) {
        return errorResponse(
          'Неподдржан формат на слика. Дозволени се JPG, PNG и WebP фотографии.',
          400
        );
      }

      const buf = await photoFile.arrayBuffer();
      if (buf.byteLength === 0) {
        return errorResponse('Прикачената фотографија е празна.', 400);
      }
      if (buf.byteLength > MAX_PHOTO_BYTES_R2) {
        return errorResponse('Фотографијата е преголема (максимум 5 MB).', 413);
      }

      if (context.env.IMAGES) {
        const ext = extensionForMime(mime);
        photoKey = `quotes/${reference}.${ext}`;
        await context.env.IMAGES.put(photoKey, buf, {
          httpMetadata: {
            contentType: mime,
            cacheControl: 'private, max-age=3600',
          },
        });
      } else {
        if (buf.byteLength > MAX_PHOTO_BYTES_D1_FALLBACK) {
          return errorResponse(
            'Фотографијата е преголема по компресија. Обидете се со помала фотографија.',
            413
          );
        }
        photoData = `data:${mime};base64,${uint8ToBase64(new Uint8Array(buf))}`;
      }
    }

    const insertResult = await context.env.DB.prepare(
      `INSERT INTO quotes (reference, customer_name, phone, email, delivery_place, materials_list, photo_key, photo_data, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Ново')`
    )
      .bind(
        reference,
        customer_name,
        phone,
        email,
        delivery_place,
        materials_list,
        photoKey,
        photoData
      )
      .run();

    const quoteId = Number(insertResult.meta?.last_row_id ?? 0);
    const hasPhoto = Boolean(photoKey || photoData);
    const photoUrl = hasPhoto
      ? `/api/quotes/photo/${quoteId}?ref=${encodeURIComponent(reference)}`
      : '';

    context.waitUntil(
      dispatchQuoteNotifications(context.env, {
        reference,
        customer_name,
        phone,
        email,
        delivery_place,
        materials_list,
        hasPhoto,
      })
    );

    return jsonResponse(
      {
        ok: true,
        quoteId,
        reference,
        hasPhoto,
        photoUrl,
      },
      201,
      { 'Cache-Control': 'no-store' }
    );
  } catch (err) {
    console.error('POST /api/quotes error:', err);
    return errorResponse('Грешка при зачувување на барањето за понуда.', 500);
  }
};
