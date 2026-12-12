import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Mail,
  MessageCircle,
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
import {
  dispatchOrderEmail,
  type OrderDispatchResult,
} from '../services/orderEmailService';
import {
  formatEur,
  formatMkd,
  validateOrderCustomer,
  type DeliveryMethod,
  type PaymentMethod,
  type ValidationErrors,
} from '../utils/storeLogic';

export function CartDrawer() {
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
  const [errors, setErrors] = useState<
    ValidationErrors<'fullName' | 'phone' | 'email' | 'address'>
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [orderResult, setOrderResult] = useState<OrderDispatchResult | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isDrawerOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDrawer();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [isDrawerOpen, closeDrawer]);

  if (!isDrawerOpen) return null;

  const handleClose = () => {
    closeDrawer();
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) return;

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

    setSubmitting(true);
    try {
      const dispatch = await dispatchOrderEmail(items, {
        fullName,
        phone,
        email,
        address,
        note,
        deliveryMethod,
        paymentMethod,
      });
      setOrderResult(dispatch);
      clearCart();
      setFullName('');
      setPhone('');
      setEmail('');
      setAddress('');
      setNote('');
      setErrors({});
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopySummary = async () => {
    if (!orderResult) return;
    try {
      await navigator.clipboard.writeText(orderResult.plainTextSummary);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleStartNewOrder = () => {
    setOrderResult(null);
    closeDrawer();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cart-drawer-title"
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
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
                  : orderResult
                    ? `Нарачка #${orderResult.reference}`
                    : 'Празна кошничка'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Затвори кошничка"
            className="w-9 h-9 rounded-md bg-[#1B1815] border border-[#262320] hover:border-[#F26522] flex items-center justify-center text-[#C8C2BC] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {orderResult ? (
            /* Confirmation Receipt State */
            <div data-testid="order-confirmation" className="space-y-5">
              <div className="p-6 rounded-xl bg-[#162218] border border-[#2C5E36] text-center">
                <CheckCircle2 className="w-11 h-11 text-[#6EE787] mx-auto mb-3" aria-hidden="true" />
                <h3 className="font-display text-2xl sm:text-3xl font-bold uppercase text-white">
                  ВИ БЛАГОДАРИМЕ ЗА НАРАЧКАТА!
                </h3>
                <p className="mt-1.5 text-sm text-[#D5CFC9] tabular-nums">
                  Број на нарачка:{' '}
                  <span className="font-bold text-[#F26522]">#{orderResult.reference}</span>
                </p>
                <p className="mt-2.5 text-xs text-[#A3D9AD] leading-relaxed">
                  {orderResult.dispatchedViaServer
                    ? `Вашата нарачка е успешно проследена до ${orderResult.recipientEmail}. Ќе ве контактираме телефонски во најкраток рок за потврда на испораката.`
                    : `Нарачката е подготвена и зачувана. За моментално праќање на нашата Gmail адреса (${orderResult.recipientEmail}), искористете ги копчињата подолу.`}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <a
                  href={orderResult.gmailComposeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 py-3 px-4 rounded-md bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] text-xs font-bold uppercase tracking-wider"
                >
                  <Mail className="w-4 h-4" aria-hidden="true" />
                  <span>Отвори во Gmail</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>

                <a
                  href={orderResult.mailtoUrl}
                  className="flex items-center justify-center gap-2 py-3 px-4 rounded-md bg-[#1B1815] hover:bg-[#24201C] border border-[#2F2B27] hover:border-[#F26522] text-white text-xs font-semibold uppercase tracking-wider"
                >
                  <Send className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
                  <span>Е-пошта клиент</span>
                </a>

                <a
                  href={orderResult.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-md bg-[#1B1815] hover:bg-[#24201C] border border-[#2F2B27] text-xs font-semibold text-[#F5F3F0]"
                >
                  <MessageCircle className="w-4 h-4 text-[#6EE787]" aria-hidden="true" />
                  <span>Испрати на WhatsApp</span>
                </a>

                <button
                  type="button"
                  onClick={handleCopySummary}
                  className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-md bg-[#1B1815] hover:bg-[#24201C] border border-[#2F2B27] text-xs font-semibold text-[#F5F3F0] cursor-pointer"
                >
                  <Copy className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
                  <span>{copied ? 'Копирано!' : 'Копирај резиме'}</span>
                </button>
              </div>

              <div className="rounded-lg bg-[#0A0908] border border-[#262320] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9B958F] mb-2">
                  Преглед на нарачката
                </div>
                <pre className="text-xs text-[#C8C2BC] whitespace-pre-wrap font-sans leading-relaxed">
                  {orderResult.plainTextSummary}
                </pre>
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
                Додајте бетонски блокови, градежни материјали, моторни машини или алати од
                каталогот за брза онлајн нарачка.
              </p>
              <a
                href="#katalog"
                onClick={handleClose}
                className="mt-6 inline-flex items-center justify-center px-6 py-3 rounded-md bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] font-display text-sm font-bold uppercase tracking-wider"
              >
                Разгледај каталог
              </a>
            </div>
          ) : (
            /* Active Cart Items + Checkout Form */
            <>
              {/* Itemized List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[#9B958F]">
                    Избрани производи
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
                  const lineTotal = product.priceEur * quantity;
                  return (
                    <div
                      key={product.id}
                      className="p-4 rounded-lg bg-[#141210] border border-[#262320] space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="font-display text-base font-bold uppercase text-white leading-snug">
                            {product.name}
                          </h3>
                          <div className="text-xs text-[#9B958F] mt-0.5 tabular-nums">
                            {formatEur(product.priceEur)} {product.unit}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeItem(product.id)}
                          aria-label={`Отстрани ${product.name}`}
                          className="p-1.5 rounded text-[#9B958F] hover:text-[#F59E8B] hover:bg-[#1B1815] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-3">
                        {/* Stepper + Direct Numeric Input (for bulk e.g. 500 blocks) */}
                        <div className="inline-flex items-center rounded-md bg-[#0A0908] border border-[#262320]">
                          <button
                            type="button"
                            onClick={() => decrementItem(product.id)}
                            aria-label={`Намали количина за ${product.name}`}
                            className="w-8 h-9 flex items-center justify-center text-[#C8C2BC] hover:text-[#F26522] cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <input
                            type="number"
                            min={1}
                            max={99999}
                            value={quantity}
                            aria-label={`Количина за ${product.name}`}
                            onChange={(e) => {
                              const parsed = parseInt(e.target.value, 10);
                              if (!Number.isNaN(parsed) && parsed > 0) {
                                setQuantity(product.id, parsed);
                              }
                            }}
                            className="w-16 h-9 bg-transparent text-center text-sm font-bold text-white tabular-nums outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => incrementItem(product.id)}
                            aria-label={`Зголеми количина за ${product.name}`}
                            className="w-8 h-9 flex items-center justify-center text-[#C8C2BC] hover:text-[#F26522] cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="text-right tabular-nums">
                          <div className="font-display text-lg font-bold text-[#F26522]">
                            {formatEur(lineTotal)}
                          </div>
                          <div className="text-[11px] text-[#9B958F]">
                            ≈ {formatMkd(lineTotal)}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Totals Summary Box */}
              <div className="p-4 rounded-lg bg-[#1B1815] border border-[#F26522]/40 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#9B958F]">
                    Вкупно за плаќање
                  </div>
                  <div className="text-xs text-[#9B958F] mt-0.5 tabular-nums">
                    Курс: 1 € ≈ {BUSINESS_CONFIG.eurToMkdRate} ден.
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <div
                    data-testid="cart-total-eur"
                    className="font-display text-3xl font-bold text-[#F26522] leading-none"
                  >
                    {formatEur(summary.subtotalEur)}
                  </div>
                  <div
                    data-testid="cart-total-mkd"
                    className="text-xs font-medium text-[#D5CFC9] mt-1"
                  >
                    ≈ {formatMkd(summary.subtotalEur)}
                  </div>
                </div>
              </div>

              {/* Checkout Form */}
              <form id="cart-checkout-form" onSubmit={handleSubmitOrder} noValidate className="space-y-4">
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
                      <span className="text-xs font-semibold">Испорака со камион на адреса</span>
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
                      <span className="text-xs font-semibold">Подигнување од магацин (Јосифово)</span>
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
                    htmlFor="cart-email"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[#9B958F] mb-1"
                  >
                    Е-пошта (опционално)
                  </label>
                  <input
                    id="cart-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="vase.ime@gmail.com"
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#0A0908] border border-[#262320] focus:border-[#F26522] text-sm text-white outline-none"
                  />
                  {errors.email && (
                    <p className="mt-1 text-xs text-[#F59E8B]">{errors.email}</p>
                  )}
                </div>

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

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 px-5 rounded-md bg-[#F26522] hover:bg-[#FF7A38] disabled:opacity-60 text-[#0A0908] font-display text-base font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Send className="w-4 h-4 stroke-[2.4]" aria-hidden="true" />
                  <span>
                    {submitting
                      ? 'Се испраќа нарачката...'
                      : `Потврди и испрати нарачка (${formatEur(summary.subtotalEur)})`}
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
