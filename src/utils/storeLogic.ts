import { BUSINESS_CONFIG } from '../config/business';
import {
  CATEGORY_MAP,
  type CategoryId,
  type Product,
  type SortOption,
  type StoreMode,
} from '../data/catalog';

export interface CartItem {
  product: Product;
  quantity: number;
}

export interface CartSummary {
  totalUnits: number;
  lineItemCount: number;
  subtotalEur: number;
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
  email?: string;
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
}

export type ValidationErrors<T extends string> = Partial<Record<T, string>>;

const STORE_MODE_CATEGORIES: Record<StoreMode, CategoryId[] | null> = {
  all: null,
  'own-production': ['own-production'],
  machines: ['motor-machines', 'power-hand-tools'],
  hardware: ['hardware-fasteners', 'power-hand-tools', 'home-everyday', 'safety-ppe'],
};

/**
 * Formats an EUR value consistently in Macedonian style (e.g. `0.70 €`, `200 €`, `1.250,50 €` -> clean `1.250 €` / `0.70 €`).
 * Preserves exact 2 decimals when fractional, clean integer when whole.
 */
export function formatEur(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const rounded = Math.round(safe * 100) / 100;
  const isWhole = Math.abs(rounded - Math.round(rounded)) < 0.001;
  if (isWhole) {
    return `${Math.round(rounded).toLocaleString('de-DE')} €`;
  }
  const fixed = rounded.toFixed(2);
  const [intPart, decPart] = fixed.split('.');
  const formattedInt = Number(intPart).toLocaleString('de-DE');
  return `${formattedInt}.${decPart} €`;
}

export function eurToMkd(amountEur: number, rate: number = BUSINESS_CONFIG.eurToMkdRate): number {
  const safe = Number.isFinite(amountEur) ? Math.max(0, amountEur) : 0;
  return Math.round(safe * rate);
}

export function formatMkd(amountEur: number, rate: number = BUSINESS_CONFIG.eurToMkdRate): string {
  const mkd = eurToMkd(amountEur, rate);
  return `${mkd.toLocaleString('de-DE')} ден.`;
}

const CYRILLIC_TO_LATIN: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  ѓ: 'gj',
  е: 'e',
  ж: 'zh',
  з: 'z',
  ѕ: 'dz',
  и: 'i',
  ј: 'j',
  к: 'k',
  л: 'l',
  љ: 'lj',
  м: 'm',
  н: 'n',
  њ: 'nj',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  ќ: 'kj',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'c',
  ч: 'ch',
  џ: 'dzh',
  ш: 'sh',
};

export function normalizeSearchText(input: string): string {
  const lower = input.toLowerCase().trim();
  let translit = '';
  for (const ch of lower) {
    translit += CYRILLIC_TO_LATIN[ch] ?? ch;
  }
  return `${lower} ${translit}`;
}

export function filterAndSortProducts(
  products: Product[],
  options: {
    storeMode: StoreMode;
    category: CategoryId;
    searchQuery: string;
    sortBy: SortOption;
  }
): Product[] {
  const { storeMode, category, searchQuery, sortBy } = options;
  const trimmedQuery = searchQuery.trim().toLowerCase();
  const allowedByMode = STORE_MODE_CATEGORIES[storeMode];

  const filtered = products.filter((product) => {
    if (allowedByMode && !allowedByMode.includes(product.category)) {
      return false;
    }

    if (category !== 'all' && product.category !== category) {
      return false;
    }

    if (trimmedQuery.length > 0) {
      const catLabel = CATEGORY_MAP[product.category]?.label ?? '';
      const haystack = normalizeSearchText(
        `${product.name} ${product.description} ${product.unit} ${catLabel} ${product.sku} ${product.specs.join(' ')}`
      );
      const tokens = trimmedQuery.split(/\s+/).filter(Boolean);
      const matchesAll = tokens.every((token) => {
        const normalizedToken = token
          .split('')
          .map((ch) => CYRILLIC_TO_LATIN[ch] ?? ch)
          .join('');
        return haystack.includes(token) || haystack.includes(normalizedToken);
      });
      if (!matchesAll) return false;
    }

    return true;
  });

  const sorted = [...filtered];
  if (sortBy === 'price-asc') {
    sorted.sort((a, b) => a.priceEur - b.priceEur);
  } else if (sortBy === 'price-desc') {
    sorted.sort((a, b) => b.priceEur - a.priceEur);
  } else {
    // Featured sort: own production first, then featured flag, preserving curated catalog order
    sorted.sort((a, b) => {
      const scoreA = (a.isOwnProduction ? 2 : 0) + (a.isFeatured ? 1 : 0);
      const scoreB = (b.isOwnProduction ? 2 : 0) + (b.isFeatured ? 1 : 0);
      return scoreB - scoreA;
    });
  }

  return sorted;
}

export function getCategoryCounts(products: Product[]): Record<CategoryId, number> {
  const counts: Record<CategoryId, number> = {
    all: products.length,
    'own-production': 0,
    'cement-mortar': 0,
    'steel-rebar': 0,
    'wood-lumber': 0,
    'motor-machines': 0,
    'power-hand-tools': 0,
    'hardware-fasteners': 0,
    'paints-facades': 0,
    plumbing: 0,
    electrical: 0,
    garden: 0,
    'home-everyday': 0,
    'safety-ppe': 0,
  };

  for (const product of products) {
    counts[product.category] = (counts[product.category] ?? 0) + 1;
  }

  return counts;
}

export function calculateCartSummary(items: CartItem[]): CartSummary {
  let totalUnits = 0;
  let subtotalEur = 0;

  for (const item of items) {
    const qty = Math.max(0, Math.floor(item.quantity));
    if (qty <= 0) continue;
    totalUnits += qty;
    subtotalEur += item.product.priceEur * qty;
  }

  subtotalEur = Math.round(subtotalEur * 100) / 100;

  return {
    totalUnits,
    lineItemCount: items.filter((item) => item.quantity > 0).length,
    subtotalEur,
    subtotalMkd: eurToMkd(subtotalEur),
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
    detail: weekday === 'Fri' ? 'Отвораме утре (сабота) во 07:00' : 'Отвораме утре во 07:00',
    localTimeText,
  };
}

export function generateOrderReference(prefix: 'VP' | 'PN' = 'VP', now: Date = new Date()): string {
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

  if (customer.email && customer.email.trim().length > 0) {
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailPattern.test(customer.email.trim())) {
      errors.email = 'Внесете валидна е-пошта или оставете го полето празно.';
    }
  }

  if (customer.deliveryMethod === 'delivery' && customer.address.trim().length < 3) {
    errors.address = 'Внесете град/село и адреса за испорака со камион.';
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

  if (!quote.materialsList.trim() || quote.materialsList.trim().length < 5) {
    errors.materialsList = 'Опишете ги потребните материјали или производи.';
  }

  return errors;
}
