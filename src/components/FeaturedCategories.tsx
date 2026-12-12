import { ArrowRight, Factory, Hammer, Home, Star } from 'lucide-react';
import { MEDIA_ASSETS } from '../config/business';
import type { CategorySelection, MainCategoryNode } from '../types/store';
import { formatCount } from '../utils/storeLogic';
import { SectionEyebrow, SquareDot } from './SectionUI';

interface FeaturedCategoriesProps {
  categories: MainCategoryNode[];
  totalArticles: number;
  totalSkus: number;
  onSelectCategory: (selection: CategorySelection) => void;
}

const OWN_SUBCATEGORY_DESCRIPTIONS: Record<string, string> = {
  'Бетонски столбови': 'Шпалирски, одрински, оградни, оранжериски и фармерски армирани столбови',
  'Бетонска галантерија': 'Дворни бетонски чешми во повеќе модели и декоративни жардињери',
  'Бекатон и ивичници': 'Вибропресувани бекатон плочи и градежни бетонски ивичници',
  'Бетонски блокови': 'Ѕидарски бетонски блокови 12/20 и блокови за столб',
  'Бетонски стопи': 'Големи и мали бетонски стопи за стабилна монтажа и градба',
};

export function FeaturedCategories({
  categories,
  totalArticles,
  totalSkus,
  onSelectCategory,
}: FeaturedCategoriesProps) {
  const ownNode = categories.find((c) => c.name === 'Наши производи');
  const hardwareNode = categories.find((c) => c.name === 'Железарија');
  const homeGardenNode = categories.find((c) => c.name === 'Дом и Градина');

  return (
    <section
      id="proizvodstvo"
      aria-labelledby="featured-heading"
      className="scroll-mt-24 py-16 lg:py-22 bg-[#0A0908] border-b border-[#262320]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* Section Header */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-end">
          <div className="lg:col-span-7">
            <SectionEyebrow label="КАТЕГОРИИ И ПРОИЗВОДСТВО" />
            <h2
              id="featured-heading"
              className="mt-3 font-display text-4xl sm:text-5xl lg:text-[52px] font-bold uppercase tracking-tight leading-[0.98] text-white text-balance"
            >
              СÈ ЗА ГРАДБА, ЖЕЛЕЗАРИЈА И ДОМ
              <SquareDot color="orange" />
            </h2>
          </div>
          <div className="lg:col-span-5">
            <p className="text-sm sm:text-base text-[#9B958F] leading-relaxed">
              Изберете оддел за да ги прегледате сите{' '}
              <span className="text-white font-semibold tabular-nums">
                {formatCount(totalArticles)}
              </span>{' '}
              артикли ({formatCount(totalSkus)} варијанти и димензии) — организирани во 3
              јасни категории со избор на димензии на секој производ.
            </p>
          </div>
        </div>

        {/* 1. Dedicated Showcase: Наши производи */}
        {ownNode && (
          <div
            data-testid="homepage-own-production"
            className="rounded-2xl bg-[#141210] border border-[#F26522]/45 overflow-hidden"
          >
            {/* AI Visual Banner for Наши производи */}
            <div className="relative min-h-[210px] sm:min-h-[240px] border-b border-[#262320] flex flex-col justify-end overflow-hidden">
              <img
                src={MEDIA_ASSETS.catNashiProizvodi}
                alt="Наши производи — бетонски столбови, блокови, бекатон и галантерија ВИВА ПРОМ"
                className="absolute inset-0 w-full h-full object-cover object-center opacity-65"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#0A0908]/95 via-[#0A0908]/75 to-[#0A0908]/45" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#141210] via-transparent to-transparent" />

              <div className="relative z-10 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-xl bg-[#F26522] text-[#0A0908] flex items-center justify-center shrink-0 shadow-lg shadow-[#F26522]/25">
                    <Factory className="w-6 h-6 stroke-[2.2]" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="inline-flex flex-wrap items-center gap-2 mb-1.5">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#F26522]/25 border border-[#F26522]/60 text-[#FF9B69] text-xs font-bold uppercase tracking-wider">
                        <Star className="w-3 h-3 fill-[#F26522] text-[#F26522]" aria-hidden="true" />
                        <span>СОПСТВЕНО ПРОИЗВОДСТВО</span>
                      </span>
                      <span className="text-xs font-semibold text-[#D5CFC9] tabular-nums">
                        {formatCount(ownNode.article_count)} артикли · {formatCount(ownNode.sku_count)} димензии
                      </span>
                    </div>
                    <h3 className="font-display text-3xl sm:text-4xl font-bold uppercase tracking-tight text-white">
                      {ownNode.name}
                    </h3>
                    <p className="mt-1 text-sm sm:text-base text-[#D5CFC9] max-w-2xl">
                      Директно од нашиот погон во Јосифово — бетонски столбови, галантерија,
                      бекатон, блокови и стопи по фабрички цени со достава.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onSelectCategory({
                      kategorija: ownNode.name,
                      podkategorija: '',
                      pod_podkategorija: '',
                    })
                  }
                  className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-md bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] font-display text-sm font-bold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Отвори {ownNode.name}</span>
                  <ArrowRight className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* 5 Exact Subcategories Grid (Larger & Easy to Read) */}
            <div className="p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {ownNode.children.map((sub, idx) => (
                <div
                  key={sub.name}
                  className="rounded-xl bg-[#0F0D0B] border border-[#262320] hover:border-[#F26522]/80 transition-colors p-4 flex flex-col justify-between group"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <span className="font-display text-xs font-bold tracking-[0.18em] text-[#F26522] tabular-nums">
                        0{idx + 1}
                      </span>
                      <span className="text-xs font-bold px-2 py-0.5 rounded bg-[#1B1815] text-[#D5CFC9] tabular-nums">
                        {formatCount(sub.article_count)} арт.
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        onSelectCategory({
                          kategorija: ownNode.name,
                          podkategorija: sub.name,
                          pod_podkategorija: '',
                        })
                      }
                      className="text-left font-display text-xl font-bold uppercase tracking-tight text-white group-hover:text-[#F26522] transition-colors leading-snug cursor-pointer"
                    >
                      {sub.name}
                    </button>

                    {OWN_SUBCATEGORY_DESCRIPTIONS[sub.name] && (
                      <p className="mt-1.5 text-xs sm:text-[13px] text-[#9B958F] leading-relaxed">
                        {OWN_SUBCATEGORY_DESCRIPTIONS[sub.name]}
                      </p>
                    )}

                    <div className="mt-3.5 flex flex-wrap gap-1.5">
                      {sub.children.map((subSub) => (
                        <button
                          key={subSub.name}
                          type="button"
                          onClick={() =>
                            onSelectCategory({
                              kategorija: ownNode.name,
                              podkategorija: sub.name,
                              pod_podkategorija: subSub.name,
                            })
                          }
                          className="text-xs px-2.5 py-1.5 rounded-md bg-[#171412] border border-[#262320] hover:border-[#F26522] text-[#D5CFC9] hover:text-white transition-colors text-left cursor-pointer"
                        >
                          {subSub.name}{' '}
                          <span className="text-[#F26522] font-semibold tabular-nums">
                            ({subSub.article_count})
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onSelectCategory({
                        kategorija: ownNode.name,
                        podkategorija: sub.name,
                        pod_podkategorija: '',
                      })
                    }
                    className="mt-4 pt-3 border-t border-[#262320] inline-flex items-center justify-between text-xs font-bold text-[#F26522] hover:text-[#FF7A38] cursor-pointer"
                  >
                    <span>Прегледај</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 2. Clean Browsable Department Cards: Железарија & Дом и Градина */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {[
            {
              node: hardwareNode,
              image: MEDIA_ASSETS.catZelezarija,
              icon: Hammer,
              eyebrow: 'ПРОФЕСИОНАЛЕН АСОРТИМАН',
              summary:
                'Цевки и фитинг, црева, алати, бургии, бои и лакови, шрафовска стока, електроматеријали, брави и градежни материјали.',
            },
            {
              node: homeGardenNode,
              image: MEDIA_ASSETS.catDomIGradina,
              icon: Home,
              eyebrow: 'ЗА ВАШИОТ ДОМ И ДВОР',
              summary:
                'Санитарија и бања, градинарски алат, осветлување, греење, домаќинство, подови и керамика.',
            },
          ]
            .filter((entry): entry is typeof entry & { node: MainCategoryNode } =>
              Boolean(entry.node)
            )
            .map(({ node, image, icon: Icon, eyebrow, summary }) => {
              const previewSubs = node.children.slice(0, 8);
              const remainingCount = Math.max(0, node.children.length - previewSubs.length);

              return (
                <div
                  key={node.name}
                  data-testid={`homepage-dept-${node.name}`}
                  className="rounded-2xl bg-[#141210] border border-[#262320] hover:border-[#F26522]/60 transition-colors overflow-hidden flex flex-col justify-between"
                >
                  <div className="relative h-44 sm:h-48 overflow-hidden border-b border-[#262320]">
                    <img
                      src={image}
                      alt={node.name}
                      loading="lazy"
                      className="w-full h-full object-cover object-center opacity-55"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#141210] via-[#141210]/70 to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 p-6 flex items-end justify-between gap-4">
                      <div>
                        <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.16em] text-[#F26522] mb-1">
                          <Icon className="w-4 h-4" aria-hidden="true" />
                          <span>{eyebrow}</span>
                        </div>
                        <h3 className="font-display text-3xl sm:text-4xl font-bold uppercase tracking-tight text-white leading-none">
                          {node.name}
                        </h3>
                      </div>
                      <span className="px-3 py-1.5 rounded-md bg-[#0A0908]/85 border border-[#262320] font-display text-sm font-bold text-[#F26522] tabular-nums shrink-0">
                        {formatCount(node.article_count)} артикли
                      </span>
                    </div>
                  </div>

                  <div className="p-6 flex-1 flex flex-col justify-between">
                    <div>
                      <p className="text-sm sm:text-[15px] text-[#9B958F] leading-relaxed mb-4">
                        {summary}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {previewSubs.map((sub) => (
                          <button
                            key={sub.name}
                            type="button"
                            onClick={() =>
                              onSelectCategory({
                                kategorija: node.name,
                                podkategorija: sub.name,
                                pod_podkategorija: '',
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0F0D0B] border border-[#262320] hover:border-[#F26522] text-sm font-medium text-[#E5E0DA] hover:text-white transition-colors cursor-pointer"
                          >
                            <span>{sub.name}</span>
                            <span className="text-xs text-[#F26522] font-bold tabular-nums">
                              {formatCount(sub.article_count)}
                            </span>
                          </button>
                        ))}
                        {remainingCount > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              onSelectCategory({
                                kategorija: node.name,
                                podkategorija: '',
                                pod_podkategorija: '',
                              })
                            }
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-[#1B1815] border border-[#F26522]/40 text-sm font-semibold text-[#F26522] hover:bg-[#F26522] hover:text-[#0A0908] transition-colors cursor-pointer"
                          >
                            <span>+ уште {remainingCount} поткатегории</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-6 pt-4 border-t border-[#262320]">
                      <button
                        type="button"
                        onClick={() =>
                          onSelectCategory({
                            kategorija: node.name,
                            podkategorija: '',
                            pod_podkategorija: '',
                          })
                        }
                        className="w-full py-3.5 px-4 rounded-md bg-[#1B1815] hover:bg-[#F26522] border border-[#2F2B27] hover:border-[#F26522] text-white hover:text-[#0A0908] font-display text-sm sm:text-base font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <span>Отвори {node.name} ({node.children.length} поткатегории)</span>
                        <ArrowRight className="w-4 h-4 stroke-[2.4]" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
        </div>
      </div>
    </section>
  );
}
