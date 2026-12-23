import { escapeHtml } from '../_security';
import type { Env, OrderItemPayload } from './types';

function formatMkdPlain(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  return `${Math.round(safe).toLocaleString('de-DE')} МКД`;
}

function formatPriceCell(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return 'По договор';
  return formatMkdPlain(amount);
}

function formatLineSubtotal(qty: number, prodcenad: number): string {
  if (!Number.isFinite(prodcenad) || prodcenad <= 0) return 'По договор';
  return formatMkdPlain(qty * prodcenad);
}

function formatGrandTotal(items: OrderItemPayload[], total_mkd: number): string {
  const hasNegotiable = items.some((i) => !Number.isFinite(i.prodcenad) || i.prodcenad <= 0);
  if (hasNegotiable && (!Number.isFinite(total_mkd) || total_mkd <= 0)) {
    return 'По договор';
  }
  if (hasNegotiable) {
    return `${formatMkdPlain(total_mkd)} (+ по договор)`;
  }
  return formatMkdPlain(total_mkd);
}

function formatSkopjeDateTime(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Skopje',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return `${get('day')}.${get('month')}.${get('year')}, ${get('hour')}:${get('minute')}`;
  } catch {
    return now.toISOString();
  }
}

function sanitizeHeaderField(value: string): string {
  return String(value ?? '').replace(/[\r\n\x00-\x1F\x7F]+/g, ' ').trim();
}

function getSafeHttpOrigin(siteUrl?: string): string {
  const clean = (siteUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return '';
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return clean;
  } catch {
    return '';
  }
}

function getSafePublicSiteUrl(siteUrl?: string): string {
  const clean = getSafeHttpOrigin(siteUrl);
  if (!clean) return '';
  const lower = clean.toLowerCase();
  // Avoid linking localhost or *.pages.dev in outbound customer emails (triggers Gmail phishing filters).
  if (lower.includes('localhost') || lower.includes('127.0.0.1') || lower.includes('.pages.dev')) {
    return '';
  }
  return clean;
}

export interface OrderNotificationParams {
  orderId: string | number;
  customer_name: string;
  customer_email: string;
  phone: string;
  address: string;
  note: string;
  company_name?: string;
  company_tax_id?: string;
  items: OrderItemPayload[];
  total_mkd: number;
  createdAt?: Date;
}

export function buildOrderTelegramHtml(
  params: OrderNotificationParams,
  siteUrl?: string
): string {
  const dateText = formatSkopjeDateTime(params.createdAt);
  const totalText = formatGrandTotal(params.items, params.total_mkd);
  const lines: string[] = [
    `🛒 <b>НОВА НАРАЧКА #${escapeHtml(params.orderId)} — ВИВА ПРОМ</b>`,
    `📅 ${escapeHtml(dateText)}`,
    ``,
    `👤 <b>Купувач:</b> ${escapeHtml(params.customer_name)}`,
    `📞 <b>Телефон:</b> ${escapeHtml(params.phone)}`,
    `✉️ <b>Е-пошта:</b> ${escapeHtml(params.customer_email)}`,
    `📍 <b>Адреса:</b> ${escapeHtml(params.address)}`,
  ];

  if (params.company_name?.trim()) {
    lines.push(`🏢 <b>Фирма:</b> ${escapeHtml(params.company_name.trim())}`);
  }
  if (params.company_tax_id?.trim()) {
    lines.push(`🧾 <b>ЕДБ / Даночен број:</b> ${escapeHtml(params.company_tax_id.trim())}`);
  }
  if (params.note.trim()) {
    lines.push(`📝 <b>Забелешка:</b> ${escapeHtml(params.note.trim())}`);
  }

  lines.push(``);
  lines.push(`<b>Артикли (${params.items.length}):</b>`);

  params.items.forEach((item, idx) => {
    const lineSubtotal = formatLineSubtotal(item.qty, item.prodcenad);
    const dimText = item.varijanta_vrednost?.trim()
      ? ` [${escapeHtml(item.varijanta_vrednost.trim())}]`
      : '';
    lines.push(
      `${idx + 1}. <code>Шифра: ${escapeHtml(item.sifra)}</code> — ${escapeHtml(item.naziv_mk)}${dimText}\n` +
        `   ${item.qty} × ${escapeHtml(formatPriceCell(item.prodcenad))} = <b>${escapeHtml(lineSubtotal)}</b>`
    );
  });

  lines.push(``);
  lines.push(`💰 <b>ВКУПНО: ${escapeHtml(totalText)}</b>`);

  const cleanSite = getSafeHttpOrigin(siteUrl);
  if (cleanSite) {
    lines.push(`🔗 <a href="${escapeHtml(`${cleanSite}/admin`)}">Отвори во Админ Панел</a>`);
  }

  return lines.join('\n');
}

