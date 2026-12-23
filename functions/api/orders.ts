import {
  createR2Order,
  generateSortableOrderId,
  hasCatalogStore,
  isContactBlockedInR2,
  isValidShardId,
  readCatalogJson,
  type R2OrderRecord,
  type ShardSkuRecord,
  type SifraShardIndex,
} from './_r2Catalog';
import {
  checkEdgeRateLimit,
  getClientIp,
  readBoundedJson,
  stripControlChars,
  verifyTurnstileToken,
} from './_security';
import { dispatchOrderNotifications } from './_shared/notifications';
import {
  errorResponse,
  jsonResponse,
  type Env,
  type OrderItemPayload,
} from './_shared/types';

const MAX_ORDER_BODY_BYTES = 50 * 1024; // 50 KB
const MAX_LINE_ITEMS = 100;
const MAX_ITEM_QTY = 9999;
const RATE_LIMIT_MAX_ORDERS = 5;
const RATE_LIMIT_WINDOW_SECONDS = 10 * 60; // 10 minutes
const ALLOWED_DELIVERY_METHODS = new Set(['delivery', 'pickup']);
const ALLOWED_PAYMENT_METHODS = new Set(['cash-on-delivery', 'invoice']);

interface ProductLookupRow {
  sifra: string;
  naziv_mk: string;
  varijanta_vrednost: string;
  prodcenad: number;
}

