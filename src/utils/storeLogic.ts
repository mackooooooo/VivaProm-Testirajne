import { BUSINESS_CONFIG } from '../config/business';
import type { Product } from '../types/store';

export interface CartItem {
  product: Product;
  quantity: number;
}

export interface CartSummary {
  totalUnits: number;
  lineItemCount: number;
  subtotalMkd: number;
}

export interface BusinessOpenStatus {
  isOpen: boolean;
  label: string;
  detail: string;
  localTimeText: string;
}

export type DeliveryMethod = 'delivery' | 'pickup';
export type PaymentMethod = 'cash-on-delivery' | 'invoice';

export interface OrderCustomerInput {
  fullName: string;
  phone: string;
  email: string;
  address: string;
  note?: string;
  deliveryMethod: DeliveryMethod;
  paymentMethod: PaymentMethod;
}

export interface QuoteFormInput {
  fullName: string;
  phone: string;
  email?: string;
  deliveryPlace?: string;
  materialsList: string;
  hasPhoto?: boolean;
}

export type ValidationErrors<T extends string> = Partial<Record<T, string>>;

/**
 * Formats an MKD price in Macedonian style (e.g. `3.700 ден.`, `140 ден.`).
 */
export function formatMkdAmount(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const rounded = Math.round(safe * 100) / 100;
  const isWhole = Math.abs(rounded - Math.round(rounded)) < 0.001;
  if (isWhole) {
    return `${Math.round(rounded).toLocaleString('de-DE')} ден.`;
  }
  const fixed = rounded.toFixed(2);
  const [intPart, decPart] = fixed.split('.');
  return `${Number(intPart).toLocaleString('de-DE')},${decPart} ден.`;
}

export function formatProductPrice(prodcenad: number): string {
  if (!Number.isFinite(prodcenad) || prodcenad <= 0) {
    return 'По договор';
  }
  return formatMkdAmount(prodcenad);
}

export function formatCount(count: number): string {
  return Math.max(0, Math.round(count)).toLocaleString('de-DE');
}

const CYR_TO_LAT_CLIENT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ѓ: 'gj', е: 'e', ж: 'z', з: 'z',
  ѕ: 'dz', и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj', м: 'm', н: 'n', њ: 'nj',
  о: 'o', п: 'p', р: 'r', с: 's', т: 't', ќ: 'kj', у: 'u', ф: 'f', х: 'h',
  ц: 'c', ч: 'c', џ: 'dz', ш: 's', č: 'c', ć: 'c', š: 's', ž: 'z', đ: 'dj',
};

export function normalizeBilingualSearch(input: string): string {
  const lower = String(input || '').toLowerCase();
  let out = '';
  for (const ch of lower) {
    out += CYR_TO_LAT_CLIENT[ch] ?? ch;
  }
  return out
    .replace(/sh/g, 's')
    .replace(/ch/g, 'c')
    .replace(/zh/g, 'z')
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchesCategorySearch(label: string, query: string): boolean {
  const rawQ = query.trim().toLowerCase();
  if (!rawQ) return true;
  if (label.toLowerCase().includes(rawQ)) return true;
  const normQ = normalizeBilingualSearch(rawQ);
  if (!normQ) return true;
  return normalizeBilingualSearch(label).includes(normQ);
}

export function calculateCartSummary(items: CartItem[]): CartSummary {
  let totalUnits = 0;
  let subtotalMkd = 0;

  for (const item of items) {
    const qty = Math.max(0, Math.floor(item.quantity));
    if (qty <= 0) continue;
    totalUnits += qty;
    subtotalMkd += (Number(item.product.prodcenad) || 0) * qty;
  }

  subtotalMkd = Math.round(subtotalMkd * 100) / 100;

  return {
    totalUnits,
    lineItemCount: items.filter((item) => item.quantity > 0).length,
    subtotalMkd,
  };
}

/**
 * Calculates live open/closed status in Europe/Skopje timezone.
 * Hours: Mon–Fri 07:00–17:00, Sat 07:00–13:00, Sun Closed.
 */
export function getBusinessOpenStatus(date: Date = new Date()): BusinessOpenStatus {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Skopje',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
  const hourRaw = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const hour = hourRaw === 24 ? 0 : hourRaw;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const totalMinutes = hour * 60 + minute;
  const localTimeText = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

  if (weekday === 'Sun') {
    return {
      isOpen: false,
      label: 'Затворено',
      detail: 'Отвораме во понеделник во 07:00',
      localTimeText,
    };
  }

  if (weekday === 'Sat') {
    const openMin = 7 * 60;
    const closeMin = 13 * 60;
    if (totalMinutes >= openMin && totalMinutes < closeMin) {
      return {
        isOpen: true,
        label: 'Отворено сега',
        detail: 'Работиме денес до 13:00',
        localTimeText,
      };
    }
    if (totalMinutes < openMin) {
      return {
        isOpen: false,
        label: 'Затворено',
        detail: 'Отвораме денес во 07:00',
        localTimeText,
      };
    }
    return {
      isOpen: false,
      label: 'Затворено',
      detail: 'Отвораме во понеделник во 07:00',
      localTimeText,
    };
  }

  // Mon–Fri
  const openMin = 7 * 60;
  const closeMin = 17 * 60;
  if (totalMinutes >= openMin && totalMinutes < closeMin) {
    return {
      isOpen: true,
      label: 'Отворено сега',
      detail: 'Работиме денес до 17:00',
      localTimeText,
    };
  }
  if (totalMinutes < openMin) {
    return {
      isOpen: false,
      label: 'Затворено',
      detail: 'Отвораме денес во 07:00',
      localTimeText,
    };
  }
  return {
    isOpen: false,
    label: 'Затворено',
    detail:
      weekday === 'Fri'
        ? 'Отвораме утре (сабота) во 07:00'
        : 'Отвораме утре во 07:00',
    localTimeText,
  };
}

export function generateOrderReference(
  prefix: 'VP' | 'PN' = 'VP',
  now: Date = new Date()
): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `${prefix}-${y}${m}${d}-${rand}`;
}

