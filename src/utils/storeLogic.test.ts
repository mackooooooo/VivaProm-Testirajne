import test from 'node:test';
import assert from 'node:assert/strict';
import type { Product } from '../types/store';
import {
  calculateCartSummary,
  formatMkdAmount,
  formatProductPrice,
  getBusinessOpenStatus,
  validateOrderCustomer,
  validateQuoteForm,
} from './storeLogic';
import {
  buildGmailComposeUrl,
  buildMailtoUrl,
  formatQuoteEmailContent,
} from '../services/orderEmailService';

const SAMPLE_FOUNTAIN: Product = {
  id: 1,
  sifra: '4840',
  slika_kod: '4840',
  image_filename: '4840.webp',
  naziv_mk: 'БЕТОНСКА ЧЕШМА (СИВА)',
  naz_mat_original: 'BETONSKA ^E[MA (SIVA)',
  prodcenad: 3700,
  kategorija: 'Наши производи',
  podkategorija: 'Бетонска галантерија',
  pod_podkategorija: 'Бетонски чешми',
  data_flag: '',
  aktiven: 1,
};

const SAMPLE_FITTING: Product = {
  id: 2,
  sifra: '00-110',
  slika_kod: '00-110',
  image_filename: '00-110.webp',
  naziv_mk: 'МУФ Ф-75 ПЕШТАН',
  naz_mat_original: 'MUF F-75 PE[TAN',
  prodcenad: 140,
  kategorija: 'Железарија',
  podkategorija: 'Водовод, канализација и пумпи',
  pod_podkategorija: 'Цевки и фитинг (ППР, ПВЦ, полиетилен, бакар)',
  data_flag: '',
  aktiven: 1,
};

test('MKD currency formatting handles whole, fractional, and zero prices', () => {
  assert.equal(formatMkdAmount(3700), '3.700 ден.');
  assert.equal(formatMkdAmount(140), '140 ден.');
  assert.equal(formatProductPrice(3700), '3.700 ден.');
  assert.equal(formatProductPrice(0), 'По договор');
});

test('calculateCartSummary accurately totals mixed MKD items', () => {
  const summary = calculateCartSummary([
    { product: SAMPLE_FOUNTAIN, quantity: 2 },
    { product: SAMPLE_FITTING, quantity: 5 },
  ]);

  assert.equal(summary.lineItemCount, 2);
  assert.equal(summary.totalUnits, 7);
  assert.equal(summary.subtotalMkd, 3700 * 2 + 140 * 5);
});

test('getBusinessOpenStatus computes Europe/Skopje open and closed windows accurately', () => {
  const monOpen = getBusinessOpenStatus(new Date('2026-12-07T09:30:00Z'));
  assert.equal(monOpen.isOpen, true);
  assert.equal(monOpen.label, 'Отворено сега');

  const monClosed = getBusinessOpenStatus(new Date('2026-12-07T17:15:00Z'));
  assert.equal(monClosed.isOpen, false);

  const satOpen = getBusinessOpenStatus(new Date('2026-12-12T10:00:00Z'));
  assert.equal(satOpen.isOpen, true);

  const satClosed = getBusinessOpenStatus(new Date('2026-12-12T13:00:00Z'));
  assert.equal(satClosed.isOpen, false);

  const sunClosed = getBusinessOpenStatus(new Date('2026-12-13T09:00:00Z'));
  assert.equal(sunClosed.isOpen, false);
  assert.match(sunClosed.detail, /понеделник/i);
});

test('form validators reject invalid required fields and accept valid submissions', () => {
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
    email: 'marko@example.com',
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

  const validPhotoOnlyQuote = validateQuoteForm({
    fullName: 'Горан Стојанов',
    phone: '077 791 000',
    materialsList: '',
    hasPhoto: true,
  });
  assert.equal(Object.keys(validPhotoOnlyQuote).length, 0);
});

test('quote email formatting produces structured Cyrillic output and valid URLs', () => {
  const quoteEmail = formatQuoteEmailContent('PN-20261207-9999', {
    fullName: 'Елена Илиева',
    phone: '078 222 333',
    deliveryPlace: 'Гевгелија',
    materialsList: '3 палети бетонски блок 20 см и 20 вреќи цемент',
  });
  assert.match(quoteEmail.subject, /#PN-20261207-9999/);
  assert.match(quoteEmail.body, /Гевгелија/);

  const gmailUrl = buildGmailComposeUrl(
    'vivaprom.naracki@gmail.com',
    quoteEmail.subject,
    quoteEmail.body
  );
  assert.ok(gmailUrl.startsWith('https://mail.google.com/mail/?'));

  const mailto = buildMailtoUrl(
    'vivaprom.naracki@gmail.com',
    quoteEmail.subject,
    quoteEmail.body
  );
  assert.ok(mailto.startsWith('mailto:vivaprom.naracki%40gmail.com?subject='));
});