export function buildOrderConfirmationEmailText(
  params: OrderNotificationParams,
  siteUrl?: string
): string {
  const dateText = formatSkopjeDateTime(params.createdAt);
  const totalText = formatGrandTotal(params.items, params.total_mkd);
  const publicSite = getSafePublicSiteUrl(siteUrl);

  const lines: string[] = [
    `ПОТВРДА ЗА НАРАЧКА #${params.orderId} — ВИВА ПРОМ`,
    `Датум: ${dateText}`,
    ``,
    `Почитуван/а ${params.customer_name}, ви благодариме за нарачката!`,
    `Нашиот тим ќе ве контактира телефонски во најкраток рок за потврда на терминот за испорака или преземање.`,
    ``,
    `Купувач: ${params.customer_name}`,
    `Телефон: ${params.phone}`,
    `Е-пошта: ${params.customer_email}`,
    `Адреса: ${params.address}`,
  ];

  if (params.note.trim()) {
    lines.push(`Забелешка: ${params.note.trim()}`);
  }

  lines.push(``);
  lines.push(`Артикли (${params.items.length}):`);

  params.items.forEach((item, idx) => {
    const dimText = item.varijanta_vrednost?.trim() ? ` [${item.varijanta_vrednost.trim()}]` : '';
    const lineSubtotal = formatLineSubtotal(item.qty, item.prodcenad);
    lines.push(
      `${idx + 1}. Шифра: ${item.sifra} — ${item.naziv_mk}${dimText}\n` +
        `   ${item.qty} × ${formatPriceCell(item.prodcenad)} = ${lineSubtotal}`
    );
  });

  lines.push(``);
  lines.push(`ВКУПНО: ${totalText}`);
  lines.push(``);
  lines.push(`ВИВА ПРОМ · ул. Сава Ковачевиќ 1/1 (Јане Сандански), Јосифово 2460, Валандово`);
  lines.push(`Телефон: +389 77 791 000 / Магацин: 034 386 830 · Е-пошта: vivapromnaracki@gmail.com`);
  if (publicSite) {
    lines.push(publicSite);
  }

  return lines.join('\n');
}

