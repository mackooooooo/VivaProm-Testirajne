import { useState } from 'react';
import { Check, Plus, ShoppingCart } from 'lucide-react';
import { MEDIA_ASSETS } from '../config/business';
import { PRODUCTS, PROMO_PRODUCT_ID } from '../data/catalog';
import { formatEur, formatMkd } from '../utils/storeLogic';
import { useCart } from '../context/CartContext';
import { SectionEyebrow } from './SectionUI';

export function PromoBanner() {
  const { addItem } = useCart();
  const [imgFailed, setImgFailed] = useState(false);

  const promoProduct = PRODUCTS.find((p) => p.id === PROMO_PRODUCT_ID)!;

  return (
    <section
      id="promocii"
      aria-labelledby="promo-heading"
      className="scroll-mt-20 py-16 lg:py-20 bg-[#0A0908] border-b border-[#262320]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-7">
          <SectionEyebrow label="СПЕЦИЈАЛНА ПОНУДА" />
        </div>

        <div className="rounded-xl overflow-hidden bg-[#141210] border border-[#262320] grid grid-cols-1 lg:grid-cols-12 items-stretch">
          {/* Left: High-Contrast Studio Concrete Mixer Photo */}
          <div className="lg:col-span-6 relative bg-[#0D0B0A] min-h-[280px] sm:min-h-[360px] flex items-center justify-center overflow-hidden">
            {!imgFailed ? (
              <img
                src={MEDIA_ASSETS.promoConcreteMixer}
                alt="Бетон мешалка 180L — Специјална понуда ВИВА ПРОМ"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover object-center"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#24160F] to-[#0A0908] flex items-center justify-center p-8">
                <span className="font-display text-4xl font-bold text-[#F26522]">180 L</span>
              </div>
            )}
            <div className="absolute top-4 left-4 px-3 py-1 rounded bg-[#0A0908]/85 border border-[#262320] font-display text-sm font-bold tracking-wider text-white tabular-nums">
              180 L
            </div>
          </div>

          {/* Right: Offer Details & Working Actions */}
          <div className="lg:col-span-6 p-7 sm:p-10 lg:p-12 flex flex-col justify-center">
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#F26522]">
              ПРОМОЦИЈА
            </span>

            <h2
              id="promo-heading"
              className="mt-2.5 font-display text-3xl sm:text-4xl lg:text-5xl font-bold uppercase tracking-tight text-white leading-none"
            >
              {promoProduct.name}
            </h2>

            <p className="mt-4 text-sm sm:text-base text-[#C8C2BC] leading-relaxed">
              Професионална бетон мешалка со капацитет од 180 литри. Идеална за градежни
              работи и реконструкција. Робустна конструкција, моќен електричен мотор и
              лесна транспортабилност.
            </p>

            <ul className="mt-5 space-y-1.5 text-xs sm:text-sm text-[#9B958F]">
              {promoProduct.specs.slice(0, 3).map((spec) => (
                <li key={spec} className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-[#F26522] shrink-0" aria-hidden="true" />
                  <span>{spec}</span>
                </li>
              ))}
            </ul>

            <div className="mt-7 flex items-baseline gap-4">
              <span className="font-display text-4xl sm:text-5xl font-bold text-[#F26522] tabular-nums">
                {formatEur(promoProduct.priceEur)}
              </span>
              {promoProduct.oldPriceEur && (
                <span className="font-display text-xl sm:text-2xl text-[#9B958F] line-through tabular-nums">
                  {formatEur(promoProduct.oldPriceEur)}
                </span>
              )}
              <span className="text-xs text-[#9B958F] tabular-nums">
                ≈ {formatMkd(promoProduct.priceEur)}
              </span>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => addItem(promoProduct, 1, { openCart: true })}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-md bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] font-display text-sm sm:text-base font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap"
              >
                <ShoppingCart className="w-4 h-4 stroke-[2.4]" aria-hidden="true" />
                <span>Купи сега</span>
              </button>

              <button
                type="button"
                onClick={() => addItem(promoProduct, 1)}
                className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-md bg-[#1B1815] hover:bg-[#231F1C] border border-[#2F2B27] hover:border-[#F26522] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
                <span>Додај во кошничка</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
