import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Mail,
  Minus,
  Plus,
  Send,
  X,
} from 'lucide-react';
import { submitOrder } from '../services/api';
import type { Product } from '../types/store';
import {
  formatMkdAmount,
  formatProductPrice,
  getEffectiveDeliveryAddress,
  validateOrderCustomer,
  type DeliveryMethod,
  type PaymentMethod,
  type ValidationErrors,
} from '../utils/storeLogic';

interface QuickOrderModalProps {
  product: Product | null;
  initialQuantity?: number;
  onClose: () => void;
}

export function QuickOrderModal({
  product,
  initialQuantity = 1,
  onClose,
}: QuickOrderModalProps) {
  const [quantity, setQuantity] = useState(initialQuantity);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>('delivery');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash-on-delivery');
  const [errors, setErrors] = useState<
    ValidationErrors<'fullName' | 'phone' | 'email' | 'address'>
  >({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [orderId, setOrderId] = useState<string | number | null>(null);
  const [confirmedTotal, setConfirmedTotal] = useState<number>(0);
  const [confirmedEmailSent, setConfirmedEmailSent] = useState<boolean>(false);

  useEffect(() => {
    if (product) {
      setQuantity(Math.max(1, initialQuantity));
      setErrors({});
      setSubmitError(null);
      setOrderId(null);
    }
  }, [product, initialQuantity]);

  useEffect(() => {
    if (!product) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [product, onClose]);

  if (!product) return null;

  const safeQty = Math.max(1, quantity);
  const totalMkd = (Number(product.prodcenad) || 0) * safeQty;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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

    const effectiveAddress = getEffectiveDeliveryAddress({
      fullName,
      phone,
      email,
      address,
      note,
      deliveryMethod,
      paymentMethod,
    });
    const paymentText =
      paymentMethod === 'invoice'
        ? 'Плаќање: Фактура (за фирми)'
        : 'Плаќање: Готовина при испорака';
    const combinedNote = [paymentText, note.trim()].filter(Boolean).join(' | ');

    setSubmitting(true);
    try {
      const res = await submitOrder({
        customer_name: fullName.trim(),
        customer_email: email.trim(),
        phone: phone.trim(),
        address: effectiveAddress,
        note: combinedNote,
        delivery_method: deliveryMethod,
        payment_method: paymentMethod,
        website_url: honeypot,
        items: [
          {
            sifra: product.sifra,
            naziv_mk: product.naziv_mk,
            varijanta_vrednost: product.varijanta_vrednost || '',
            qty: safeQty,
            prodcenad: Number(product.prodcenad) || 0,
          },
        ],
      });
      setOrderId(res.orderId);
      setConfirmedTotal(res.total_mkd);
      setConfirmedEmailSent(Boolean(res.emailSent));
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Грешка при испраќање на нарачката.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-order-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-xl bg-[#141210] border border-[#262320] shadow-2xl">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#262320]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#F26522]">
              <span>БРЗА НАРАЧКА</span>
              <span>·</span>
              <span className="font-mono">Шифра: {product.sifra}</span>
            </div>
            <h2
              id="quick-order-title"
              className="font-display text-xl font-bold uppercase text-white truncate"
            >
              {product.naziv_mk}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Затвори брза нарачка"
            className="w-8 h-8 rounded-md bg-[#1B1815] border border-[#262320] hover:border-[#F26522] flex items-center justify-center text-[#C8C2BC] hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6">
          {orderId !== null ? (
            <div className="space-y-5">
              <div className="p-5 rounded-lg bg-[#162218] border border-[#2C5E36] text-center">
                <CheckCircle2
                  className="w-10 h-10 text-[#6EE787] mx-auto mb-2.5"
                  aria-hidden="true"
                />
                <h3 className="font-display text-2xl font-bold uppercase text-white">
                  НАРАЧКАТА Е ПРИМЕНА!
                </h3>
                <p className="text-xs text-[#C8C2BC] mt-1 tabular-nums">
                  Број на нарачка:{' '}
                  <span className="font-bold text-[#F26522]">#{orderId}</span> · Вкупно:{' '}
                  <span className="font-bold text-white">
                    {formatMkdAmount(confirmedTotal)}
                  </span>
                </p>
                <p className="text-xs text-[#A3D9AD] mt-2">
                  Шифра: {product.sifra} · {safeQty} × {product.naziv_mk}
                  {product.varijanta_vrednost ? ` (${product.varijanta_vrednost})` : ''}
                </p>
                {confirmedEmailSent && (
                  <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0F1811] border border-[#2C5E36] text-[11px] font-semibold text-[#6EE787]">
                    <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Потврда е испратена на {email}</span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full py-3 rounded-md bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                Затвори прозорец
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div className="hidden" aria-hidden="true">
                <label htmlFor="qo-website-url">Website</label>
                <input
                  id="qo-website-url"
                  name="website_url"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>
              {/* Quantity & Live Total */}
              <div className="p-4 rounded-lg bg-[#1B1815] border border-[#262320] flex flex-wrap items-center justify-between gap-4">
                <div>
                  <label
                    htmlFor="quick-qty"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[#9B958F] mb-1.5"
                  >
                    Количина ({formatProductPrice(product.prodcenad)})
                  </label>
                  <div className="inline-flex items-center rounded-md bg-[#0A0908] border border-[#262320]">
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      aria-label="Намали количина"
                      className="w-9 h-9 flex items-center justify-center text-[#C8C2BC] hover:text-[#F26522] cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <input
                      id="quick-qty"
                      type="number"
                      min={1}
                      max={9999}
                      value={quantity}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        setQuantity(
                          Number.isNaN(val) ? 1 : Math.max(1, Math.min(9999, val))
                        );
                      }}
                      className="w-20 h-9 bg-transparent text-center text-sm font-bold text-white tabular-nums outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.min(9999, q + 1))}
                      aria-label="Зголеми количина"
                      className="w-9 h-9 flex items-center justify-center text-[#C8C2BC] hover:text-[#F26522] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-[11px] uppercase tracking-wider text-[#9B958F]">
                    Вкупна вредност
                  </div>
                  <div className="font-display text-2xl font-bold text-[#F26522] tabular-nums">
                    {product.prodcenad > 0
                      ? formatMkdAmount(totalMkd)
                      : 'По договор'}
                  </div>
                </div>
              </div>

              {/* Delivery Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDeliveryMethod('delivery')}
                  className={`p-3 rounded-md border text-left text-xs font-semibold transition-colors cursor-pointer ${
                    deliveryMethod === 'delivery'
                      ? 'bg-[#F26522]/15 border-[#F26522] text-white'
                      : 'bg-[#0A0908] border-[#262320] text-[#9B958F]'
                  }`}
                >
                  Испорака со камион на адреса
                </button>
                <button
                  type="button"
                  onClick={() => setDeliveryMethod('pickup')}
                  className={`p-3 rounded-md border text-left text-xs font-semibold transition-colors cursor-pointer ${
                    deliveryMethod === 'pickup'
                      ? 'bg-[#F26522]/15 border-[#F26522] text-white'
                      : 'bg-[#0A0908] border-[#262320] text-[#9B958F]'
                  }`}
                >
                  Подигнување од магацин (Јосифово)
                </button>
              </div>

              {/* Payment Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentMethod('cash-on-delivery')}
                  className={`p-2.5 rounded-md border text-left text-xs font-semibold transition-colors cursor-pointer ${
                    paymentMethod === 'cash-on-delivery'
                      ? 'bg-[#1B1815] border-[#F26522] text-white'
                      : 'bg-[#0A0908] border-[#262320] text-[#9B958F]'
                  }`}
                >
                  Плаќање при испорака (готовина)
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod('invoice')}
                  className={`p-2.5 rounded-md border text-left text-xs font-semibold transition-colors cursor-pointer ${
                    paymentMethod === 'invoice'
                      ? 'bg-[#1B1815] border-[#F26522] text-white'
                      : 'bg-[#0A0908] border-[#262320] text-[#9B958F]'
                  }`}
                >
                  Фактура (за фирми)
                </button>
              </div>

              {/* Customer Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="qo-name"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[#9B958F] mb-1"
                  >
                    Име и презиме *
                  </label>
                  <input
                    id="qo-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="пр. Марко Петровски"
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#0A0908] border border-[#262320] focus:border-[#F26522] text-sm text-white outline-none"
                  />
                  {errors.fullName && (
                    <p className="mt-1 text-xs text-[#F59E8B]">{errors.fullName}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="qo-phone"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[#9B958F] mb-1"
                  >
                    Телефон *
                  </label>
                  <input
                    id="qo-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="077 791 000"
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#0A0908] border border-[#262320] focus:border-[#F26522] text-sm text-white outline-none"
                  />
                  {errors.phone && (
                    <p className="mt-1 text-xs text-[#F59E8B]">{errors.phone}</p>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="qo-email"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-[#9B958F] mb-1"
                >
                  Е-пошта (за потврда на нарачка) *
                </label>
                <input
                  id="qo-email"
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
                    htmlFor="qo-address"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-[#9B958F] mb-1"
                  >
                    Адреса / Место за испорака *
                  </label>
                  <input
                    id="qo-address"
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="пр. Валандово, ул. Маршал Тито бр. 14"
                    className="w-full px-3.5 py-2.5 rounded-md bg-[#0A0908] border border-[#262320] focus:border-[#F26522] text-sm text-white outline-none"
                  />
                  {errors.address && (
                    <p className="mt-1 text-xs text-[#F59E8B]">{errors.address}</p>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="qo-note"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-[#9B958F] mb-1"
                >
                  Забелешка (опционално)
                </label>
                <input
                  id="qo-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Посакуван термин или дополнителни детали"
                  className="w-full px-3.5 py-2.5 rounded-md bg-[#0A0908] border border-[#262320] focus:border-[#F26522] text-sm text-white outline-none"
                />
              </div>

              {submitError && (
                <div className="p-3 rounded-md bg-[#241614] border border-[#522D28] text-xs text-[#F59E8B]">
                  {submitError}
                </div>
              )}

              <div className="pt-1">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 px-5 rounded-md bg-[#F26522] hover:bg-[#FF7A38] disabled:opacity-60 text-[#0A0908] font-display text-sm sm:text-base font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Send className="w-4 h-4 stroke-[2.4]" aria-hidden="true" />
                  <span>
                    {submitting ? 'Се испраќа нарачката...' : 'Испрати нарачка'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