export function buildOrderConfirmationEmailHtml(
  params: OrderNotificationParams,
  siteUrl?: string
): string {
  const dateText = formatSkopjeDateTime(params.createdAt);
  const totalText = formatGrandTotal(params.items, params.total_mkd);
  const itemRowsHtml = params.items
    .map((item, idx) => {
      const lineSubtotal = formatLineSubtotal(item.qty, item.prodcenad);
      const dimLine = item.varijanta_vrednost?.trim()
        ? `<div style="margin-top:2px;font-size:12px;color:#475569;">Димензија / Варијанта: <strong>${escapeHtml(item.varijanta_vrednost.trim())}</strong></div>`
        : '';
      return `
        <tr>
          <td style="padding:9px 8px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#475569;text-align:center;white-space:nowrap;">${idx + 1}.</td>
          <td style="padding:9px 8px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-size:13px;font-weight:700;color:#1e293b;white-space:nowrap;">${escapeHtml(item.sifra)}</td>
          <td style="padding:9px 8px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#0f172a;">
            <div style="font-weight:600;">${escapeHtml(item.naziv_mk)}</div>
            ${dimLine}
          </td>
          <td style="padding:9px 8px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#334155;text-align:right;white-space:nowrap;">${item.qty}</td>
          <td style="padding:9px 8px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#475569;text-align:right;white-space:nowrap;">${escapeHtml(formatPriceCell(item.prodcenad))}</td>
          <td style="padding:9px 8px;border-bottom:1px solid #e2e8f0;font-size:13px;font-weight:700;color:#0f172a;text-align:right;white-space:nowrap;">${escapeHtml(lineSubtotal)}</td>
        </tr>`;
    })
    .join('');

  const companyRow = params.company_name?.trim()
    ? `<tr>
         <td style="padding:4px 8px 4px 0;color:#475569;font-size:13px;vertical-align:top;">Фирма:</td>
         <td style="padding:4px 0;color:#0f172a;font-size:13px;">${escapeHtml(params.company_name.trim())}${
           params.company_tax_id?.trim()
             ? ` (ЕДБ: ${escapeHtml(params.company_tax_id.trim())})`
             : ''
         }</td>
       </tr>`
    : '';

  const noteRow = params.note.trim()
    ? `<tr>
         <td style="padding:4px 8px 4px 0;color:#475569;font-size:13px;vertical-align:top;width:120px;">Забелешка:</td>
         <td style="padding:4px 0;color:#0f172a;font-size:13px;">${escapeHtml(params.note.trim())}</td>
       </tr>`
    : '';

  const publicSite = getSafePublicSiteUrl(siteUrl);
  const siteFooterLine = publicSite ? `<br />Веб-страница: ${escapeHtml(publicSite)}` : '';

  return `<!DOCTYPE html>
<html lang="mk">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Потврда за нарачка #${params.orderId} — ВИВА ПРОМ</title>
</head>
<body style="margin:0;padding:16px;background-color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#0f172a;">
  <div style="max-width:620px;margin:0 auto;border:1px solid #e2e8f0;border-radius:8px;padding:24px;">
    <div style="border-bottom:2px solid #1B365D;padding-bottom:12px;margin-bottom:18px;">
      <div style="font-size:16px;font-weight:700;color:#1B365D;">ВИВА ПРОМ — Потврда за нарачка #${params.orderId}</div>
      <div style="font-size:12px;color:#475569;margin-top:2px;">Градежни материјали, Бетонски производи &amp; Алати · Јосифово, Валандово</div>
    </div>

    <p style="margin:0 0 14px 0;font-size:14px;color:#1e293b;">
      Почитуван/а <strong>${escapeHtml(params.customer_name)}</strong>,<br />
      Ви благодариме за вашата нарачка. Евидентирана е на ${escapeHtml(dateText)} и нашиот тим ќе ве контактира телефонски во најкраток рок за потврда на терминот за испорака или преземање.
    </p>

    <table width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 18px 0;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:10px 14px;">
      <tr>
        <td style="padding:4px 8px 4px 0;color:#475569;font-size:13px;width:120px;">Број на нарачка:</td>
        <td style="padding:4px 0;color:#0f172a;font-size:13px;font-weight:700;">#${params.orderId}</td>
      </tr>
      <tr>
        <td style="padding:4px 8px 4px 0;color:#475569;font-size:13px;">Датум:</td>
        <td style="padding:4px 0;color:#0f172a;font-size:13px;">${escapeHtml(dateText)}</td>
      </tr>
      <tr>
        <td style="padding:4px 8px 4px 0;color:#475569;font-size:13px;">Купувач:</td>
        <td style="padding:4px 0;color:#0f172a;font-size:13px;font-weight:600;">${escapeHtml(params.customer_name)}</td>
      </tr>
      <tr>
        <td style="padding:4px 8px 4px 0;color:#475569;font-size:13px;">Телефон:</td>
        <td style="padding:4px 0;color:#0f172a;font-size:13px;">${escapeHtml(params.phone)}</td>
      </tr>
      <tr>
        <td style="padding:4px 8px 4px 0;color:#475569;font-size:13px;">Е-пошта:</td>
        <td style="padding:4px 0;color:#0f172a;font-size:13px;">${escapeHtml(params.customer_email)}</td>
      </tr>
      <tr>
        <td style="padding:4px 8px 4px 0;color:#475569;font-size:13px;vertical-align:top;">Адреса:</td>
        <td style="padding:4px 0;color:#0f172a;font-size:13px;">${escapeHtml(params.address)}</td>
      </tr>
      ${companyRow}
      ${noteRow}
    </table>

    <div style="font-size:13px;font-weight:700;color:#1B365D;margin-bottom:8px;">
      Нарачани артикли (${params.items.length}):
    </div>
    <table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border:1px solid #e2e8f0;margin-bottom:18px;">
      <thead>
        <tr style="background-color:#f1f5f9;">
          <th align="center" style="padding:8px;font-size:12px;color:#334155;border-bottom:1px solid #e2e8f0;">#</th>
          <th align="left" style="padding:8px;font-size:12px;color:#334155;border-bottom:1px solid #e2e8f0;">Шифра</th>
          <th align="left" style="padding:8px;font-size:12px;color:#334155;border-bottom:1px solid #e2e8f0;">Артикл</th>
          <th align="right" style="padding:8px;font-size:12px;color:#334155;border-bottom:1px solid #e2e8f0;">Кол.</th>
          <th align="right" style="padding:8px;font-size:12px;color:#334155;border-bottom:1px solid #e2e8f0;">Цена</th>
          <th align="right" style="padding:8px;font-size:12px;color:#334155;border-bottom:1px solid #e2e8f0;">Износ</th>
        </tr>
      </thead>
      <tbody>
        ${itemRowsHtml}
      </tbody>
      <tfoot>
        <tr style="background-color:#f8fafc;">
          <td colspan="5" style="padding:10px 8px;text-align:right;font-size:13px;font-weight:700;color:#1B365D;">Вкупно:</td>
          <td style="padding:10px 8px;text-align:right;font-size:15px;font-weight:700;color:#0f172a;white-space:nowrap;">${escapeHtml(totalText)}</td>
        </tr>
      </tfoot>
    </table>

    <div style="border-top:1px solid #e2e8f0;padding-top:12px;font-size:12px;color:#475569;">
      <strong>ВИВА ПРОМ</strong> · ул. Сава Ковачевиќ 1/1 (Јане Сандански), Јосифово 2460, Валандово<br />
      Телефон: +389 77 791 000 / Магацин: 034 386 830 · Пон–Пет 07:00–17:00, Саб 07:00–13:00<br />
      Е-пошта: vivapromnaracki@gmail.com${siteFooterLine}
    </div>
  </div>
</body>
</html>`;
}

