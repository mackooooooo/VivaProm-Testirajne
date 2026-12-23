import { SECURITY_RESPONSE_HEADERS } from '../_security';

export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  DATA?: R2Bucket;
  IMAGES?: R2Bucket;
  ADMIN_PASSWORD?: string;
  ADMIN_SECRET?: string;
  TURNSTILE_SECRET_KEY?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  OWNER_EMAIL?: string;
  GMAIL_WEBHOOK_URL?: string;
  GMAIL_WEBHOOK_SECRET?: string;
  SITE_URL?: string;
  VIBER_BOT_TOKEN?: string;
  VIBER_ADMIN_ID?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  R2_PUBLIC_URL?: string;
  VITE_R2_PUBLIC_URL?: string;
}

export interface ProductRow {
  id: number;
  parent_sku: string;
  parent_naziv: string;
  ima_varijanti: number;
  broj_varijanti: number;
  varijanta_tip: string;
  varijanta_vrednost: string;
  sifra: string;
  slika_kod: string;
  image_filename: string;
  naziv_mk: string;
  naz_mat_original: string;
  prodcenad: number;
  kategorija: string;
  podkategorija: string;
  pod_podkategorija: string;
  data_flag: string;
  aktiven: number;
  opis_mk: string;
  image_status?: string;
  img_v?: number;
  custom_image_at?: string;
  fallback_slika_kod?: string;
  fallback_custom_image_at?: string;
}

export interface ProductVariant {
  id: number;
  sifra: string;
  slika_kod: string;
  image_filename: string;
  varijanta_vrednost: string;
  naziv_mk: string;
  prodcenad: number;
  opis_mk?: string;
  img_v?: number;
  custom_image_at?: string;
}

export interface GroupedProduct {
  parent_sku: string;
  parent_naziv: string;
  ima_varijanti: number;
  broj_varijanti: number;
  varijanta_tip: string;
  min_price: number;
  max_price: number;
  default_sifra: string;
  default_slika_kod: string;
  primary_slika_kod?: string;
  primary_img_v?: number;
  primary_custom_image_at?: string;
  kategorija: string;
  podkategorija: string;
  pod_podkategorija: string;
  opis_mk?: string;
  variants: ProductVariant[];
}

export interface OrderItemPayload {
  sifra: string;
  naziv_mk: string;
  varijanta_vrednost?: string;
  qty: number;
  prodcenad: number;
}

export interface OrderRow {
  id: string | number;
  customer_name: string;
  customer_email: string;
  phone: string;
  address: string;
  note: string;
  items_json: string;
  total_mkd: number;
  status: string;
  created_at: string;
}

export interface QuoteRow {
  id: string | number;
  reference: string;
  customer_name: string;
  phone: string;
  email: string;
  delivery_place: string;
  materials_list: string;
  photo_key: string;
  photo_data: string;
  status: string;
  created_at: string;
}

export const MAIN_CATEGORY_ORDER = [
  'Наши производи',
  'Алати и машини',
  'Градина и двор',
  'Водовод, канализација и црева',
  'Шрафовска стока и оков',
  'Електроматеријали и осветлување',
  'Бои, лепаци и молерски прибор',
  'Градежни материјали, метали и подови',
  'Бања, санитарија и греење',
  'ХТЗ опрема и скали',
  'Домаќинство и организација',
] as const;

export const ALLOWED_ORDER_STATUSES = [
  'Ново',
  'Во обработка',
  'Испратено',
  'Завршено',
] as const;

export const ALLOWED_QUOTE_STATUSES = [
  'Ново',
  'Одговорено',
  'Завршено',
] as const;

export const ALLOWED_DELIVERY_METHODS = ['delivery', 'pickup'] as const;

export const ALLOWED_PAYMENT_METHODS = ['cash-on-delivery', 'invoice'] as const;

export function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...SECURITY_RESPONSE_HEADERS,
      ...extraHeaders,
    },
  });
}

export function errorResponse(message: string, status = 400): Response {
  return jsonResponse({ ok: false, error: message }, status);
}

/**
 * Natural numeric comparator for dimension values like "1.8M", "2.0M", "Ф-50", "Ф-110", "10x12".
 */
export function sortVariantsNaturally<T extends { varijanta_vrednost: string; prodcenad: number; id: number }>(
  list: T[]
): T[] {
  const collator = new Intl.Collator('mk', { numeric: true, sensitivity: 'base' });
  return [...list].sort((a, b) => {
    const va = a.varijanta_vrednost || '';
    const vb = b.varijanta_vrednost || '';
    if (va && vb) {
      const cmp = collator.compare(va, vb);
      if (cmp !== 0) return cmp;
    }
    if (a.prodcenad !== b.prodcenad) return a.prodcenad - b.prodcenad;
    return a.id - b.id;
  });
}
