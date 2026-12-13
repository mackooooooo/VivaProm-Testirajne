import type { Env, OrderItemPayload } from './types';

function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatMkdPlain(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  return `${Math.round(safe).toLocaleString('de-DE')} МКД`;
}

function formatPriceCell(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return 'По договор';
  return formatMkdPlain(amount);
}

function formatSkopjeDateTime(now: Date = new Date()): string {
  try {
    return now.toLocaleString('mk-MK', {
      timeZone: 'Europe/Skopje',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return now.toISOString();
  }
}

export interface OrderNotificationParams {
  orderId: number;
  customer_name: string;
  customer_email: string;
  phone: string;
  address: string;
  note: string;
  items: OrderItemPayload[];
  total_mkd: number;
}

export function buildOrderTelegramHtml(
  params: OrderNotificationParams,
  siteUrl?: string
): string {
  const lines: string[] = [
    `🛒 <b>НОВА НАРАЧКА #${params.orderId} — ВИВА ПРОМ</b>`,
    `📅 ${escapeHtml(formatSkopjeDateTime())}`,
    ``,
    `👤 <b>Купувач:</b> ${escapeHtml(params.customer_name)}`,
    `📞 <b>Телефон:</b> ${escapeHtml(params.phone)}`,
    `✉️ <b>Е-пошта:</b> ${escapeHtml(params.customer_email)}`,
    `📍 <b>Адреса:</b> ${escapeHtml(params.address)}`,
  ];

  if (params.note.trim()) {
    lines.push(`📝 <b>Забелешка:</b> ${escapeHtml(params.note.trim())}`);
  }

  lines.push(``);
  lines.push(`<b>Артикли (${params.items.length}):</b>`);

  params.items.forEach((item, idx) => {
    const subtotal = item.qty * item.prodcenad;
    const dimText = item.varijanta_vrednost?.trim()
      ? ` [${escapeHtml(item.varijanta_vrednost.trim())}]`
      : '';
    lines.push(
      `${idx + 1}. <code>Шифра: ${escapeHtml(item.sifra)}</code> — ${escapeHtml(item.naziv_mk)}${dimText}\n` +
        `   ${item.qty} × ${escapeHtml(formatPriceCell(item.prodcenad))} = <b>${escapeHtml(formatMkdPlain(subtotal))}</b>`
    );
  });

  lines.push(``);
  lines.push(`💰 <b>ВКУПНО: ${escapeHtml(formatMkdPlain(params.total_mkd))}</b>`);

  const cleanSite = (siteUrl || '').trim().replace(/\/+$/, '');
  if (cleanSite) {
    lines.push(`🔗 <a href="${escapeHtml(`${cleanSite}/admin`)}">Отвори во Админ Панел</a>`);
  }

  return lines.join('\n');
}

export function buildOrderConfirmationEmailHtml(
  params: OrderNotificationParams,
  siteUrl?: string
): string {
  const dateText = formatSkopjeDateTime();
  const itemRowsHtml = params.items
    .map((item) => {
      const subtotal = item.qty * item.prodcenad;
      const dimBadge = item.varijanta_vrednost?.trim()
        ? `<div style="margin-top:3px;font-size:12px;color:#475569;">Димензија / Варијанта: <strong>${escapeHtml(item.varijanta_vrednost.trim())}</strong></div>`
        : '';
      return `
        <tr>
          <td style="padding:12px 10px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-size:13px;font-weight:700;color:#1B365D;white-space:nowrap;">
            ${escapeHtml(item.sifra)}
          </td>
          <td style="padding:12px 10px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#0f172a;">
            <div style="font-weight:600;">${escapeHtml(item.naziv_mk)}</div>
            ${dimBadge}
          </td>
          <td style="padding:12px 10px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#334155;text-align:right;white-space:nowrap;">
            ${item.qty}
          </td>
          <td style="padding:12px 10px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#475569;text-align:right;white-space:nowrap;">
            ${escapeHtml(formatPriceCell(item.prodcenad))}
          </td>
          <td style="padding:12px 10px;border-bottom:1px solid #e2e8f0;font-size:13px;font-weight:700;color:#0f172a;text-align:right;white-space:nowrap;">
            ${escapeHtml(formatMkdPlain(subtotal))}
          </td>
        </tr>`;
    })
    .join('');

  const noteRow = params.note.trim()
    ? `<tr>
         <td style="padding:4px 0;color:#64748b;font-size:13px;vertical-align:top;width:130px;">Забелешка:</td>
         <td style="padding:4px 0;color:#0f172a;font-size:13px;">${escapeHtml(params.note.trim())}</td>
       </tr>`
    : '';

  const cleanSite = (siteUrl || 'https://vivaprom.pages.dev').trim().replace(/\/+$/, '');

  return `<!DOCTYPE html>
<html lang="mk">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Потврда за нарачка #${params.orderId} — ВИВА ПРОМ</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f6fa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f6fa;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="640" cellspacing="0" cellpadding="0" style="max-width:640px;width:100%;background-color:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
          <!-- Header -->
          <tr>
            <td style="background-color:#1B365D;padding:26px 28px;border-bottom:4px solid #F26522;">
              <div style="font-size:22px;font-weight:800;letter-spacing:1px;color:#ffffff;">ВИВА ПРОМ</div>
              <div style="font-size:12px;color:#cbd5e1;margin-top:4px;">Градежни материјали, Бетонски производи &amp; Алати · Јосифово, Валандово</div>
            </td>
          </tr>

          <!-- Greeting & Order Number -->
          <tr>
            <td style="padding:28px 28px 18px 28px;">
              <div style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:#ecfdf5;border:1px solid #a7f3d0;color:#047857;font-size:12px;font-weight:700;">
                Нарачката е успешно примена
              </div>
              <h1 style="margin:14px 0 6px 0;font-size:24px;line-height:1.25;color:#1B365D;">
                Потврда за нарачка #${params.orderId}
              </h1>
              <p style="margin:0;font-size:14px;line-height:1.6;color:#475569;">
                Почитуван/а <strong>${escapeHtml(params.customer_name)}</strong>, ви благодариме за довербата! Вашата нарачка е евидентирана на ${escapeHtml(dateText)}. Нашиот тим ќе ве контактира телефонски во најкраток рок за потврда на терминот за испорака или преземање.
              </p>
            </td>
          </tr>

          <!-- Customer Details -->
          <tr>
            <td style="padding:0 28px 20px 28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:14px 16px;">
                <tr>
                  <td style="padding:4px 0;color:#64748b;font-size:13px;width:130px;">Купувач:</td>
                  <td style="padding:4px 0;color:#0f172a;font-size:13px;font-weight:600;">${escapeHtml(params.customer_name)}</td>
                </tr>
                <tr>
                  <td style="padding:4px 0;color:#64748b;font-size:13px;">Телефон:</td>
                  <td style="padding:4px 0;color:#0f172a;font-size:13px;font-weight:600;">${escapeHtml(params.phone)}</td>
                </tr>
                <tr>
                  <td style="padding:4px 0;color:#64748b;font-size:13px;">Е-пошта:</td>
                  <td style="padding:4px 0;color:#0f172a;font-size:13px;">${escapeHtml(params.customer_email)}</td>
                </tr>
                <tr>
                  <td style="padding:4px 0;color:#64748b;font-size:13px;vertical-align:top;">Адреса:</td>
                  <td style="padding:4px 0;color:#0f172a;font-size:13px;">${escapeHtml(params.address)}</td>
                </tr>
                ${noteRow}
              </table>
            </td>
          </tr>

          <!-- Items Table -->
          <tr>
            <td style="padding:0 28px 24px 28px;">
              <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#64748b;margin-bottom:10px;">
                Нарачани артикли
              </div>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
                <thead>
                  <tr style="background-color:#f1f5f9;">
                    <th align="left" style="padding:10px;font-size:11px;text-transform:uppercase;color:#475569;border-bottom:1px solid #e2e8f0;">Шифра</th>
                    <th align="left" style="padding:10px;font-size:11px;text-transform:uppercase;color:#475569;border-bottom:1px solid #e2e8f0;">Артикл</th>
                    <th align="right" style="padding:10px;font-size:11px;text-transform:uppercase;color:#475569;border-bottom:1px solid #e2e8f0;">Кол.</th>
                    <th align="right" style="padding:10px;font-size:11px;text-transform:uppercase;color:#475569;border-bottom:1px solid #e2e8f0;">Цена</th>
                    <th align="right" style="padding:10px;font-size:11px;text-transform:uppercase;color:#475569;border-bottom:1px solid #e2e8f0;">Износ</th>
                  </tr>
                </thead>
                <tbody>
                  ${itemRowsHtml}
                </tbody>
                <tfoot>
                  <tr style="background-color:#fff7ed;">
                    <td colspan="4" style="padding:14px 10px;text-align:right;font-size:13px;font-weight:700;text-transform:uppercase;color:#1B365D;">
                      Вкупно за плаќање:
                    </td>
                    <td style="padding:14px 10px;text-align:right;font-size:18px;font-weight:800;color:#F26522;white-space:nowrap;">
                      ${escapeHtml(formatMkdPlain(params.total_mkd))}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color:#f8fafc;padding:20px 28px;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.6;color:#64748b;">
              <strong style="color:#1B365D;">ВИВА ПРОМ</strong> · ул. Сава Ковачевиќ 1/1 (Јане Сандански), Јосифово 2460, Валандово<br />
              Телефон: <strong>+389 77 791 000</strong> / Магацин: <strong>034 386 830</strong> · Пон–Пет 07:00–17:00, Саб 07:00–13:00<br />
              <a href="${escapeHtml(cleanSite)}" style="color:#2563EB;text-decoration:none;">${escapeHtml(cleanSite)}</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendViaGmailWebhook(
  env: Env,
  toEmail: string,
  subject: string,
  html: string
): Promise<boolean> {
  const webhookUrl = env.GMAIL_WEBHOOK_URL?.trim();
  const webhookSecret = env.GMAIL_WEBHOOK_SECRET?.trim();
  if (!webhookUrl || !webhookSecret) {
    return false;
  }

  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    redirect: 'follow',
    body: JSON.stringify({
      secret: webhookSecret,
      to: toEmail,
      fromName: 'ВИВА ПРОМ',
      subject,
      html,
    }),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    console.error('Gmail mailer webhook HTTP error:', res.status, errBody.slice(0, 300));
    return false;
  }

  const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
  if (!data?.ok) {
    console.error('Gmail mailer webhook error:', data?.error || 'unknown');
    return false;
  }
  return true;
}

async function sendViaResend(
  env: Env,
  toEmail: string,
  subject: string,
  html: string
): Promise<boolean> {
  const apiKey = env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return false;
  }

  const from = env.EMAIL_FROM?.trim() || 'ВИВА ПРОМ <onboarding@resend.dev>';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [toEmail],
      subject,
      html,
    }),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    console.error('Resend email failed:', res.status, errBody);
    return false;
  }
  return true;
}

async function sendCustomerOrderEmail(
  env: Env,
  params: OrderNotificationParams
): Promise<boolean> {
  const toEmail = params.customer_email?.trim();
  if (!toEmail) {
    return false;
  }

  const html = buildOrderConfirmationEmailHtml(params, env.SITE_URL);
  const subject = `Потврда за нарачка #${params.orderId} — ВИВА ПРОМ`;
  const from = env.EMAIL_FROM?.trim() || 'ВИВА ПРОМ <onboarding@resend.dev>';
  const isResendSandbox = from.toLowerCase().includes('@resend.dev');

  // 1. If a verified custom domain is configured in Resend, prefer Resend first.
  if (!isResendSandbox && env.RESEND_API_KEY?.trim()) {
    const sent = await sendViaResend(env, toEmail, subject, html);
    if (sent) return true;
  }

  // 2. Use Gmail Apps Script mailer (sends to ANY customer email address with $0/mo, no domain needed).
  if (env.GMAIL_WEBHOOK_URL?.trim() && env.GMAIL_WEBHOOK_SECRET?.trim()) {
    const sent = await sendViaGmailWebhook(env, toEmail, subject, html);
    if (sent) return true;
  }

  // 3. Fallback to Resend (works for owner testing email in sandbox mode).
  if (env.RESEND_API_KEY?.trim()) {
    return sendViaResend(env, toEmail, subject, html);
  }

  return false;
}

async function sendOwnerOrderTelegram(
  env: Env,
  params: OrderNotificationParams
): Promise<boolean> {
  const botToken = env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = env.TELEGRAM_CHAT_ID?.trim();
  if (!botToken || !chatId) {
    return false;
  }

  const text = buildOrderTelegramHtml(params, env.SITE_URL);
  const res = await fetch(
    `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    }
  );

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    console.error('Telegram order alert failed:', res.status, errBody);
    return false;
  }

  const data = (await res.json().catch(() => null)) as { ok?: boolean } | null;
  return Boolean(data?.ok);
}

export async function dispatchOrderNotifications(
  env: Env,
  params: OrderNotificationParams
): Promise<{ emailSent: boolean; telegramSent: boolean }> {
  const [emailRes, telegramRes] = await Promise.allSettled([
    sendCustomerOrderEmail(env, params),
    sendOwnerOrderTelegram(env, params),
  ]);

  const emailSent = emailRes.status === 'fulfilled' ? emailRes.value : false;
  const telegramSent = telegramRes.status === 'fulfilled' ? telegramRes.value : false;

  if (emailRes.status === 'rejected') {
    console.error('Resend order email error:', emailRes.reason);
  }
  if (telegramRes.status === 'rejected') {
    console.error('Telegram order alert error:', telegramRes.reason);
  }

  return { emailSent, telegramSent };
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
  const botToken = env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = env.TELEGRAM_CHAT_ID?.trim();
  if (!botToken || !chatId) return;

  const lines = [
    `📋 <b>НОВО БАРАЊЕ ЗА ПОНУДА #${escapeHtml(params.reference)} — ВИВА ПРОМ</b>`,
    ``,
    `👤 <b>Име:</b> ${escapeHtml(params.customer_name)}`,
    `📞 <b>Телефон:</b> ${escapeHtml(params.phone)}`,
  ];
  if (params.email) lines.push(`✉️ <b>Е-пошта:</b> ${escapeHtml(params.email)}`);
  if (params.delivery_place) {
    lines.push(`📍 <b>Место за испорака:</b> ${escapeHtml(params.delivery_place)}`);
  }
  lines.push(
    `📷 <b>Фотографија од листа:</b> ${params.hasPhoto ? 'ДА (достапна во /admin)' : 'НЕ'}`
  );
  if (params.materials_list) {
    lines.push(``);
    lines.push(`<b>Материјали:</b>\n${escapeHtml(params.materials_list)}`);
  }

  const cleanSite = (env.SITE_URL || '').trim().replace(/\/+$/, '');
  if (cleanSite) {
    lines.push(``);
    lines.push(`🔗 <a href="${escapeHtml(`${cleanSite}/admin`)}">Отвори во Админ Панел</a>`);
  }

  await fetch(
    `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: lines.join('\n'),
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    }
  ).catch(() => null);
}