async function sendViaGmailWebhook(
  env: Env,
  toEmail: string,
  subject: string,
  html: string,
  text: string
): Promise<boolean> {
  const webhookUrl = env.GMAIL_WEBHOOK_URL?.trim();
  const webhookSecret = env.GMAIL_WEBHOOK_SECRET?.trim();
  if (!webhookUrl || !webhookSecret) {
    return false;
  }

  const safeTo = sanitizeHeaderField(toEmail);
  const safeSubject = sanitizeHeaderField(subject);
  const payload = JSON.stringify({
    secret: webhookSecret,
    to: safeTo,
    fromName: 'ВИВА ПРОМ',
    subject: safeSubject,
    html,
    text,
  });

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'follow',
        body: payload,
        signal: AbortSignal.timeout(10_000),
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        console.error(
          `Gmail mailer webhook HTTP error (attempt ${attempt}):`,
          res.status,
          errBody.slice(0, 300)
        );
        continue;
      }

      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (!data?.ok) {
        console.error(
          `Gmail mailer webhook error (attempt ${attempt}):`,
          data?.error || 'unknown'
        );
        continue;
      }
      return true;
    } catch (err) {
      console.error(`Gmail mailer webhook exception (attempt ${attempt}):`, err);
    }
  }

  return false;
}

async function sendViaResend(
  env: Env,
  toEmail: string,
  subject: string,
  html: string,
  text: string
): Promise<boolean> {
  const apiKey = env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return false;
  }

  const from = sanitizeHeaderField(
    env.EMAIL_FROM?.trim() || 'ВИВА ПРОМ <onboarding@resend.dev>'
  );
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [sanitizeHeaderField(toEmail)],
      subject: sanitizeHeaderField(subject),
      html,
      text,
    }),
    signal: AbortSignal.timeout(10_000),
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
  const text = buildOrderConfirmationEmailText(params, env.SITE_URL);
  const subject = `Потврда за нарачка #${params.orderId} — ВИВА ПРОМ`;

  // 1. Prefer the dedicated Gmail Apps Script mailer (sends directly from vivapromnaracki@gmail.com to ANY customer).
  if (env.GMAIL_WEBHOOK_URL?.trim() && env.GMAIL_WEBHOOK_SECRET?.trim()) {
    return sendViaGmailWebhook(env, toEmail, subject, html, text);
  }

  // 2. Fallback to Resend only when GMAIL_WEBHOOK_URL is not configured.
  if (env.RESEND_API_KEY?.trim()) {
    return sendViaResend(env, toEmail, subject, html, text);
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
    `https://api.telegram.org/bot${botToken}/sendMessage`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(10_000),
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
    console.error('Order email error:', emailRes.reason);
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

  const cleanSite = getSafeHttpOrigin(env.SITE_URL);
  if (cleanSite) {
    lines.push(``);
    lines.push(`🔗 <a href="${escapeHtml(`${cleanSite}/admin`)}">Отвори во Админ Панел</a>`);
  }

  await fetch(
    `https://api.telegram.org/bot${botToken}/sendMessage`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: lines.join('\n'),
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(10_000),
    }
  ).catch(() => null);
}
