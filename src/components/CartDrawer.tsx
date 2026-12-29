import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Mail,
  Minus,
  Phone,
  Plus,
  Send,
  ShoppingCart,
  Trash2,
  Truck,
  Warehouse,
  X,
} from 'lucide-react';
import { BUSINESS_CONFIG } from '../config/business';
import { useCart } from '../context/CartContext';
import { submitOrder } from '../services/api';
import type { OrderItem } from '../types/store';
import {
  formatMkdAmount,
  formatProductPrice,
  getEffectiveDeliveryAddress,
  validateOrderCustomer,
  type DeliveryMethod,
  type PaymentMethod,
  type ValidationErrors,
} from '../utils/storeLogic';
import { ProductImage } from './ProductImage';

interface SubmittedReceipt {
  orderId: number;
  totalMkd: number;
  customerName: string;
  customerEmail: string;
  phone: string;
  address: string;
  note: string;
  items: OrderItem[];
  emailSent: boolean;
}

interface CartDrawerProps {
  onNavigateStore?: () => void;
  onRequestQuoteWithText?: (text: string) => void;
}

export function CartDrawer({
  onNavigateStore,
  onRequestQuoteWithText,
}: CartDrawerProps = {}) {
  const {
    items,
    summary,
    isDrawerOpen,
    closeDrawer,
    setQuantity,
    incrementItem,
    decrementItem,
    removeItem,
    clearCart,
  } = useCart();

  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>('delivery');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash-on-delivery');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [errors, setErrors] = useState<
    ValidationErrors<'fullName' | 'phone' | 'email' | 'address'>
  >({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<SubmittedReceipt | null>(null);

  useEffect(() => {
    if (!isDrawerOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDrawer();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [isDrawerOpen, closeDrawer]);

  if (!isDrawerOpen) return null;

  const effectiveAddress = getEffectiveDeliveryAddress({
    fullName,
    phone,
    email,
    address,
    note,
    deliveryMethod,
    paymentMethod,
  });

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) return;

    setSubmitError(null);
    const nextErrors = validateOrderCustomer({
      fullName,
      phone,
      email,
      address,
      note,
      deliveryMethod,
      paymentMethod,
    });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const paymentText =
      paymentMethod === 'invoice'
        ? 'Плаќање: Фактура (за фирми)'
        : 'Плаќање: Готовина при испорака';
    const combinedNote = [paymentText, note.trim()].filter(Boolean).join(' | ');

    const orderItems: OrderItem[] = items.map(({ product, quantity }) => ({
      sifra: product.sifra,
      naziv_mk: product.naziv_mk,
      varijanta_vrednost: product.varijanta_vrednost || '',
      qty: quantity,
      prodcenad: Number(product.prodcenad) || 0,
    }));

    setSubmitting(true);
    try {
      const response = await submitOrder({
        customer_name: fullName.trim(),
        customer_email: email.trim(),
        phone: phone.trim(),
        address: effectiveAddress,
        note: combinedNote,
        delivery_method: deliveryMethod,
        payment_method: paymentMethod,
        website_url: honeypot,
        items: orderItems,
      });

      setReceipt({
        orderId: response.orderId,
        totalMkd: response.total_mkd,
        customerName: fullName.trim(),
        customerEmail: email.trim(),
        phone: phone.trim(),
        address: effectiveAddress,
        note: combinedNote,
        items:
          Array.isArray(response.items) && response.items.length > 0
            ? response.items
            : orderItems,
        emailSent: Boolean(response.emailSent),
      });
      clearCart();
      setFullName('');
      setPhone('');
      setEmail('');
      setAddress('');
      setNote('');
      setErrors({});
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Настана грешка при испраќање на нарачката.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartNewOrder = () => {
    setReceipt(null);
    closeDrawer();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cart-drawer-title"
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeDrawer();
      }}
    >
      <div className="w-full max-w-xl h-full bg-[#110F0D] border-l border-[#262320] flex flex-col shadow-2xl">
        {/* Drawer Header */}
        <div className="px-6 py-4 border-b border-[#262320] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-lg bg-[#F26522]/15 border border-[#F26522]/40 flex items-center justify-center">
              <ShoppingCart className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="cart-drawer-title"
                className="font-display text-xl font-bold uppercase tracking-wide text-white"
              >
                КОШНИЧКА И НАРАЧКА
              </h2>
              <p className="text-xs text-[#9B958F] tabular-nums">
                {items.length > 0
                  ? `${summary.lineItemCount} ставки · ${summary.totalUnits} единици`
                  : receipt
                    ? `Нарачка #${receipt.orderId}`
                    : 'Празна кошничка'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeDrawer}
            aria-label="Затвори кошничка"
            className="w-9 h-9 rounded-md bg-[#1B1815] border border-[#262320] hover:border-[#F26522] flex items-center justify-center text-[#C8C2BC] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {receipt ? (
            /* Confirmation Receipt State */
            <div data-testid="order-confirmation" className="space-y-5">
              <div className="p-6 rounded-xl bg-[#162218] border border-[#2C5E36] text-center">
                <CheckCircle2
                  className="w-11 h-11 text-[#6EE787] mx-auto mb-3"
                  aria-hidden="true"
                />
                <h3 className="font-display text-2xl sm:text-3xl font-bold uppercase text-white">
                  ВИ БЛАГОДАРИМЕ ЗА НАРАЧКАТА!
                </h3>
                <p className="mt-1.5 text-sm text-[#D5CFC9] tabular-nums">
                  Број на нарачка:{' '}
                  <span
                    data-testid="confirmed-order-id"
                    className="font-bold text-[#F26522]"
                  >
                    #{receipt.orderId}
                  </span>
                </p>
                <p className="mt-2 text-xs text-[#A3D9AD] leading-relaxed">
                  Вашата нарачка е успешно евидентирана во нашиот систем. Нашиот тим ќе
                  ве контактира телефонски во најкраток рок за потврда на испораката.
                </p>
                {receipt.emailSent && (
                  <div className="mt-3 space-y-1">
                    <div
                      data-testid="order-email-sent-badge"
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0F1811] border border-[#2C5E36] text-[11px] font-semibold text-[#6EE787]"
                    >
                      <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Потврда е испратена на {receipt.customerEmail}</span>
                    </div>
                    <p className="text-[11px] text-[#9B958F]">
                      Доколку пораката не е во Inbox, проверете во Spam или Promotions.
                    </p>
                  </div>
                )}
              </div>

              {/* Order Summary Box */}
              <div className="rounded-lg bg-[#141210] border border-[#262320] p-4 space-y-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9B958F]">
                  Резиме на нарачка #{receipt.orderId}
                </div>
                <div className="text-xs text-[#C8C2BC] space-y-1">
                  <div>
                    <span className="text-[#9B958F]">Купувач:</span> {receipt.customerName}
                  </div>
                  <div>
                    <span className="text-[#9B958F]">Телефон:</span> {receipt.phone}
                  </div>
                  <div>
                    <span className="text-[#9B958F]">Е-пошта:</span> {receipt.customerEmail}
                  </div>
                  <div>
                    <span className="text-[#9B958F]">Адреса:</span> {receipt.address}
                  </div>
                </div>
                <div className="border-t border-[#262320] pt-3 space-y-2">
                  {receipt.items.map((item) => (
                    <div
                      key={`${item.sifra}-${item.naziv_mk}`}
                      className="flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-white">
                          {item.naziv_mk}
                          {item.varijanta_vrednost && (
                            <span className="ml-1.5 text-[11px] font-semibold text-[#F26522]">
                              ({item.varijanta_vrednost})
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-[#9B958F]">
                          Шифра: {item.sifra} · {item.qty} ×{' '}
                          {formatProductPrice(item.prodcenad)}
                        </div>
                      </div>
                      <div className="font-semibold text-[#F26522] tabular-nums shrink-0">
                        {item.prodcenad > 0
                          ? formatMkdAmount(item.qty * item.prodcenad)
                          : 'По договор'}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="border-t border-[#262320] pt-3 flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase text-[#9B958F]">
                    Вкупно
                  </span>
                  <span className="font-display text-xl font-bold text-[#F26522] tabular-nums">
                    {formatMkdAmount(receipt.totalMkd)}
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <a
                  href={BUSINESS_CONFIG.primaryPhoneHref}
                  className="flex-1 flex items-center justify-center gap-2 py-3 rounded-md bg-[#1B1815] border border-[#262320] hover:border-[#F26522] text-xs font-semibold text-white tabular-nums"
                >
                  <Phone className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
                  <span>Јави се: {BUSINESS_CONFIG.primaryPhone}</span>
                </a>
                <button
                  type="button"
                  onClick={handleStartNewOrder}
                  className="flex-1 py-3 rounded-md bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] text-xs font-bold uppercase tracking-wider cursor-pointer"
                >
                  Назад кон продавница
                </button>
              </div>
            </div>
          ) : items.length === 0 ? (
            /* Empty Cart State */
            <div className="py-16 text-center">
              <div className="w-16 h-16 rounded-2xl bg-[#1B1815] border border-[#262320] flex items-center justify-center mx-auto mb-4">
                <ShoppingCart className="w-7 h-7 text-[#9B958F]" aria-hidden="true" />
              </div>
              <h3 className="font-display text-2xl font-bold uppercase text-white">
                Вашата кошничка е празна
              </h3>
              <p className="mt-2 text-sm text-[#9B958F] max-w-xs mx-auto">
                Додајте артикли од каталогот за брза онлајн нарачка со инстантна потврда
                на вашата е-пошта.
              </p>
              <button
                type="button"
                data-testid="empty-cart-browse-btn"
                onClick={() => {
                  closeDrawer();
                  onNavigateStore?.();
                }}
                className="mt-6 inline-flex items-center justify-center px-6 py-3 rounded-md bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] font-display text-sm font-bold uppercase tracking-wider cursor-pointer"
              >
                Разгледај каталог
              </button>
            </div>
          ) : (
            /* Active Cart Items + Checkout Form */
            <>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[#9B958F]">
                    Избрани артикли
                  </span>
                  <button
                    type="button"
                    onClick={clearCart}
                    className="text-xs text-[#9B958F] hover:text-[#F59E8B] transition-colors cursor-pointer"
                  >
                    Испразни кошничка
                  </button>
                </div>

                {items.map(({ product, quantity }) => {
                  const lineTotal = (Number(product.prodcenad) || 0) * quantity;
                  return (
                    <div
                      key={product.id}
                      className="p-3.5 rounded-lg bg-[#141210] border border-[#262320] space-y-3"
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-14 h-14 rounded-md overflow-hidden border border-[#262320] shrink-0">
                          <ProductImage
                            slikaKod={product.slika_kod}
                            fallbackSlikaKod={product.fallback_slika_kod}
                            customImageAt={product.custom_image_at}
                            fallbackCustomImageAt={product.fallback_custom_image_at}
                            imageStatus={product.image_status}
                            sifra={product.sifra}
                            alt={product.naziv_mk}
                            kategorija={product.kategorija}
                            compact
                            className="w-full h-full"
                          />
                        </div>

                        <div className="flex-1 min-w-0">
                          <h3 className="font-display text-base font-bold uppercase text-white leading-snug">
                            {product.naziv_mk}
                          </h3>
                          <div className="flex flex-wrap items-center gap-2 mt-0.5">
                            <span className="text-xs font-mono text-[#F26522] tabular-nums">
                              Шифра: {product.sifra}
                            </span>
                            {product.varijanta_vrednost && (
                              <span className="px-1.5 py-0.5 rounded bg-[#1B1815] border border-[#2F2B27] text-[11px] font-semibold text-[#D5CFC9]">
                                {product.varijanta_vrednost}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[#9B958F] mt-0.5 tabular-nums">
                            {formatProductPrice(product.prodcenad)} / ком.
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeItem(product.id)}
                          aria-label={`Отстрани ${product.naziv_mk}`}
                          className="p-1.5 rounded text-[#9B958F] hover:text-[#F59E8B] hover:bg-[#1B1815] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-3">
                        <div className="inline-flex items-center rounded-md bg-[#0A0908] border border-[#262320]">
                          <button
                            type="button"
                            onClick={() => decrementItem(product.id)}
                            aria-label={`Намали количина за ${product.naziv_mk}`}
                            className="w-8 h-9 flex items-center justify-center text-[#C8C2BC] hover:text-[#F26522] cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <input
                            type="number"
                            min={1}
                            max={9999}
                            value={quantity}
                            aria-label={`Количина за ${product.naziv_mk}`}
                            onChange={(e) => {
                              const parsed = parseInt(e.target.value, 10);
                              if (!Number.isNaN(parsed) && parsed > 0) {
                                setQuantity(product.id, Math.min(9999, parsed));
                              }
                            }}
                            className="w-16 h-9 bg-transparent text-center text-sm font-bold text-white tabular-nums outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => incrementItem(product.id)}
                            aria-label={`Зголеми количина за ${product.naziv_mk}`}
                            className="w-8 h-9 flex items-center justify-center text-[#C8C2BC] hover:text-[#F26522] cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="text-right tabular-nums">
                          <div className="font-display text-lg font-bold text-[#F26522]">
                            {product.prodcenad > 0
                              ? formatMkdAmount(lineTotal)
                              : 'По договор'}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Notice if any legacy zero-price ("По договор") item is in cart */}
              {items.some((i) => !i.product.prodcenad || i.product.prodcenad <= 0) && (
                <div className="p-3.5 rounded-lg bg-[#2A1D12] border border-[#F26522]/50 space-y-2 text-xs text-[#F5D3B3]">
                  <p>
                    Во кошничката има артикл со цена „По договор“. За онлајн нарачка отстранете го или испратете барање за понуда.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const quoteItems = items.filter(
                          (i) => !i.product.prodcenad || i.product.prodcenad <= 0
                        );
                        const lines = quoteItems.map(
                          (i) =>
                            `Шифра: ${i.product.sifra} — ${i.product.naziv_mk} × ${i.quantity} ком.`
                        );
                        quoteItems.forEach((i) => removeItem(i.product.id));
                        closeDrawer();
                        onRequestQuoteWithText?.(
                          `Барање за цена и понуда:\n${lines.join('\n')}`
                        );
                      }}
                      className="px-3 py-1.5 rounded bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] font-bold cursor-pointer"
                    >
                      Побарај понуда за овие артикли
                    </button>
                  </div>
                </div>
              )}

              {/* Totals Summary Box */}
              <div className="p-4 rounded-lg bg-[#1B1815] border border-[#F26522]/40 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#9B958F]">
                    Вкупно за плаќање
                  </div>
                  <div className="text-xs text-[#9B958F] mt-0.5 tabular-nums">
                    {summary.lineItemCount} ставки · {summary.totalUnits} единици
                  </div>
                </div>
                <div
                  data-testid="cart-total-mkd"
                  className="font-display text-3xl font-bold text-[#F26522] tabular-nums leading-none"
                >
                  {formatMkdAmount(summary.subtotalMkd)}
                </div>
              </div>

              {/* Checkout Form */}
              <form
                id="cart-checkout-form"
                onSubmit={handleSubmitOrder}
                noValidate
                className="space-y-4"
              >
                <div className="hidden" aria-hidden="true">
                  <label htmlFor="cart-website-url">Website</label>
                  <input
                    id="cart-website-url"
                    name="website_url"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                  />
                </div>
                <div>
                  <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-[#9B958F] mb-2">
                    Начин на преземање
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setDeliveryMethod('delivery')}
                      className={`p-3 rounded-lg border text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                        deliveryMethod === 'delivery'
                          ? 'bg-[#F26522]/15 border-[#F26522] text-white'
                          : 'bg-[#141210] border-[#262320] text-[#9B958F]'
                      }`}
                    >
                      <Truck className="w-4 h-4 text-[#F26522] shrink-0" aria-hidden="true" />
                      <span className="text-xs font-semibold">
                        Испорака со камион на адреса
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeliveryMethod('pickup')}
                      className={`p-3 rounded-lg border text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                        deliveryMethod === 'pickup'
                          ? 'bg-[#F26522]/15 border-[#F26522] text-white'
                          : 'bg-[#141210] border-[#262320] text-[#9B958F]'
                      }`}
                    >
                      <Warehouse className="w-4 h-4 text-[#F26522] shrink-0" aria-hidden="true" />
                      <span className="text-xs font-semibold">
                        Подигнување од магацин (Јосифово)
                      </span>
                    </button>
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-[#9B958F] mb-2">
                    Начин на плаќање
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('cash-on-delivery')}
                      className={`p-3 rounded-lg border text-left text-xs font-semibold transition-colors cursor-pointer ${
                        paymentMethod === 'cash-on-delivery'
                          ? 'bg-[#1B1815] border-[#F26522] text-white'
                          : 'bg-[#141210] border-[#262320] text-[#9B958F]'
                      }`}
                    >
                      Плаќање при испорака (готовина)
                    </button>

                    <button
                      type="button"
                      onClick={() => setPaymentMethod('invoice')}
                      className={`p-3 rounded-lg border text-left text-xs font-semibold transition-colors cursor-pointer ${
                        paymentMethod === 'invoice'
                          ? 'bg-[#1B1815] border-[#F26522] text-white'
                          : 'bg-[#141210] border-[#262320] text-[#9B958F]'
                      }`}
                    >
                      Фактура (за фирми)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="cart-full-name"
                      className="block text-[11px] font-semibold uppercase tracking-wider text-[#9B958F] mb-1"
                    >
                      Име и презиме *
                    </label>
                    <input
                      id="cart-full-name"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="пр. Горан Стојанов"
                      className="w-full px-3.5 py-2.5 rounded-md bg-[#0A0908] border border-[#262320] focus:border-[#F26522] text-sm text-white outline-none"
                    />
                    {errors.fullName && (
                      <p className="mt-1 text-xs text-[#F59E8B]">{errors.fullName}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="cart-phone"
                      className="block text-[11px] font-semibold uppercase tracking-wider text-[#9B958F] mb-1"
                    >
                      Телефон *
                    </label>
                    <input
                      id="cart-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+389 77 791 000"
                      className="w-full px-3.5 py-2.5 rounded-md bg-[#0A0908] border border-[#262320] focus:border-[#F26522] text-sm text-white outline-none"
                    />
                    {errors.phone && (
                      <p className="mt-1 text-xs text-[#F59E8B]">{errors.phone}</p>
                    )}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="cart-email"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[#9B958F] mb-1"
                  >
                    Е-пошта (за потврда на нарачка) *
                  </label>
                  <input
                    id="cart-email"
                    data-testid="cart-email-input"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="пр. vase.ime@gmail.com"
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#0A0908] border border-[#262320] focus:border-[#F26522] text-sm text-white outline-none"
                  />
                  {errors.email && (
                    <p className="mt-1 text-xs text-[#F59E8B]">{errors.email}</p>
                  )}
                </div>

                {deliveryMethod === 'delivery' && (
                  <div>
                    <label
                      htmlFor="cart-address"
                      className="block text-[11px] font-semibold uppercase tracking-wider text-[#9B958F] mb-1"
                    >
                      Адреса / Место за испорака *
                    </label>
                    <input
                      id="cart-address"
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="пр. Валандово / Гевгелија / Струмица и улица"
                      className="w-full px-3.5 py-2.5 rounded-md bg-[#0A0908] border border-[#262320] focus:border-[#F26522] text-sm text-white outline-none"
                    />
                    {errors.address && (
                      <p className="mt-1 text-xs text-[#F59E8B]">{errors.address}</p>
                    )}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="cart-note"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[#9B958F] mb-1"
                  >
                    Дополнителна забелешка (опционално)
                  </label>
                  <textarea
                    id="cart-note"
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Посакуван термин за достава, податоци за фирма/фактура..."
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#0A0908] border border-[#262320] focus:border-[#F26522] text-sm text-white outline-none resize-none"
                  />
                </div>

                {submitError && (
                  <div className="p-3 rounded-md bg-[#241614] border border-[#522D28] text-xs text-[#F59E8B]">
                    {submitError}
                  </div>
                )}

                <button
                  type="submit"
                  data-testid="submit-order-btn"
                  disabled={submitting}
                  className="w-full py-3.5 px-5 rounded-md bg-[#F26522] hover:bg-[#FF7A38] disabled:opacity-60 text-[#0A0908] font-display text-base font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Send className="w-4 h-4 stroke-[2.4]" aria-hidden="true" />
                  <span>
                    {submitting
                      ? 'Се испраќа нарачката...'
                      : `Потврди нарачка (${formatMkdAmount(summary.subtotalMkd)})`}
                  </span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
