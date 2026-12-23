import {
  createR2Inquiry,
  generateSortableInquiryId,
  hasCatalogStore,
  type R2InquiryRecord,
} from './_r2Catalog';
import {
  checkEdgeRateLimit,
  detectVerifiedImageType,
  getClientIp,
  readBoundedJson,
  stripControlChars,
} from './_security';
import { dispatchQuoteNotifications } from './_shared/notifications';
import { errorResponse, jsonResponse, type Env } from './_shared/types';

const MAX_JSON_BODY_BYTES = 50 * 1024; // 50 KB
const MAX_PHOTO_BYTES_R2 = 5 * 1024 * 1024; // 5 MB
const RATE_LIMIT_MAX_QUOTES = 5;
const RATE_LIMIT_WINDOW_SECONDS = 10 * 60; // 10 minutes

function generateQuoteReference(now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let suffix = '';
  for (let i = 0; i < bytes.length; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `PN-${y}${m}${d}-${suffix}`;
}

function extensionForMime(mime: string): string {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/jpeg') return 'jpg';
  return 'webp';
}

export const onRequestGet: PagesFunction<Env> = async () => {
  return errorResponse('Забранет пристап.', 405);
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  try {
    const contentType = (context.request.headers.get('Content-Type') || '').toLowerCase();

    let customer_name = '';
    let phone = '';
    let email = '';
    let delivery_place = '';
    let materials_list = '';
    let website_url = '';
    let photoFile: File | null = null;

    if (contentType.includes('multipart/form-data')) {
      const contentLengthHeader = context.request.headers.get('Content-Length');
      if (contentLengthHeader) {
        const declared = Number.parseInt(contentLengthHeader, 10);
        if (Number.isFinite(declared) && declared > MAX_PHOTO_BYTES_R2 + 256 * 1024) {
          return errorResponse('Фотографијата е преголема (максимум 5 MB).', 413);
        }
      }

      const formData = await context.request.formData();
      const getStr = (key: string) => {
        const val = formData.get(key);
        return typeof val === 'string' ? stripControlChars(val).trim() : '';
      };
      customer_name = getStr('customer_name');
      phone = getStr('phone');
      email = getStr('email');
      delivery_place = getStr('delivery_place');
      materials_list = getStr('materials_list');
      website_url = getStr('website_url');

      const rawPhoto = formData.get('photo');
      if (rawPhoto && typeof rawPhoto !== 'string') {
        const candidate = rawPhoto as File;
        if (candidate.size > 0) {
          photoFile = candidate;
        }
      }
    } else {
      const parsed = await readBoundedJson<Record<string, unknown>>(
        context.request,
        MAX_JSON_BODY_BYTES
      );
      if (!parsed.ok) {
        return errorResponse(parsed.error, parsed.status);
      }
      const body = parsed.data;
      customer_name =
        typeof body.customer_name === 'string'
          ? stripControlChars(body.customer_name).trim()
          : '';
      phone =
        typeof body.phone === 'string' ? stripControlChars(body.phone).trim() : '';
      email =
        typeof body.email === 'string' ? stripControlChars(body.email).trim() : '';
      delivery_place =
        typeof body.delivery_place === 'string'
          ? stripControlChars(body.delivery_place).trim()
          : '';
      materials_list =
        typeof body.materials_list === 'string'
          ? stripControlChars(body.materials_list).trim()
          : '';
      website_url =
        typeof body.website_url === 'string' ? body.website_url.trim() : '';
    }

    if (website_url.length > 0) {
      return jsonResponse(
        {
          ok: true,
          quoteId: 'INQ-OK',
          reference: 'PN-OK',
          hasPhoto: false,
          photoUrl: '',
        },
        200,
        { 'Cache-Control': 'no-store' }
      );
    }

    if (customer_name.length < 2 || customer_name.length > 120) {
      return errorResponse('Внесете ваше име.', 400);
    }

    const phoneDigits = phone.replace(/[^\d]/g, '');
    if (phoneDigits.length < 7 || phone.length > 40) {
      return errorResponse('Внесете валиден телефонски број.', 400);
    }

    if (email.length > 0 && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160)) {
      return errorResponse('Внесете валидна е-пошта.', 400);
    }

    if (delivery_place.length > 200 || materials_list.length > 5000) {
      return errorResponse('Внесениот текст е предолг.', 400);
    }

    if (!photoFile && materials_list.length < 5) {
      return errorResponse(
        'Опишете ги потребните материјали или прикачете фотографија од напишана листа.',
        400
      );
    }

    // Edge Cache rate limiting — ZERO D1, ZERO KV!
    const ip = getClientIp(context.request);
    for (const key of [`ip:${ip}`, `phone:${phoneDigits}`]) {
      const rl = await checkEdgeRateLimit(
        'quote',
        key,
        RATE_LIMIT_MAX_QUOTES,
        RATE_LIMIT_WINDOW_SECONDS
      );
      if (!rl.allowed) {
        return jsonResponse(
          {
            ok: false,
            error:
              'Премногу барања за кратко време. Обидете се повторно за 10 минути или јавете се на +389 77 791 000.',
          },
          429,
          {
            'Cache-Control': 'no-store',
            'Retry-After': String(rl.retryAfterSeconds),
          }
        );
      }
    }

    if (!hasCatalogStore(context.env) || !context.env.DATA) {
      return errorResponse('R2 складиштето (DATA) не е поврзано.', 503);
    }

    const now = new Date();
    const quoteId = generateSortableInquiryId(now);
    const reference = generateQuoteReference(now);
    let photoKey = '';

    if (photoFile) {
      const buf = await photoFile.arrayBuffer();
      if (buf.byteLength === 0) {
        return errorResponse('Прикачената фотографија е празна.', 400);
      }
      if (buf.byteLength > MAX_PHOTO_BYTES_R2) {
        return errorResponse('Фотографијата е преголема (максимум 5 MB).', 413);
      }

      const bytes = new Uint8Array(buf);
      const verifiedMime = detectVerifiedImageType(bytes);
      if (!verifiedMime) {
        return errorResponse(
          'Неподдржан или невалиден формат на слика. Дозволени се само вистински JPG, PNG и WebP фотографии.',
          400
        );
      }

      const ext = extensionForMime(verifiedMime);
      photoKey = `inquiries/photos/${quoteId}.${ext}`;
      await context.env.DATA.put(photoKey, bytes, {
        httpMetadata: {
          contentType: verifiedMime,
          cacheControl: 'private, max-age=3600',
        },
      });
    }

    const hasPhoto = Boolean(photoKey);
    const photoUrl = hasPhoto
      ? `/api/quotes/photo/${encodeURIComponent(quoteId)}?ref=${encodeURIComponent(reference)}`
      : '';

    const inquiry: R2InquiryRecord = {
      id: quoteId,
      reference,
      customer_name,
      phone,
      email,
      delivery_place,
      materials_list,
      photo_key: photoKey,
      has_photo: hasPhoto,
      photo_url: photoUrl,
      status: 'Ново',
      created_at: now.toISOString().replace('T', ' ').slice(0, 19),
    };

    await createR2Inquiry(context.env, inquiry);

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