export function validateOrderCustomer(
  customer: OrderCustomerInput
): ValidationErrors<'fullName' | 'phone' | 'email' | 'address'> {
  const errors: ValidationErrors<'fullName' | 'phone' | 'email' | 'address'> = {};

  if (!customer.fullName.trim() || customer.fullName.trim().length < 2) {
    errors.fullName = 'Внесете ваше име и презиме.';
  }

  const phoneDigits = customer.phone.replace(/[^\d]/g, '');
  if (phoneDigits.length < 8) {
    errors.phone = 'Внесете валиден телефонски број (пр. 077 791 000).';
  }

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!customer.email.trim() || !emailPattern.test(customer.email.trim())) {
    errors.email = 'Внесете валидна е-пошта за потврда на нарачката.';
  }

  if (customer.deliveryMethod === 'delivery' && customer.address.trim().length < 3) {
    errors.address = 'Внесете град/село и адреса за испорака.';
  }

  return errors;
}

export function validateQuoteForm(
  quote: QuoteFormInput
): ValidationErrors<'fullName' | 'phone' | 'email' | 'materialsList'> {
  const errors: ValidationErrors<'fullName' | 'phone' | 'email' | 'materialsList'> = {};

  if (!quote.fullName.trim() || quote.fullName.trim().length < 2) {
    errors.fullName = 'Внесете ваше име.';
  }

  const phoneDigits = quote.phone.replace(/[^\d]/g, '');
  if (phoneDigits.length < 8) {
    errors.phone = 'Внесете валиден телефонски број.';
  }

  if (quote.email && quote.email.trim().length > 0) {
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailPattern.test(quote.email.trim())) {
      errors.email = 'Внесете валидна е-пошта.';
    }
  }

  if (
    !quote.hasPhoto &&
    (!quote.materialsList.trim() || quote.materialsList.trim().length < 5)
  ) {
    errors.materialsList =
      'Опишете ги потребните материјали или прикачете фотографија од напишана листа.';
  }

  return errors;
}

export function getEffectiveDeliveryAddress(customer: OrderCustomerInput): string {
  if (customer.deliveryMethod === 'pickup') {
    return `Подигнување од магацин — ${BUSINESS_CONFIG.address}`;
  }
  return customer.address.trim();
}

/**
 * Resizes and compresses any JPG/PNG/WebP image in the browser using HTML5 Canvas
 * (max 800x800, WebP quality 0.82, adaptive pass if > 650 KB) prior to uploading.
 */
export async function compressImageToWebp(
  file: File,
  maxDimension = 800,
  quality = 0.82,
  maxTargetBytes = 650 * 1024
): Promise<Blob> {
  const imageUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Не може да се прочита сликата.'));
      el.src = imageUrl;
    });

    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;

    const encodeAt = async (
      dim: number,
      q: number,
      mime: 'image/webp' | 'image/jpeg' = 'image/webp'
    ): Promise<Blob | null> => {
      let width = naturalW;
      let height = naturalH;
      if (width > dim || height > dim) {
        if (width >= height) {
          height = Math.round((height * dim) / width);
          width = dim;
        } else {
          width = Math.round((width * dim) / height);
          height = dim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, width);
      canvas.height = Math.max(1, height);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Прелистувачот не поддржува Canvas компресија.');
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, q));
    };

    const passes: Array<{ dim: number; q: number; mime: 'image/webp' | 'image/jpeg' }> = [
      { dim: maxDimension, q: quality, mime: 'image/webp' },
      { dim: maxDimension, q: 0.7, mime: 'image/webp' },
      { dim: Math.min(maxDimension, 640), q: 0.62, mime: 'image/webp' },
      { dim: Math.min(maxDimension, 640), q: 0.72, mime: 'image/jpeg' },
    ];

    let bestBlob: Blob | null = null;
    for (const pass of passes) {
      const candidate = await encodeAt(pass.dim, pass.q, pass.mime);
      if (!candidate) continue;
      if (!bestBlob || candidate.size < bestBlob.size) {
        bestBlob = candidate;
      }
      if (candidate.size <= maxTargetBytes) {
        return candidate;
      }
    }

    if (!bestBlob) {
      throw new Error('Неуспешна конверзија во WebP формат.');
    }
    return bestBlob;
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}
