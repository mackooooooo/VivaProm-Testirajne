import { BUSINESS_CONFIG } from '../config/business';
import {
  calculateCartSummary,
  formatEur,
  formatMkd,
  generateOrderReference,
  type CartItem,
  type OrderCustomerInput,
  type QuoteFormInput,
} from '../utils/storeLogic';

export interface OrderDispatchResult {
  reference: string;
  recipientEmail: string;
  subject: string;
  plainTextSummary: string;
  gmailComposeUrl: string;
  mailtoUrl: string;
  whatsappUrl: string;
  dispatchedViaServer: boolean;
  timestampIso: string;
}

const ORDER_HISTORY_STORAGE_KEY = 'vivaprom_recent_orders_v1';

export function buildGmailComposeUrl(to: string, subject: string, body: string): string {
  const params = new URLSearchParams({
    view: 'cm',
    fs: '1',
    to,
    su: subject,
    body,
  });
  return `https://mail.google.com/mail/?${params.toString()}`;
}

export function buildMailtoUrl(to: string, subject: string, body: string): string {
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function buildWhatsAppUrl(text: string): string {
  return `https://wa.me/${BUSINESS_CONFIG.whatsappNumber}?text=${encodeURIComponent(text)}`;
}

export function formatOrderEmailContent(
  reference: string,
  items: CartItem[],
  customer: OrderCustomerInput,
  now: Date = new Date()
): { subject: string; body: string } {
  const summary = calculateCartSummary(items);
  const deliveryLabel =
    customer.deliveryMethod === 'delivery'
      ? 'Испорака со камион на адреса'
      : 'Подигнување од магацин (Јосифово)';
  const paymentLabel =
    customer.paymentMethod === 'cash-on-delivery'
      ? 'Плаќање при испорака / подигнување (готовина)'
      : 'Фактура (за фирми)';

  const dateText = now.toLocaleString('mk-MK', {
    timeZone: 'Europe/Skopje',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const itemLines = items
    .filter((i) => i.quantity > 0)
    .map((item, idx) => {
      const lineTotal = item.product.priceEur * item.quantity;
      return `${idx + 1}. ${item.product.name} [${item.product.sku}]\n   Количина: ${item.quantity} (${item.product.unit}) × ${formatEur(item.product.priceEur)} = ${formatEur(lineTotal)}`;
    })
    .join('\n');

  const subject = `Нова нарачка #${reference} — ${customer.fullName.trim()} (${formatEur(summary.subtotalEur)})`;

  const body = [
    `НОВА НАРАЧКА ОД ВЕБ-ПРОДАВНИЦА — ${BUSINESS_CONFIG.brandName}`,
    `Број на нарачка: #${reference}`,
    `Датум и време: ${dateText}`,
    `--------------------------------------------------`,
    `ПОДАТОЦИ ЗА КУПУВАЧ:`,
    `Име и презиме: ${customer.fullName.trim()}`,
    `Телефон: ${customer.phone.trim()}`,
    customer.email?.trim() ? `Е-пошта: ${customer.email.trim()}` : null,
    `Начин на преземање: ${deliveryLabel}`,
    customer.deliveryMethod === 'delivery'
      ? `Адреса / Место за испорака: ${customer.address.trim()}`
      : `Локација за подигнување: ${BUSINESS_CONFIG.address}`,
    `Начин на плаќање: ${paymentLabel}`,
    customer.note?.trim() ? `Забелешка: ${customer.note.trim()}` : null,
    `--------------------------------------------------`,
    `НАРАЧАНИ АРТИКЛИ (${summary.lineItemCount} ставки · ${summary.totalUnits} единици):`,
    itemLines,
    `--------------------------------------------------`,
    `ВКУПНО: ${formatEur(summary.subtotalEur)} (приближно ${formatMkd(summary.subtotalEur)})`,
    `==================================================`,
    `Испратено преку веб-каталогот на ${BUSINESS_CONFIG.legalName}`,
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, body };
}

export function formatQuoteEmailContent(
  reference: string,
  quote: QuoteFormInput,
  now: Date = new Date()
): { subject: string; body: string } {
  const dateText = now.toLocaleString('mk-MK', {
    timeZone: 'Europe/Skopje',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const subject = `Барање за понуда #${reference} — ${quote.fullName.trim()}`;

  const body = [
    `БАРАЊЕ ЗА ПОНУДА НА МАТЕРИЈАЛИ — ${BUSINESS_CONFIG.brandName}`,
    `Референца: #${reference}`,
    `Датум и време: ${dateText}`,
    `--------------------------------------------------`,
    `Име и презиме: ${quote.fullName.trim()}`,
    `Телефон: ${quote.phone.trim()}`,
    quote.email?.trim() ? `Е-пошта: ${quote.email.trim()}` : null,
    quote.deliveryPlace?.trim() ? `Место за испорака: ${quote.deliveryPlace.trim()}` : null,
    `--------------------------------------------------`,
    `ПОТРЕБНИ МАТЕРИЈАЛИ / ПРОИЗВОДИ:`,
    quote.materialsList.trim(),
    `==================================================`,
    `Испратено преку контакт-формата на ${BUSINESS_CONFIG.legalName}`,
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, body };
}

async function tryFormSubmitAjax(
  recipientEmail: string,
  payload: Record<string, string>
): Promise<boolean> {
  if (typeof fetch !== 'function') return false;

  // FormSubmit blocks localhost origins via CORS; use direct Gmail/mailto dispatch locally
  if (
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1')
  ) {
    return false;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 3500);

  try {
    const formData = new FormData();
    for (const [key, value] of Object.entries(payload)) {
      formData.append(key, value);
    }

    const response = await fetch(
      `https://formsubmit.co/ajax/${encodeURIComponent(recipientEmail)}`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
        },
        body: formData,
        signal: controller.signal,
      }
    );

    if (!response.ok) return false;
    const data = (await response.json().catch(() => null)) as
      | { success?: boolean | string }
      | null;
    return data?.success === true || data?.success === 'true';
  } catch {
    return false;
  } finally {
    clearTimeout(timeoutId);
  }
}

function saveToLocalHistory(entry: {
  reference: string;
  type: 'order' | 'quote';
  subject: string;
  timestampIso: string;
}): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const raw = window.localStorage.getItem(ORDER_HISTORY_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown[]) : [];
    const list = Array.isArray(parsed) ? parsed : [];
    const next = [entry, ...list].slice(0, 15);
    window.localStorage.setItem(ORDER_HISTORY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export async function dispatchOrderEmail(
  items: CartItem[],
  customer: OrderCustomerInput
): Promise<OrderDispatchResult> {
  const now = new Date();
  const reference = generateOrderReference('VP', now);
  const recipientEmail = BUSINESS_CONFIG.orderEmail;
  const { subject, body } = formatOrderEmailContent(reference, items, customer, now);
  const summary = calculateCartSummary(items);

  const dispatchedViaServer = await tryFormSubmitAjax(recipientEmail, {
    _subject: subject,
    _template: 'table',
    _captcha: 'false',
    Број_на_нарачка: `#${reference}`,
    Купувач: customer.fullName.trim(),
    Телефон: customer.phone.trim(),
    Е_пошта: customer.email?.trim() || 'Не е внесена',
    Испорака:
      customer.deliveryMethod === 'delivery'
        ? `Камион — ${customer.address.trim()}`
        : 'Подигнување од магацин (Јосифово)',
    Плаќање:
      customer.paymentMethod === 'cash-on-delivery'
        ? 'Готовина при испорака'
        : 'Фактура (за фирми)',
    Вкупно_EUR: formatEur(summary.subtotalEur),
    Вкупно_МКД: formatMkd(summary.subtotalEur),
    Детали_за_нарачката: body,
  });

  const result: OrderDispatchResult = {
    reference,
    recipientEmail,
    subject,
    plainTextSummary: body,
    gmailComposeUrl: buildGmailComposeUrl(recipientEmail, subject, body),
    mailtoUrl: buildMailtoUrl(recipientEmail, subject, body),
    whatsappUrl: buildWhatsAppUrl(body),
    dispatchedViaServer,
    timestampIso: now.toISOString(),
  };

  saveToLocalHistory({
    reference,
    type: 'order',
    subject,
    timestampIso: result.timestampIso,
  });

  return result;
}

export async function dispatchQuoteEmail(quote: QuoteFormInput): Promise<OrderDispatchResult> {
  const now = new Date();
  const reference = generateOrderReference('PN', now);
  const recipientEmail = BUSINESS_CONFIG.orderEmail;
  const { subject, body } = formatQuoteEmailContent(reference, quote, now);

  const dispatchedViaServer = await tryFormSubmitAjax(recipientEmail, {
    _subject: subject,
    _template: 'table',
    _captcha: 'false',
    Референца: `#${reference}`,
    Име: quote.fullName.trim(),
    Телефон: quote.phone.trim(),
    Е_пошта: quote.email?.trim() || 'Не е внесена',
    Место_за_испорака: quote.deliveryPlace?.trim() || 'Не е наведено',
    Потребни_материјали: quote.materialsList.trim(),
  });

  const result: OrderDispatchResult = {
    reference,
    recipientEmail,
    subject,
    plainTextSummary: body,
    gmailComposeUrl: buildGmailComposeUrl(recipientEmail, subject, body),
    mailtoUrl: buildMailtoUrl(recipientEmail, subject, body),
    whatsappUrl: buildWhatsAppUrl(body),
    dispatchedViaServer,
    timestampIso: now.toISOString(),
  };

  saveToLocalHistory({
    reference,
    type: 'quote',
    subject,
    timestampIso: result.timestampIso,
  });

  return result;
}