export const onRequestGet: PagesFunction<Env> = async () => {
  return errorResponse('Забранет пристап.', 405);
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  try {
    // 1. Reject oversized payloads (> 50 KB)
    const parsed = await readBoundedJson<Record<string, unknown>>(
      context.request,
      MAX_ORDER_BODY_BYTES
    );
    if (!parsed.ok) {
      return errorResponse(parsed.error, parsed.status);
    }
    const body = parsed.data;

    // 2. Hidden anti-spam honeypot field (`website_url`) — silently reject bots
    const honeypot =
      typeof body.website_url === 'string' ? body.website_url.trim() : '';
    if (honeypot.length > 0) {
      return jsonResponse(
        {
          ok: true,
          orderId: 'VP-OK',
          total_mkd: 0,
          status: 'Ново',
          emailSent: false,
          telegramSent: false,
        },
        200,
        { 'Cache-Control': 'no-store' }
      );
    }

    // 3. Optional Cloudflare Turnstile verification (active when TURNSTILE_SECRET_KEY is configured)
    const ip = getClientIp(context.request);
    if (context.env.TURNSTILE_SECRET_KEY?.trim()) {
      const tsToken =
        typeof body.turnstile_token === 'string'
          ? body.turnstile_token
          : typeof body['cf-turnstile-response'] === 'string'
            ? body['cf-turnstile-response']
            : '';
      const tsOk = await verifyTurnstileToken(
        tsToken,
        ip,
        context.env.TURNSTILE_SECRET_KEY
      );
      if (!tsOk) {
        return errorResponse(
          'Безбедносната проверка не успеа. Освежете ја страницата и обидете се повторно.',
          400
        );
      }
    }

    // 4. Sanitize and validate customer inputs
    const customer_name =
      typeof body.customer_name === 'string'
        ? stripControlChars(body.customer_name).trim()
        : '';
    const customer_email =
      typeof body.customer_email === 'string'
        ? stripControlChars(body.customer_email).trim()
        : '';
    const phone =
      typeof body.phone === 'string' ? stripControlChars(body.phone).trim() : '';
    const address =
      typeof body.address === 'string'
        ? stripControlChars(body.address).trim()
        : '';
    const note =
      typeof body.note === 'string' ? stripControlChars(body.note).trim() : '';
    const company_name =
      typeof body.company_name === 'string'
        ? stripControlChars(body.company_name).trim().slice(0, 140)
        : '';
    const company_tax_id =
      typeof body.company_tax_id === 'string'
        ? stripControlChars(body.company_tax_id).trim().slice(0, 40)
        : '';

    const delivery_method =
      typeof body.delivery_method === 'string'
        ? body.delivery_method.trim()
        : 'delivery';
    const payment_method =
      typeof body.payment_method === 'string'
        ? body.payment_method.trim()
        : 'cash-on-delivery';

    if (!ALLOWED_DELIVERY_METHODS.has(delivery_method)) {
      return errorResponse('Невалиден начин на испорака.', 400);
    }
    if (!ALLOWED_PAYMENT_METHODS.has(payment_method)) {
      return errorResponse('Невалиден начин на плаќање.', 400);
    }

    if (customer_name.length < 2 || customer_name.length > 120) {
      return errorResponse('Внесете ваше име и презиме.', 400);
    }
    if (
      customer_email.length < 5 ||
      customer_email.length > 160 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer_email)
    ) {
      return errorResponse('Внесете валидна е-пошта за потврда.', 400);
    }
    const phoneDigits = phone.replace(/[^\d]/g, '');
    if (phoneDigits.length < 7 || phone.length > 40) {
      return errorResponse('Внесете валиден телефонски број.', 400);
    }
    if (address.length < 3 || address.length > 300) {
      return errorResponse('Внесете адреса или место за испорака.', 400);
    }
    if (note.length > 1000) {
      return errorResponse('Забелешката е предолга (максимум 1000 карактери).', 400);
    }

    // 5. Validate cart line items strictly (integers 1..9999, 1..100 items)
    if (!Array.isArray(body.items) || body.items.length === 0) {
      return errorResponse('Кошничката е празна.', 400);
    }
    if (body.items.length > MAX_LINE_ITEMS) {
      return errorResponse(
        `Максимален број на артикли по нарачка е ${MAX_LINE_ITEMS}.`,
        400
      );
    }

    const requestedItems: Array<{ sifra: string; qty: number }> = [];
    for (const rawItem of body.items) {
      if (!rawItem || typeof rawItem !== 'object') {
        return errorResponse('Невалиден артикл во нарачката.', 400);
      }
      const item = rawItem as Record<string, unknown>;
      const sifra = typeof item.sifra === 'string' ? item.sifra.trim() : '';
      const qty = item.qty;

      if (!sifra || sifra.length > 64) {
        return errorResponse('Секој артикл мора да има валидна шифра.', 400);
      }
      if (
        typeof qty !== 'number' ||
        !Number.isInteger(qty) ||
        qty < 1 ||
        qty > MAX_ITEM_QTY
      ) {
        return errorResponse(
          `Количината мора да биде цел број помеѓу 1 и ${MAX_ITEM_QTY}.`,
          400
        );
      }

      requestedItems.push({ sifra, qty });
    }

    // 6. Edge Cache rate limiting (`caches.default`) — ZERO KV puts, ZERO D1 writes!
    const rateKeys = [
      `ip:${ip}`,
      `phone:${phoneDigits}`,
      `email:${customer_email.toLowerCase()}`,
    ];
    for (const key of rateKeys) {
      const rl = await checkEdgeRateLimit(
        'order',
        key,
        RATE_LIMIT_MAX_ORDERS,
        RATE_LIMIT_WINDOW_SECONDS
      );
      if (!rl.allowed) {
        return jsonResponse(
          {
            ok: false,
            error:
              'Премногу нарачки за кратко време. Обидете се повторно за 10 минути или јавете се на +389 77 791 000.',
          },
          429,
          {
            'Cache-Control': 'no-store',
            'Retry-After': String(rl.retryAfterSeconds),
          }
        );
      }
    }

    if (!hasCatalogStore(context.env)) {
      return errorResponse('R2 складиштето (DATA) не е поврзано.', 503);
    }

    // 7. Check R2 fake-order blocklist (`security/blocked_contacts.json`)
    const isBlocked = await isContactBlockedInR2(context.env, {
      phoneDigits,
      rawPhone: phone,
      email: customer_email,
      ip,
    });
    if (isBlocked) {
      return errorResponse(
        'Нарачката не може да се процесира. Контактирајте нè телефонски на +389 77 791 000.',
        403
      );
    }

    // 8. Look up EVERY ordered `sifra` authoritatively in R2 shards (0 D1, 0 KV!)
    const uniqueSifras = Array.from(new Set(requestedItems.map((i) => i.sifra)));
    const dbBySifra = new Map<string, ProductLookupRow>();

    const idxRes = await readCatalogJson<SifraShardIndex>(
      context.env,
      'sifra_index.json'
    );
    const sifraIndex = idxRes?.data ?? {};

    const neededShards = new Set<string>();
    for (const sifra of uniqueSifras) {
      const sid = sifraIndex[sifra] || sifraIndex[sifra.toLowerCase()];
      if (sid && isValidShardId(sid)) {
        neededShards.add(sid);
      }
    }

    if (neededShards.size > 0) {
      const loadedShards = await Promise.all(
        Array.from(neededShards).map((sid) =>
          readCatalogJson<ShardSkuRecord[]>(context.env, `shards/${sid}.json`)
        )
      );
      const wantedSet = new Set(uniqueSifras);
      for (const shard of loadedShards) {
        for (const row of shard?.data ?? []) {
          if (Number(row.aktiven) !== 1) continue;
          if (wantedSet.has(row.sifra) && !dbBySifra.has(row.sifra)) {
            dbBySifra.set(row.sifra, {
              sifra: row.sifra,
              naziv_mk: row.naziv_mk,
              varijanta_vrednost: row.varijanta_vrednost || '',
              prodcenad: Number(row.prodcenad),
            });
          }
        }
      }
    }

    const authoritativeItems: OrderItemPayload[] = [];
    for (const reqItem of requestedItems) {
      const dbRow = dbBySifra.get(reqItem.sifra);
      if (!dbRow) {
        return errorResponse(
          `Артиклот со шифра „${reqItem.sifra}“ не постои или не е активен.`,
          400
        );
      }
      const dbPrice = Number(dbRow.prodcenad);
      if (dbRow.prodcenad === null || !Number.isFinite(dbPrice) || dbPrice <= 0) {
        return errorResponse(
          `Артиклот „${dbRow.naziv_mk}“ (Шифра: ${dbRow.sifra}) е со цена по договор и не може да се нарача со онлајн цена. Контактирајте нè преку барање за понуда.`,
          400
        );
      }
      authoritativeItems.push({
        sifra: dbRow.sifra,
        naziv_mk: dbRow.naziv_mk,
        varijanta_vrednost: dbRow.varijanta_vrednost || '',
        qty: reqItem.qty,
        prodcenad: dbPrice,
      });
    }

    // 9. Recalculate grand total strictly server-side; hardcode status = 'Ново'
    const total_mkd =
      Math.round(
        authoritativeItems.reduce((sum, item) => sum + item.qty * item.prodcenad, 0) *
          100
      ) / 100;

    const fullNote = [
      company_name
        ? `Фирма: ${company_name}${company_tax_id ? ` (ЕДБ: ${company_tax_id})` : ''}`
        : '',
      note,
    ]
      .filter(Boolean)
      .join(' | ');

    const createdAt = new Date();
    const orderId = generateSortableOrderId(createdAt);
    const items_json = JSON.stringify(authoritativeItems);

    const orderRecord: R2OrderRecord = {
      id: orderId,
      customer_name,
      customer_email,
      phone,
      address,
      note: fullNote,
      delivery_method,
      payment_method,
      items_json,
      items: authoritativeItems,
      total_mkd,
      status: 'Ново',
      created_at: createdAt.toISOString().replace('T', ' ').slice(0, 19),
    };

    // 10. Persist to R2 `orders/items/{orderId}.json` + `orders/index.json` (ETag locked!)
    await createR2Order(context.env, orderRecord);

    // 11. Dispatch customer email (Resend/Gmail) + Telegram owner alert via Promise.allSettled
    const { emailSent, telegramSent } = await dispatchOrderNotifications(context.env, {
      orderId,
      customer_name,
      customer_email,
      phone,
      address,
      note: fullNote,
      company_name,
      company_tax_id,
      items: authoritativeItems,
      total_mkd,
      createdAt,
    });

    return jsonResponse(
      {
        ok: true,
        orderId,
        total_mkd,
        status: 'Ново',
        items: authoritativeItems,
        emailSent,
        telegramSent,
      },
      201,
      { 'Cache-Control': 'no-store' }
    );
  } catch (err) {
    console.error('POST /api/orders error:', err);
    return errorResponse('Грешка при зачувување на нарачката.', 500);
  }
};
