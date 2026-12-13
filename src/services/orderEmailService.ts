import { BUSINESS_CONFIG } from '../config/business';
import { generateOrderReference, type QuoteFormInput } from '../utils/storeLogic';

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

export function buildGmailComposeUrl(
  to: string,
  subject: string,
  body: string
): string {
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

  const materialsText = quote.materialsList.trim()
    ? quote.materialsList.trim()
    : quote.hasPhoto
      ? '(Прикачена е фотографија од напишана листа на материјали)'
      : '';

  const body = [
    `БАРАЊЕ ЗА ПОНУДА НА МАТЕРИЈАЛИ — ${BUSINESS_CONFIG.brandName}`,
    `Референца: #${reference}`,
    `Датум и време: ${dateText}`,
    `--------------------------------------------------`,
    `Име и презиме: ${quote.fullName.trim()}`,
    `Телефон: ${quote.phone.trim()}`,
    quote.email?.trim() ? `Е-пошта: ${quote.email.trim()}` : null,
    quote.deliveryPlace?.trim()
      ? `Место за испорака: ${quote.deliveryPlace.trim()}`
      : null,
    quote.hasPhoto ? `Фотографија од листа: Прикачена во системот` : null,
    `--------------------------------------------------`,
    `ПОТРЕБНИ МАТЕРИЈАЛИ / ПРОИЗВОДИ:`,
    materialsText,
    `==================================================`,
    `Испратено преку контакт-формата на ${BUSINESS_CONFIG.legalName}`,
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, body };
}

export async function dispatchQuoteEmail(
  quote: QuoteFormInput
): Promise<OrderDispatchResult> {
  const now = new Date();
  const reference = generateOrderReference('PN', now);
  const recipientEmail = BUSINESS_CONFIG.orderEmail;
  const { subject, body } = formatQuoteEmailContent(reference, quote, now);

  return {
    reference,
    recipientEmail,
    subject,
    plainTextSummary: body,
    gmailComposeUrl: buildGmailComposeUrl(recipientEmail, subject, body),
    mailtoUrl: buildMailtoUrl(recipientEmail, subject, body),
    whatsappUrl: buildWhatsAppUrl(body),
    dispatchedViaServer: false,
    timestampIso: now.toISOString(),
  };
}
