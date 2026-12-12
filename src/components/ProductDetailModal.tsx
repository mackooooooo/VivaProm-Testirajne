import { useEffect, useState } from 'react';
import {
  Check,
  Minus,
  Package,
  Plus,
  ShoppingCart,
  Star,
  Truck,
  X,
} from 'lucide-react';
import { CATEGORY_MAP, type Product } from '../data/catalog';
import { formatEur, formatMkd } from '../utils/storeLogic';
import { useCart } from '../context/CartContext';
import { CategoryIcon } from './CategoryIcon';

interface ProductDetailModalProps {
  product: Product | null;
  onClose: () => void;
  onQuickOrder: (product: Product, quantity: number) => void;
}

export function ProductDetailModal({
  product,
  onClose,
  onQuickOrder,
}: ProductDetailModalProps) {
  const { addItem } = useCart();
  const [quantity, setQuantity] = useState<number>(1);

  useEffect(() => {
    if (product) {
      setQuantity(1);
    }
  }, [product]);

  useEffect(() => {
    if (!product) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [product, onClose]);

  if (!product) return null;

  const catMeta = CATEGORY_MAP[product.category];
  const safeQty = Math.max(1, quantity);
  const totalEur = product.priceEur * safeQty;

  const handleQtyInput = (raw: string) => {
    const parsed = parseInt(raw.replace(/[^\d]/g, ''), 10);
    if (Number.isNaN(parsed)) {
      setQuantity(1);
      return;
    }
    setQuantity(Math.max(1, Math.min(99999, parsed)));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-xl bg-[#141210] border border-[#262320] shadow-2xl">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#262320]">
          <div className="flex items-center gap-2 text-xs text-[#9B958F]">
            <CategoryIcon name={catMeta.icon} className="w-4 h-4 text-[#F26522]" />
            <span>{catMeta.label}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">Шифра: {product.sku}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Затвори детали за производ"
            className="w-8 h-8 rounded-md bg-[#1B1815] border border-[#262320] hover:border-[#F26522] flex items-center justify-center text-[#C8C2BC] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          <div>
            <div className="flex flex-wrap items-center gap-3 mb-2">
              {product.isOwnProduction && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-[#F26522]">
                  <Star className="w-3.5 h-3.5 fill-[#F26522]" aria-hidden="true" />
                  <span>Наше производство — Јосифово</span>
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#82C992]">
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>На залиха</span>
              </span>
            </div>

            <h2
              id="pdp-modal-title"
              className="font-display text-2xl sm:text-3xl font-bold uppercase tracking-tight text-white"
            >
              {product.name}
            </h2>
            <p className="mt-2.5 text-sm text-[#C8C2BC] leading-relaxed">
              {product.description}
            </p>
          </div>

          {/* Price Block */}
          <div className="p-4 rounded-lg bg-[#1B1815] border border-[#262320] flex flex-wrap items-baseline justify-between gap-4">
            <div>
              <div className="flex items-baseline gap-2.5">
                <span className="font-display text-3xl font-bold text-[#F26522] tabular-nums">
                  {formatEur(product.priceEur)}
                </span>
                {product.oldPriceEur && (
                  <span className="text-sm text-[#9B958F] line-through tabular-nums">
                    {formatEur(product.oldPriceEur)}
                  </span>
                )}
              </div>
              <div className="text-xs text-[#9B958F] mt-0.5">
                {product.unit} · приближно {formatMkd(product.priceEur)}
              </div>
            </div>

            {product.palletQty && (
              <div className="flex items-center gap-2 text-xs text-[#F5F3F0] bg-[#141210] px-3 py-2 rounded border border-[#262320]">
                <Package className="w-4 h-4 text-[#F26522] shrink-0" aria-hidden="true" />
                <span>1 палета = {product.palletQty} ед.</span>
              </div>
            )}
          </div>

          {/* Technical Specs */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#9B958F] mb-2.5">
              Карактеристики и пакување
            </h3>
            <ul className="space-y-2 text-sm text-[#D5CFC9]">
              {product.specs.map((spec) => (
                <li key={spec} className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#F26522] mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{spec}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Quantity Picker + Bulk Pallet Shortcuts */}
          <div className="pt-2 border-t border-[#262320]">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <label
                htmlFor="pdp-qty-input"
                className="text-xs font-semibold uppercase tracking-[0.14em] text-[#9B958F]"
              >
                Избери количина ({product.unit})
              </label>
              <div className="flex items-center gap-1.5">
                {product.palletQty ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setQuantity(50)}
                      className="px-2.5 py-1 rounded bg-[#1B1815] border border-[#262320] hover:border-[#F26522] text-xs text-[#F5F3F0] cursor-pointer tabular-nums"
                    >
                      50
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuantity(product.palletQty!)}
                      className="px-2.5 py-1 rounded bg-[#1B1815] border border-[#F26522]/45 hover:border-[#F26522] text-xs text-[#F26522] font-semibold cursor-pointer tabular-nums"
                    >
                      1 палета ({product.palletQty})
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuantity(product.palletQty! * 2)}
                      className="px-2.5 py-1 rounded bg-[#1B1815] border border-[#262320] hover:border-[#F26522] text-xs text-[#F5F3F0] cursor-pointer tabular-nums"
                    >
                      2 палети
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setQuantity(1)}
                      className="px-2.5 py-1 rounded bg-[#1B1815] border border-[#262320] hover:border-[#F26522] text-xs text-[#F5F3F0] cursor-pointer"
                    >
                      1
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuantity(5)}
                      className="px-2.5 py-1 rounded bg-[#1B1815] border border-[#262320] hover:border-[#F26522] text-xs text-[#F5F3F0] cursor-pointer"
                    >
                      5
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuantity(10)}
                      className="px-2.5 py-1 rounded bg-[#1B1815] border border-[#262320] hover:border-[#F26522] text-xs text-[#F5F3F0] cursor-pointer"
                    >
                      10
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="inline-flex items-center rounded-md bg-[#0A0908] border border-[#262320]">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Намали количина"
                  className="w-10 h-11 flex items-center justify-center text-[#C8C2BC] hover:text-[#F26522] cursor-pointer"
                >
                  <Minus className="w-4 h-4" aria-hidden="true" />
                </button>
                <input
                  id="pdp-qty-input"
                  type="number"
                  min={1}
                  max={99999}
                  value={quantity}
                  onChange={(e) => handleQtyInput(e.target.value)}
                  className="w-20 h-11 bg-transparent text-center text-base font-bold text-white tabular-nums outline-none"
                />
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(99999, q + 1))}
                  aria-label="Зголеми количина"
                  className="w-10 h-11 flex items-center justify-center text-[#C8C2BC] hover:text-[#F26522] cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="text-right">
                <div className="text-xs text-[#9B958F]">Вкупно за избраната количина</div>
                <div className="font-display text-2xl font-bold text-white tabular-nums">
                  {formatEur(totalEur)}{' '}
                  <span className="text-xs font-sans font-normal text-[#9B958F]">
                    (≈ {formatMkd(totalEur)})
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Delivery Info Line */}
          <div className="flex items-center gap-2 text-xs text-[#9B958F]">
            <Truck className="w-4 h-4 text-[#F26522] shrink-0" aria-hidden="true" />
            <span>
              Испорака со наш камион во рок од 24h или директно подигнување од Јосифово.
            </span>
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                addItem(product, safeQty);
                onClose();
              }}
              className="w-full py-3.5 px-5 rounded-md bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] font-display text-sm font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <ShoppingCart className="w-4 h-4 stroke-[2.4]" aria-hidden="true" />
              <span>Додај во кошничка</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onQuickOrder(product, safeQty);
              }}
              className="w-full py-3.5 px-5 rounded-md bg-[#1B1815] hover:bg-[#24201C] border border-[#2F2B27] hover:border-[#F26522] text-white font-display text-sm font-semibold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>Брза нарачка веднаш</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
