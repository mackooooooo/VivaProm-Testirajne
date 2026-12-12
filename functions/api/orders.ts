import { dispatchOrderNotifications } from './_shared/notifications';
import {
  errorResponse,
  jsonResponse,
  type Env,
  type OrderItemPayload,
} from './_shared/types';

interface CreateOrderBody {
  customer_name?: unknown;
  phone?: unknown;
  address?: unknown;
  note?: unknown;
  items?: unknown;
}

export const onRequestPost: PagesFunction<Env> = async (context) => {
  try {
    const body = (await context.request.json().catch(() => null)) as CreateOrderBody | null;
    if (!body || typeof body !== 'object') {
      return errorResponse('Невалидно барање (очекуван JSON).', 400);
    }

    const customer_name =
      typeof body.customer_name === 'string' ? body.customer_name.trim() : '';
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
    if (address.length < 2) {
      return errorResponse('Внесете адреса или начин на преземање.', 400);
    }

    if (!Array.isArray(body.items) || body.items.length === 0) {
      return errorResponse('Кошничката е празна.', 400);
    }

    const sanitizedItems: OrderItemPayload[] = [];
    for (const rawItem of body.items) {
      if (!rawItem || typeof rawItem !== 'object') {
        return errorResponse('Невалиден артикл во нарачката.', 400);
      }
      const item = rawItem as Record<string, unknown>;
      const sifra = typeof item.sifra === 'string' ? item.sifra.trim() : '';
      const naziv_mk = typeof item.naziv_mk === 'string' ? item.naziv_mk.trim() : '';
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

      sanitizedItems.push({ sifra, naziv_mk, qty, prodcenad });
    }

    // Recalculate total server-side from item quantities and prices
    const total_mkd =
      Math.round(
        sanitizedItems.reduce((sum, item) => sum + item.qty * item.prodcenad, 0) * 100
      ) / 100;

    const items_json = JSON.stringify(sanitizedItems);

    const insertResult = await context.env.DB.prepare(
      `INSERT INTO orders (customer_name, phone, address, note, items_json, total_mkd, status)
       VALUES (?, ?, ?, ?, ?, ?, 'Ново')`
    )
      .bind(customer_name, phone, address, note, items_json, total_mkd)
      .run();

    const orderId = Number(insertResult.meta?.last_row_id ?? 0);

    // Fire optional Viber/Telegram notifications without blocking or failing the order
    context.waitUntil(
      dispatchOrderNotifications(context.env, {
        orderId,
        customer_name,
        phone,
        address,
        note,
        items: sanitizedItems,
        total_mkd,
      })
    );

    return jsonResponse(
      {
        ok: true,
        orderId,
        total_mkd,
      },
      201
    );
  } catch (err) {
    console.error('POST /api/orders error:', err);
    return errorResponse('Грешка при зачувување на нарачката.', 500);
  }
};
