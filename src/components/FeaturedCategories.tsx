import { useState } from 'react';
import { ArrowRight, Factory, Star } from 'lucide-react';
import {
  FEATURED_CATEGORY_CARDS,
  type CategoryId,
  type StoreMode,
} from '../data/catalog';
import { SectionEyebrow, SquareDot } from './SectionUI';

interface FeaturedCategoriesProps {
  onSelectCategory: (category: CategoryId, mode?: StoreMode) => void;
}

const PLANT_HIGHLIGHTS = [
  'Бетонски блокови 12 / 15 / 20 / 25 см',
  'Аголни и столбени блокови',
  'Бекатон плочки и ивичници',
  'Оџачки елементи и армирани колци',
];

export function FeaturedCategories({ onSelectCategory }: FeaturedCategoriesProps) {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  return (
    <section
      id="proizvodstvo"
      aria-labelledby="featured-heading"
      className="scroll-mt-20 py-18 lg:py-24 bg-[#0A0908] border-b border-[#262320]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header Row */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-end mb-12">
          <div className="lg:col-span-7">
            <SectionEyebrow label="ПРОИЗВОДИ" />
            <h2
              id="featured-heading"
              className="mt-3 font-display text-4xl sm:text-5xl lg:text-[54px] font-bold uppercase tracking-tight leading-[0.98] text-white text-balance"
            >
              СÈ ЗА ГРАДБА И СЕКОЈДНЕВИЕ НА ЕДНО МЕСТО
              <SquareDot color="orange" />
            </h2>
          </div>
          <div className="lg:col-span-5">
            <p className="text-sm sm:text-base text-[#9B958F] leading-relaxed">
              Од сопствено производство на пресувани бетонски блокови, бекатон и градежни
              елементи, до целосна продавница за моторни машини, алати, железарија и
              домашни потреби. Над 1.000 артикли на залиха.
            </p>
          </div>
        </div>

        {/* 4-Column Moody Industrial Visual Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {FEATURED_CATEGORY_CARDS.map((card) => {
            const imgBroken = failedImages[card.index];
            return (
              <button
                key={card.index}
                type="button"
                onClick={() => onSelectCategory(card.targetCategory, card.targetMode)}
                className="group relative aspect-[3/4] w-full rounded-xl overflow-hidden bg-[#141210] border border-[#262320] hover:border-[#F26522] transition-all duration-200 text-left cursor-pointer focus-visible:ring-2 focus-visible:ring-[#F26522]"
              >
                {/* Photo */}
                {!imgBroken ? (
                  <img
                    src={card.image}
                    alt={card.imageAlt}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedImages((prev) => ({ ...prev, [card.index]: true }))
                    }
                    className="w-full h-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-b from-[#211C18] to-[#0E0C0A]" />
                )}

                {/* Scrim for guaranteed legibility */}
                <div className="absolute inset-0 bg-gradient-to-t from-[#0A0908] via-[#0A0908]/75 to-transparent" />

                {/* Own Production Top-Left Badge on Card 01 */}
                {card.isOwnProduction && (
                  <span className="absolute top-3.5 left-3.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#F26522] text-[#0A0908] text-[11px] font-bold uppercase tracking-wider shadow-lg">
                    <Star className="w-3 h-3 fill-[#0A0908]" aria-hidden="true" />
                    <span>НАШЕ ПРОИЗВОДСТВО</span>
                  </span>
                )}

                {/* Bottom Content Overlay */}
                <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 flex flex-col">
                  <span className="font-display text-sm font-bold tracking-[0.18em] text-[#F26522] tabular-nums">
                    {card.index}
                  </span>
                  <h3 className="mt-1.5 font-display text-2xl font-bold uppercase tracking-tight leading-tight text-white group-hover:text-[#F26522] transition-colors">
                    {card.title}
                  </h3>
                  <p className="mt-2.5 text-xs sm:text-sm text-[#C8C2BC] leading-relaxed line-clamp-3">
                    {card.description}
                  </p>
                  <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#F26522]">
                    <span>Отвори категорија</span>
                    <ArrowRight
                      className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Dedicated Manufacturing Highlight Strip */}
        <div className="mt-6 rounded-xl bg-[#141210] border border-[#F26522]/40 p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-lg bg-[#F26522]/15 border border-[#F26522]/40 flex items-center justify-center shrink-0 mt-0.5">
              <Factory className="w-5 h-5 text-[#F26522]" aria-hidden="true" />
            </div>
            <div>
              <h3 className="font-display text-xl sm:text-2xl font-bold uppercase tracking-wide text-white">
                СОПСТВЕНО ПРОИЗВОДСТВО ВО ЈОСИФОВО — ДИРЕКТНО ОД ПРОИЗВОДИТЕЛ
              </h3>
              <p className="mt-1.5 text-sm text-[#9B958F] max-w-3xl">
                Палетни нарачки, фабрички цени и сопствен транспорт за градежни фирми и
                приватни инвеститори.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#D5CFC9]">
                {PLANT_HIGHLIGHTS.map((item, i) => (
                  <span key={item} className="inline-flex items-center gap-2">
                    {i > 0 && (
                      <span className="text-[#F26522]" aria-hidden="true">
                        ·
                      </span>
                    )}
                    <span>{item}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onSelectCategory('own-production', 'own-production')}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-md bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] font-display text-sm font-bold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Види ги нашите производи</span>
            <ArrowRight className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
