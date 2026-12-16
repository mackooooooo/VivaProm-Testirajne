import { dispatchOrderNotifications } from './_shared/notifications';
import {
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
  items?: unknown;
}

interface ProductLookupRow {
  sifra: string;
  naziv_mk: string;
  varijanta_vrednost: string;
  prodcenad: number;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const onRequestPost: PagesFunction<Env> = async (context) => {
  try {
    const body = (await context.request.json().catch(() => null)) as CreateOrderBody | null;
    if (!body || typeof body !== 'object') {
      return errorResponse('Невалидно барање (очекуван JSON).', 400);
    }

    const customer_name =
      typeof body.customer_name === 'string' ? body.customer_name.trim() : '';
    const customer_email =
      typeof body.customer_email === 'string' ? body.customer_email.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const address = typeof body.address === 'string' ? body.address.trim() : '';
    const note = typeof body.note === 'string' ? body.note.trim() : '';

    if (customer_name.length < 2) {
      return errorResponse('Внесете ваше име и презиме.', 400);
    }
    const phoneDigits = phone.replace(/[^\d]/g, '');
    if (phoneDigits.length < 7) {
      return errorResponse('Внесете валиден телефонски број.', 400);
    }
    if (!EMAIL_REGEX.test(customer_email)) {
      return errorResponse('Внесете валидна е-пошта за потврда на нарачката.', 400);
    }
    if (address.length < 2) {
      return errorResponse('Внесете адреса или начин на преземање.', 400);
    }

    if (!Array.isArray(body.items) || body.items.length === 0) {
      return errorResponse('Кошничката е празна.', 400);
    }

    const rawSanitized: OrderItemPayload[] = [];
    for (const rawItem of body.items) {
      if (!rawItem || typeof rawItem !== 'object') {
        return errorResponse('Невалиден артикл во нарачката.', 400);
      }
      const item = rawItem as Record<string, unknown>;
      const sifra = typeof item.sifra === 'string' ? item.sifra.trim() : '';
      const naziv_mk = typeof item.naziv_mk === 'string' ? item.naziv_mk.trim() : '';
      const varijanta_vrednost =
        typeof item.varijanta_vrednost === 'string' ? item.varijanta_vrednost.trim() : '';
      const qty = Math.floor(Number(item.qty));
      const prodcenad = Number(item.prodcenad);

      if (!sifra || !naziv_mk) {
        return errorResponse('Секој артикл мора да има шифра и назив.', 400);
      }
      if (!Number.isFinite(qty) || qty <= 0 || qty > 99999) {
        return errorResponse('Количината мора да биде позитивен број.', 400);
      }
      if (!Number.isFinite(prodcenad) || prodcenad < 0) {
        return errorResponse('Невалидна цена на артикл.', 400);
      }

      rawSanitized.push({
        sifra,
        naziv_mk,
        varijanta_vrednost,
        qty,
        prodcenad,
      });
    }

    // Look up authoritative prices, names, and dimension variants from D1 `products`
    const uniqueSifras = Array.from(new Set(rawSanitized.map((i) => i.sifra)));
    const placeholders = uniqueSifras.map(() => '?').join(', ');
    const lookupRes = await context.env.DB.prepare(
      `SELECT sifra, naziv_mk, varijanta_vrednost, prodcenad
       FROM products
       WHERE sifra IN (${placeholders})`
    )
      .bind(...uniqueSifras)
      .all<ProductLookupRow>();

    const dbBySifra = new Map<string, ProductLookupRow>();
    for (const row of lookupRes.results ?? []) {
      if (!dbBySifra.has(row.sifra)) {
        dbBySifra.set(row.sifra, row);
      }
    }

    const authoritativeItems: OrderItemPayload[] = rawSanitized.map((item) => {
      const dbRow = dbBySifra.get(item.sifra);
      if (!dbRow) return item;
      return {
        sifra: dbRow.sifra,
        naziv_mk: dbRow.naziv_mk || item.naziv_mk,
        varijanta_vrednost: dbRow.varijanta_vrednost || item.varijanta_vrednost || '',
        qty: item.qty,
        prodcenad: Number(dbRow.prodcenad) || 0,
      };
    });

    // Recalculate grand total authoritatively on the server
    const total_mkd =
      Math.round(
        authoritativeItems.reduce((sum, item) => sum + item.qty * item.prodcenad, 0) *
          100
      ) / 100;

    const items_json = JSON.stringify(authoritativeItems);

    const insertResult = await context.env.DB.prepare(
      `INSERT INTO orders (customer_name, customer_email, phone, address, note, items_json, total_mkd, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Ново')`
    )
      .bind(
        customer_name,
        customer_email,
        phone,
        address,
        note,
        items_json,
        total_mkd
      )
      .run();

    const orderId = Number(insertResult.meta?.last_row_id ?? 0);
    const createdAt = new Date();

    // Send customer confirmation email (vivapromnaracki@gmail.com) + owner instant alert (Telegram) in parallel.
    // Both share the exact same authoritative items, totals, and timestamp.
    const { emailSent, telegramSent } = await dispatchOrderNotifications(context.env, {
      orderId,
      customer_name,
      customer_email,
      phone,
      address,
      note,
      items: authoritativeItems,
      total_mkd,
      createdAt,
    });

    return jsonResponse(
      {
        ok: true,
        orderId,
        total_mkd,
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
