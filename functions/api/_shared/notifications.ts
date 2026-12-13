import type { Env, OrderItemPayload } from './types';

function formatMkdPlain(amount: number): string {
  return `${Math.round(amount).toLocaleString('de-DE')} МКД`;
}

export function buildOrderNotificationText(params: {
  orderId: number;
  customer_name: string;
  phone: string;
  address: string;
  note: string;
  items: OrderItemPayload[];
  total_mkd: number;
}): string {
  const lines = [
    `НОВА НАРАЧКА #${params.orderId} — ВИВА ПРОМ`,
    `--------------------------------`,
    `Купувач: ${params.customer_name}`,
    `Телефон: ${params.phone}`,
    `Адреса: ${params.address}`,
  ];
  if (params.note) {
    lines.push(`Забелешка: ${params.note}`);
  }
  lines.push(`--------------------------------`);
  lines.push(`Артикли:`);
  params.items.forEach((item, idx) => {
    const subtotal = item.qty * item.prodcenad;
    lines.push(
      `${idx + 1}. [Шифра: ${item.sifra}] ${item.naziv_mk} — ${item.qty} × ${formatMkdPlain(item.prodcenad)} = ${formatMkdPlain(subtotal)}`
    );
  });
  lines.push(`--------------------------------`);
  lines.push(`ВКУПНО: ${formatMkdPlain(params.total_mkd)}`);
  return lines.join('\n');
}

export async function dispatchOrderNotifications(
  env: Env,
  params: {
    orderId: number;
    customer_name: string;
    phone: string;
    address: string;
    note: string;
    items: OrderItemPayload[];
    total_mkd: number;
  }
): Promise<void> {
  const text = buildOrderNotificationText(params);
  const tasks: Promise<unknown>[] = [];

  if (env.VIBER_BOT_TOKEN && env.VIBER_ADMIN_ID) {
    tasks.push(
      fetch('https://chatapi.viber.com/pa/send_message', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Viber-Auth-Token': env.VIBER_BOT_TOKEN,
        },
        body: JSON.stringify({
          receiver: env.VIBER_ADMIN_ID,
          type: 'text',
          sender: { name: 'ВИВА ПРОМ' },
          text,
        }),
      }).catch(() => null)
    );
  }

  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    tasks.push(
      fetch(
        `https://api.telegram.org/bot${encodeURIComponent(env.TELEGRAM_BOT_TOKEN)}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: env.TELEGRAM_CHAT_ID,
            text,
          }),
        }
      ).catch(() => null)
    );
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

export async function dispatchQuoteNotifications(
  env: Env,
  params: {
    reference: string;
    customer_name: string;
    phone: string;
    email: string;
    delivery_place: string;
    materials_list: string;
    hasPhoto: boolean;
  }
): Promise<void> {
  const lines = [
    `НОВО БАРАЊЕ ЗА ПОНУДА #${params.reference} — ВИВА ПРОМ`,
    `--------------------------------`,
    `Име: ${params.customer_name}`,
    `Телефон: ${params.phone}`,
  ];
  if (params.email) lines.push(`Е-пошта: ${params.email}`);
  if (params.delivery_place) lines.push(`Место за испорака: ${params.delivery_place}`);
  lines.push(`Фотографија од листа: ${params.hasPhoto ? 'ДА (достапна во /admin)' : 'НЕ'}`);
  if (params.materials_list) {
    lines.push(`--------------------------------`);
    lines.push(`Материјали:\n${params.materials_list}`);
  }
  const text = lines.join('\n');

  const tasks: Promise<unknown>[] = [];

  if (env.VIBER_BOT_TOKEN && env.VIBER_ADMIN_ID) {
    tasks.push(
      fetch('https://chatapi.viber.com/pa/send_message', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Viber-Auth-Token': env.VIBER_BOT_TOKEN,
        },
        body: JSON.stringify({
          receiver: env.VIBER_ADMIN_ID,
          type: 'text',
          sender: { name: 'ВИВА ПРОМ' },
          text,
        }),
      }).catch(() => null)
    );
  }

  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    tasks.push(
      fetch(
        `https://api.telegram.org/bot${encodeURIComponent(env.TELEGRAM_BOT_TOKEN)}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: env.TELEGRAM_CHAT_ID,
            text,
          }),
        }
      ).catch(() => null)
    );
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}
