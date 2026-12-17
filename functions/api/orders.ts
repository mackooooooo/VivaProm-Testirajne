import {
  checkAndIncrementRateLimit,
  getClientIp,
  readBoundedJson,
  stripControlChars,
} from './_security';
import {
  computePriceShardKey,
  fetchStaticAssetJson,
  isD1QuotaError,
} from './_shared/catalogFallback';
import { dispatchOrderNotifications } from './_shared/notifications';
import {
  ALLOWED_DELIVERY_METHODS,
  ALLOWED_PAYMENT_METHODS,
  errorResponse,
  jsonResponse,
  type Env,
  type OrderItemPayload,
} from './_shared/types';

interface CreateOrderBody {
  customer_name?: unknown;
  customer_email?: unknown;
  phone?: unknown;
  address?: unknown;
  note?: unknown;
  delivery_method?: unknown;
  payment_method?: unknown;
  company_name?: unknown;
  company_tax_id?: unknown;
  website_url?: unknown; // hidden anti-spam honeypot
  items?: unknown;
}

interface ProductLookupRow {
  sifra: string;
  naziv_mk: string;
  varijanta_vrednost: string;
  prodcenad: number | null;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_ORDER_BODY_BYTES = 50 * 1024; // 50 KB
const MAX_CART_LINE_ITEMS = 100;
const MAX_ITEM_QTY = 9999;
const RATE_LIMIT_MAX_ORDERS = 5;
const RATE_LIMIT_WINDOW_MINUTES = 10;

export const onRequestGet: PagesFunction<Env> = async () => {
  return errorResponse('Забранет пристап.', 405);
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  try {
    // 1. Enforce strict body size bound (50 KB)
    const parsed = await readBoundedJson<CreateOrderBody>(
      context.request,
      MAX_ORDER_BODY_BYTES
    );
    if (!parsed.ok) {
      return errorResponse(parsed.error, parsed.status);
    }
    const body = parsed.data;

    // 2. Hidden honeypot check — silently reject automated bots without writing to D1
    if (typeof body.website_url === 'string' && body.website_url.trim().length > 0) {
      return jsonResponse(
        {
          ok: true,
          orderId: 0,
          total_mkd: 0,
          items: [],
          emailSent: false,
          telegramSent: false,
        },
        200,
        { 'Cache-Control': 'no-store' }
      );
    }

    // 3. Validate customer & order metadata strictly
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
        ? stripControlChars(body.company_name).trim()
        : '';
    const company_tax_id =
      typeof body.company_tax_id === 'string'
        ? stripControlChars(body.company_tax_id).trim()
        : '';

    if (customer_name.length < 2 || customer_name.length > 120) {
      return errorResponse('Внесете ваше име и презиме (2–120 карактери).', 400);
    }
    const phoneDigits = phone.replace(/[^\d]/g, '');
    if (phoneDigits.length < 7 || phone.length > 40) {
      return errorResponse('Внесете валиден телефонски број.', 400);
    }
    if (!EMAIL_REGEX.test(customer_email) || customer_email.length > 160) {
      return errorResponse('Внесете валидна е-пошта за потврда на нарачката.', 400);
    }
    if (address.length < 2 || address.length > 300) {
      return errorResponse('Внесете адреса или начин на преземање.', 400);
    }
    if (note.length > 1000) {
      return errorResponse('Забелешката е предолга (максимум 1000 карактери).', 400);
    }
    if (company_name.length > 160 || company_tax_id.length > 40) {
      return errorResponse('Податоците за фирма се предолги.', 400);
    }

    // Validate delivery_method & payment_method against strict allowlists when supplied
    if (body.delivery_method !== undefined && body.delivery_method !== '') {
      const dm =
        typeof body.delivery_method === 'string' ? body.delivery_method.trim() : '';
      if (!(ALLOWED_DELIVERY_METHODS as readonly string[]).includes(dm)) {
        return errorResponse('Невалиден начин на испорака.', 400);
      }
    }
    if (body.payment_method !== undefined && body.payment_method !== '') {
      const pm =
        typeof body.payment_method === 'string' ? body.payment_method.trim() : '';
      if (!(ALLOWED_PAYMENT_METHODS as readonly string[]).includes(pm)) {
        return errorResponse('Невалиден начин на плаќање.', 400);
      }
    }

    // 4. Validate cart size & strict integer quantities (never trust client price/name/status)
    if (!Array.isArray(body.items) || body.items.length === 0) {
      return errorResponse('Кошничката е празна.', 400);
    }
    if (body.items.length > MAX_CART_LINE_ITEMS) {
      return errorResponse(
        `Максималниот број на ставки во една нарачка е ${MAX_CART_LINE_ITEMS}.`,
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

    // 5. D1-backed rate limiting (max 5 orders per 10 minutes per IP / phone / email)
    const ip = getClientIp(context.request);
    const rateKeys = [
      `order:ip:${ip}`,
      `order:phone:${phoneDigits}`,
      `order:email:${customer_email.toLowerCase()}`,
    ];
    for (const key of rateKeys) {
      try {
        const rl = await checkAndIncrementRateLimit(
          context.env.DB,
          key,
          RATE_LIMIT_MAX_ORDERS,
          RATE_LIMIT_WINDOW_MINUTES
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
      } catch (rlErr) {
        if (!isD1QuotaError(rlErr)) throw rlErr;
        console.warn('Rate-limit D1 quota degraded bypass:', rlErr);
        break;
      }
    }

    // 6. Look up EVERY ordered `sifra` authoritatively in D1 `products` (with tiny static price shard fallback on D1 quota)
    const uniqueSifras = Array.from(new Set(requestedItems.map((i) => i.sifra)));
    const dbBySifra = new Map<string, ProductLookupRow>();

    try {
      const placeholders = uniqueSifras.map(() => '?').join(', ');
      const lookupRes = await context.env.DB.prepare(
        `SELECT sifra, naziv_mk, varijanta_vrednost, prodcenad
         FROM products
         WHERE aktiven = 1 AND sifra IN (${placeholders})`
      )
        .bind(...uniqueSifras)
        .all<ProductLookupRow>();

      for (const row of lookupRes.results ?? []) {
        if (!dbBySifra.has(row.sifra)) {
          dbBySifra.set(row.sifra, row);
        }
      }
    } catch (lookupErr) {
      if (!isD1QuotaError(lookupErr)) throw lookupErr;
      console.warn('Order SKU lookup D1 quota fallback to static price shards');
      const neededShards = Array.from(
        new Set(uniqueSifras.map((s) => computePriceShardKey(s)))
      );
      const loadedShards = await Promise.all(
        neededShards.map((sk) =>
          fetchStaticAssetJson<Record<string, [number, string, string]>>(
            context.env,
            context.request.url,
            `/data/prices-${sk}.json`
          )
        )
      );
      for (const shard of loadedShards) {
        if (!shard) continue;
        for (const sifra of uniqueSifras) {
          const entry = shard[sifra];
          if (entry && !dbBySifra.has(sifra)) {
            dbBySifra.set(sifra, {
              sifra,
              prodcenad: entry[0],
              naziv_mk: entry[1],
              varijanta_vrednost: entry[2] || '',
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

    // 7. Recalculate grand total strictly from D1's authoritative prices; hardcode status = 'Ново'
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

    const items_json = JSON.stringify(authoritativeItems);

    let orderId = 0;
    try {
      const insertResult = await context.env.DB.prepare(
        `INSERT INTO orders (customer_name, customer_email, phone, address, note, items_json, total_mkd, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Ново')`
      )
        .bind(
          customer_name,
          customer_email,
          phone,
          address,
          fullNote,
          items_json,
          total_mkd
        )
        .run();
      orderId = Number(insertResult.meta?.last_row_id ?? 0);
    } catch (insertErr) {
      if (!isD1QuotaError(insertErr)) throw insertErr;
      console.warn('Order D1 insert quota fallback — continuing to dispatch notifications:', insertErr);
      orderId = Math.floor(Date.now() / 1000) % 1000000;
    }
    const createdAt = new Date();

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
