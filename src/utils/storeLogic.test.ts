import test from 'node:test';
import assert from 'node:assert/strict';
import { PRODUCTS } from '../data/catalog';
import {
  calculateCartSummary,
  eurToMkd,
  filterAndSortProducts,
  formatEur,
  formatMkd,
  getBusinessOpenStatus,
  getCategoryCounts,
  validateOrderCustomer,
  validateQuoteForm,
} from './storeLogic';
import {
  buildGmailComposeUrl,
  buildMailtoUrl,
  formatOrderEmailContent,
  formatQuoteEmailContent,
} from '../services/orderEmailService';

test('catalog contains at least 48 realistic Macedonian products including 10 own-production items', () => {
  assert.ok(PRODUCTS.length >= 48, `Expected >= 48 products, got ${PRODUCTS.length}`);
  const counts = getCategoryCounts(PRODUCTS);
  assert.equal(counts['own-production'], 10);
  assert.equal(counts['motor-machines'], 7);
  assert.equal(counts['power-hand-tools'], 8);
  assert.equal(counts['hardware-fasteners'], 6);
});

test('currency formatting handles whole EUR, fractional EUR, and MKD conversion', () => {
  assert.equal(formatEur(200), '200 €');
  assert.equal(formatEur(0.7), '0.70 €');
  assert.equal(formatEur(9.5), '9.50 €');
  assert.equal(eurToMkd(100), 6150);
  assert.equal(formatMkd(200), '12.300 ден.');
});

test('filterAndSortProducts filters by mode, category, Cyrillic & Latin search, and price sorting', () => {
  const ownProd = filterAndSortProducts(PRODUCTS, {
    storeMode: 'own-production',
    category: 'all',
    searchQuery: '',
    sortBy: 'featured',
  });
  assert.equal(ownProd.length, 10);
  assert.ok(ownProd.every((p) => p.category === 'own-production'));

  const cyrillicSearch = filterAndSortProducts(PRODUCTS, {
    storeMode: 'all',
    category: 'all',
    searchQuery: 'мешалка',
    sortBy: 'featured',
  });
  assert.equal(cyrillicSearch.length, 1);
  assert.equal(cyrillicSearch[0].id, 'vp-mesalka-180');

  const latinSearch = filterAndSortProducts(PRODUCTS, {
    storeMode: 'all',
    category: 'all',
    searchQuery: 'bekaton',
    sortBy: 'featured',
  });
  assert.ok(latinSearch.length >= 1);
  assert.equal(latinSearch[0].id, 'vp-bekaton-6');

  const sortedDesc = filterAndSortProducts(PRODUCTS, {
    storeMode: 'all',
    category: 'own-production',
    searchQuery: '',
    sortBy: 'price-desc',
  });
  assert.equal(sortedDesc[0].id, 'vp-bekaton-6');
  assert.equal(sortedDesc[sortedDesc.length - 1].id, 'vp-blok-12');
});

test('calculateCartSummary accurately totals bulk brick quantities and mixed items', () => {
  const block20 = PRODUCTS.find((p) => p.id === 'vp-blok-20')!;
  const mixer = PRODUCTS.find((p) => p.id === 'vp-mesalka-180')!;

  const summary = calculateCartSummary([
    { product: block20, quantity: 500 },
    { product: mixer, quantity: 1 },
  ]);

  assert.equal(summary.lineItemCount, 2);
  assert.equal(summary.totalUnits, 501);
  assert.equal(summary.subtotalEur, 550);
  assert.equal(summary.subtotalMkd, eurToMkd(550));
});

test('getBusinessOpenStatus computes Europe/Skopje open and closed windows accurately', () => {
  // Monday 10:30 CET (UTC+1 in Dec -> 09:30 UTC)
  const monOpen = getBusinessOpenStatus(new Date('2026-12-07T09:30:00Z'));
  assert.equal(monOpen.isOpen, true);
  assert.equal(monOpen.label, 'Отворено сега');

  // Monday 18:15 CET (17:15 UTC)
  const monClosed = getBusinessOpenStatus(new Date('2026-12-07T17:15:00Z'));
  assert.equal(monClosed.isOpen, false);

  // Saturday 11:00 CET (10:00 UTC)
  const satOpen = getBusinessOpenStatus(new Date('2026-12-12T10:00:00Z'));
  assert.equal(satOpen.isOpen, true);

  // Saturday 14:00 CET (13:00 UTC)
  const satClosed = getBusinessOpenStatus(new Date('2026-12-12T13:00:00Z'));
  assert.equal(satClosed.isOpen, false);

  // Sunday 10:00 CET (09:00 UTC)
  const sunClosed = getBusinessOpenStatus(new Date('2026-12-13T09:00:00Z'));
  assert.equal(sunClosed.isOpen, false);
  assert.match(sunClosed.detail, /понеделник/i);
});

test('form validators reject empty required fields and accept valid submissions', () => {
  const invalidOrder = validateOrderCustomer({
    fullName: '',
    phone: '123',
    email: 'invalid-email',
    address: '',
    deliveryMethod: 'delivery',
    paymentMethod: 'cash-on-delivery',
  });
  assert.ok(invalidOrder.fullName);
  assert.ok(invalidOrder.phone);
  assert.ok(invalidOrder.email);
  assert.ok(invalidOrder.address);

  const validPickup = validateOrderCustomer({
    fullName: 'Марко Петровски',
    phone: '+389 77 123 456',
    email: '',
    address: '',
    deliveryMethod: 'pickup',
    paymentMethod: 'invoice',
  });
  assert.equal(Object.keys(validPickup).length, 0);

  const invalidQuote = validateQuoteForm({
    fullName: '',
    phone: '',
    materialsList: 'hi',
  });
  assert.ok(invalidQuote.fullName);
  assert.ok(invalidQuote.phone);
  assert.ok(invalidQuote.materialsList);
});

test('Gmail order email formatting produces structured Cyrillic receipt and valid compose URLs', () => {
  const block20 = PRODUCTS.find((p) => p.id === 'vp-blok-20')!;
  const { subject, body } = formatOrderEmailContent(
    'VP-20261207-1234',
    [{ product: block20, quantity: 500 }],
    {
      fullName: 'Горан Стојанов',
      phone: '077 555 444',
      address: 'Валандово, ул. Маршал Тито 12',
      deliveryMethod: 'delivery',
      paymentMethod: 'cash-on-delivery',
    },
    new Date('2026-12-07T10:00:00Z')
  );

  assert.match(subject, /#VP-20261207-1234/);
  assert.match(subject, /350 €/);
  assert.match(body, /БЕТОНСКИ БЛОК 20 СМ/);
  assert.match(body, /500/);
  assert.match(body, /21\.525 ден\./);

  const gmailUrl = buildGmailComposeUrl('vivaprom.naracki@gmail.com', subject, body);
  assert.ok(gmailUrl.startsWith('https://mail.google.com/mail/?'));
  assert.ok(gmailUrl.includes('vivaprom.naracki%40gmail.com'));

  const mailto = buildMailtoUrl('vivaprom.naracki@gmail.com', subject, body);
  assert.ok(mailto.startsWith('mailto:vivaprom.naracki%40gmail.com?subject='));

  const quoteEmail = formatQuoteEmailContent('PN-20261207-9999', {
    fullName: 'Елена Илиева',
    phone: '078 222 333',
    deliveryPlace: 'Гевгелија',
    materialsList: '3 палети бетонски блок 20 см и 20 вреќи цемент',
  });
  assert.match(quoteEmail.subject, /#PN-20261207-9999/);
  assert.match(quoteEmail.body, /Гевгелија/);
});
