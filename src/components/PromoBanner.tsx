import { ArrowRight, Check, Plus, ShoppingCart, Star } from 'lucide-react';
import { MEDIA_ASSETS } from '../config/business';
import { useCart } from '../context/CartContext';
import type { CategorySelection, Product } from '../types/store';
import { formatProductPrice } from '../utils/storeLogic';
import { SectionEyebrow } from './SectionUI';

interface PromoBannerProps {
  featuredProduct: Product | null;
  onSelectCategory: (selection: CategorySelection) => void;
}

export function PromoBanner({
  featuredProduct,
  onSelectCategory,
}: PromoBannerProps) {
  const { addItem } = useCart();

  return (
    <section
      id="promocii"
      aria-labelledby="promo-heading"
      className="scroll-mt-24 py-14 lg:py-18 bg-[#0A0908] border-b border-[#262320]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-6">
          <SectionEyebrow label="ИЗДВОЕНО ОД НАШЕТО ПРОИЗВОДСТВО" />
        </div>

        <div className="rounded-xl overflow-hidden bg-[#141210] border border-[#262320] grid grid-cols-1 lg:grid-cols-12 items-stretch">
          {/* Left Visual */}
          <div className="lg:col-span-5 relative bg-[#0D0B0A] min-h-[240px] sm:min-h-[300px] overflow-hidden">
            <img
              src={MEDIA_ASSETS.catConcreteBlocks}
              alt="Бетонски производи ВИВА ПРОМ — Јосифово"
              loading="lazy"
              className="w-full h-full object-cover object-center opacity-80"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0A0908]/85 via-transparent to-transparent" />
            <div className="absolute top-4 left-4 inline-flex items-center gap-1.5 px-3 py-1 rounded bg-[#F26522] text-[#0A0908] text-xs font-bold uppercase tracking-wider">
              <Star className="w-3.5 h-3.5 fill-[#0A0908]" aria-hidden="true" />
              <span>Наши производи</span>
            </div>
          </div>

          {/* Right Offer Details */}
          <div className="lg:col-span-7 p-6 sm:p-9 lg:p-10 flex flex-col justify-center">
            {featuredProduct ? (
              <>
                <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold uppercase tracking-[0.16em] text-[#F26522]">
                  <span>{featuredProduct.podkategorija}</span>
                  <span>·</span>
                  <span className="font-mono">Шифра: {featuredProduct.sifra}</span>
                </div>

                <h2
                  id="promo-heading"
                  className="mt-2 font-display text-3xl sm:text-4xl font-bold uppercase tracking-tight text-white leading-tight"
                >
                  {featuredProduct.naziv_mk}
                </h2>

                <p className="mt-3 text-sm sm:text-base text-[#C8C2BC] leading-relaxed">
                  Оригинален бетонски производ изработен во погонот на ВИВА ПРОМ во
                  Јосифово. Висока цврстина, отпорност на надворешни услови и директна
                  фабричка цена.
                </p>

                <ul className="mt-4 space-y-1.5 text-xs sm:text-sm text-[#9B958F]">
                  <li className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-[#F26522] shrink-0" aria-hidden="true" />
                    <span>Директно од производител — Јосифово, Валандово</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-[#F26522] shrink-0" aria-hidden="true" />
                    <span>Категорија: {featuredProduct.pod_podkategorija}</span>
                  </li>
                </ul>

                <div className="mt-6 flex items-baseline gap-3">
                  <span className="font-display text-4xl font-bold text-[#F26522] tabular-nums">
                    {formatProductPrice(featuredProduct.prodcenad)}
                  </span>
                  <span className="text-xs text-[#9B958F]">со ДДВ</span>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => addItem(featuredProduct, 1, { openCart: true })}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-md bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] font-display text-sm font-bold uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    <ShoppingCart className="w-4 h-4 stroke-[2.4]" aria-hidden="true" />
                    <span>Нарачај веднаш</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => addItem(featuredProduct, 1)}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-md bg-[#1B1815] hover:bg-[#231F1C] border border-[#2F2B27] hover:border-[#F26522] text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
                    <span>Додај во кошничка</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onSelectCategory({
                        kategorija: 'Наши производи',
                        podkategorija: featuredProduct.podkategorija,
                        pod_podkategorija: featuredProduct.pod_podkategorija,
                      })
                    }
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F26522] hover:text-[#FF7A38] px-2 py-2 cursor-pointer"
                  >
                    <span>Сите {featuredProduct.pod_podkategorija}</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </>
            ) : (
              <>
                <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#F26522]">
                  ФАБРИЧКИ ЦЕНИ
                </span>
                <h2
                  id="promo-heading"
                  className="mt-2 font-display text-3xl sm:text-4xl font-bold uppercase tracking-tight text-white"
                >
                  СОПСТВЕНО ПРОИЗВОДСТВО НА БЕТОНСКИ ЕЛЕМЕНТИ
                </h2>
                <p className="mt-3 text-sm text-[#C8C2BC] leading-relaxed">
                  Бетонски столбови, бетонски чешми и жардињери, бекатон плочи, ивичници,
                  блокови и бетонски стопи произведени во Јосифово.
                </p>
                <div className="mt-6">
                  <button
                    type="button"
                    onClick={() =>
                      onSelectCategory({
                        kategorija: 'Наши производи',
                        podkategorija: '',
                        pod_podkategorija: '',
                      })
                    }
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-md bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] font-display text-sm font-bold uppercase tracking-wider cursor-pointer"
                  >
                    <span>Прегледај Наши производи</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
