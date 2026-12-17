import { useEffect, useState } from 'react';
import { ArrowRight, Clock, Factory, FileText, MapPin, ShieldCheck, Star, Truck } from 'lucide-react';
import {
  BUSINESS_CONFIG,
  HARDWARE_CATEGORIES_META,
  MEDIA_ASSETS,
  OWN_PRODUCTION_CATEGORY_NAME,
} from '../config/business';
import { GlobalSearchBar } from '../components/GlobalSearchBar';
import { SectionEyebrow, SquareDot } from '../components/SectionUI';
import type {
  CategorySelection,
  MainCategoryNode,
  SearchSuggestionItem,
} from '../types/store';
import {
  formatCount,
  getBusinessOpenStatus,
  type BusinessOpenStatus,
} from '../utils/storeLogic';

interface HomePageProps {
  categories: MainCategoryNode[];
  totalArticles: number;
  totalSkus: number;
  onGoToStore: () => void;
  onGoToOwnProduction: (podkategorija?: string) => void;
  onSelectCategory: (selection: CategorySelection) => void;
  onSearchSubmit: (query: string) => void;
  onSelectSuggestion: (item: SearchSuggestionItem) => void;
  onRequestQuote: () => void;
}

const OWN_SUBCATEGORY_DESCRIPTIONS: Record<string, string> = {
  'Бетонски столбови': 'Оградни, шпалирски, одрински, оранжериски и фармерски армирани столбови',
  'Бетонски блокови': 'Ѕидарски бетонски блокови 12/20 и блокови за столб',
  'Бекатон и ивичници': 'Вибропресувани бекатон плочи и градежни бетонски ивичници',
  'Бетонски стопи': 'Големи и мали бетонски стопи за стабилна монтажа и градба',
  'Бетонска галантерија': 'Дворни бетонски чешми, декоративни жардињери и корита',
};

const OWN_SUBCATEGORY_ORDER = [
  'Бетонски столбови',
  'Бетонски блокови',
  'Бекатон и ивичници',
  'Бетонски стопи',
  'Бетонска галантерија',
];

export function HomePage({
  categories,
  totalArticles,
  totalSkus,
  onGoToStore,
  onGoToOwnProduction,
  onSelectCategory,
  onSearchSubmit,
  onSelectSuggestion,
  onRequestQuote,
}: HomePageProps) {
  const [openStatus, setOpenStatus] = useState<BusinessOpenStatus>(() =>
    getBusinessOpenStatus()
  );
  const [heroBgFailed, setHeroBgFailed] = useState(false);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setOpenStatus(getBusinessOpenStatus());
    }, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const ownNode = categories.find((c) => c.name === OWN_PRODUCTION_CATEGORY_NAME);
  const categoryByName = new Map(categories.map((c) => [c.name, c]));
  const hardwareArticlesCount =
    categories.length > 0
      ? categories
          .filter((c) => c.name !== OWN_PRODUCTION_CATEGORY_NAME)
          .reduce((sum, c) => sum + c.article_count, 0)
      : totalArticles;

  const orderedOwnSubs = ownNode
    ? [...ownNode.children].sort((a, b) => {
        const ia = OWN_SUBCATEGORY_ORDER.indexOf(a.name);
        const ib = OWN_SUBCATEGORY_ORDER.indexOf(b.name);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      })
    : OWN_SUBCATEGORY_ORDER.map((name) => ({
        name,
        article_count: 0,
        sku_count: 0,
        count: 0,
        children: [],
      }));

  return (
    <div className="bg-[#121214] text-[#F5F3F0]">
      {/* =====================================================================
          1. CLEAN, UNCLUTTERED HERO + CENTERED GLOBAL SEARCH + PRIMARY STORE CTA
         ===================================================================== */}
      <section
        aria-label="ВИВА ПРОМ Почетна"
        className="relative overflow-hidden border-b border-[#242328] bg-[#121214]"
      >
        {/* Subtle Editorial Warehouse Backdrop */}
        <div className="absolute inset-0 pointer-events-none select-none">
          {!heroBgFailed ? (
            <img
              src={MEDIA_ASSETS.heroWarehouse}
              alt="ВИВА ПРОМ склад за железарија и градежни материјали"
              onError={() => setHeroBgFailed(true)}
              className="w-full h-full object-cover object-center opacity-25"
            />
          ) : null}
          <div className="absolute inset-0 bg-gradient-to-b from-[#121214]/92 via-[#121214]/88 to-[#121214]" />
          <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[720px] h-[360px] rounded-full bg-[#FF6B00]/10 blur-[120px]" />
        </div>

        <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 pb-16 sm:pt-20 sm:pb-20 text-center">
          {/* Minimal Location & Live Status Pill */}
          <div className="inline-flex flex-wrap items-center justify-center gap-2.5 px-4 py-1.5 rounded-full bg-[#19191D]/90 border border-[#2C2B31] text-xs font-medium text-[#C8C5C0] mb-7">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#FF6B00]" aria-hidden="true" />
              <span>ВИВА ПРОМ · Јосифово, Валандово</span>
            </span>
            <span className="text-[#3C3B42]" aria-hidden="true">|</span>
            <span
              data-testid="live-open-status"
              className={`inline-flex items-center gap-1.5 font-semibold ${
                openStatus.isOpen ? 'text-[#6EE787]' : 'text-[#F59E8B]'
              }`}
            >
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{openStatus.label}</span>
            </span>
          </div>

          {/* Exact Hero Title */}
          <h1
            data-testid="landing-hero-title"
            className="font-display font-bold uppercase tracking-tight leading-[1.02] text-[clamp(2.15rem,5.2vw,4.15rem)] text-white text-balance max-w-4xl mx-auto"
          >
            КОМПЛЕТНА ОНЛАЈН ПРОДАВНИЦА ЗА{' '}
            <span className="text-[#FF6B00]">ЖЕЛЕЗАРИЈА И ГРАДЕЖНИШТВО</span>
          </h1>

          {/* Exact Secondary Subtitle */}
          <p className="mt-5 text-base sm:text-lg text-[#B5B2AD] max-w-2xl mx-auto">
            Над 15.000 артикли на едно место • Нарачка без регистрација
          </p>

          {/* Centered Prominent Global Search Bar */}
          <div className="mt-9 max-w-3xl mx-auto text-left">
            <GlobalSearchBar
              variant="hero"
              testId="hero-global-search"
              onSearchSubmit={onSearchSubmit}
              onSelectSuggestion={onSelectSuggestion}
            />
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs text-[#8E8B87]">
              <span>Популарни пребарувања:</span>
              {['рамка', 'шраф', 'бетон', 'цевка', 'тример', 'бургија'].map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => onSearchSubmit(term)}
                  className="px-2.5 py-1 rounded-full bg-[#1A1A1F] border border-[#2C2B31] hover:border-[#FF6B00] text-[#D5D2CD] hover:text-white transition-colors cursor-pointer"
                >
                  {term}
                </button>
              ))}
            </div>
          </div>

          {/* Huge Prominent Primary CTA Button */}
          <div className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-4">
            <button
              type="button"
              data-testid="hero-go-to-store-btn"
              onClick={onGoToStore}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-9 py-4.5 rounded-xl bg-[#FF6B00] hover:bg-[#FF8126] text-[#0B0B0D] font-display text-lg sm:text-xl font-bold uppercase tracking-wider shadow-xl shadow-[#FF6B00]/25 transition-all hover:scale-[1.01] cursor-pointer"
            >
              <span>ОДИ ВО ПРОДАВНИЦА</span>
              <ArrowRight className="w-5 h-5 stroke-[2.6]" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onRequestQuote}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-4 rounded-xl bg-[#1A1A1F] hover:bg-[#232329] border border-[#2F2E35] hover:border-[#FF6B00]/60 text-sm sm:text-base font-semibold text-[#E5E2DD] transition-colors cursor-pointer"
            >
              <FileText className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
              <span>Испрати листа на материјали</span>
            </button>
          </div>

          {/* Minimal Clean Trust Metrics */}
          <div className="mt-12 pt-8 border-t border-[#242328] grid grid-cols-2 sm:grid-cols-4 gap-6 text-center">
            <div>
              <div className="font-display text-2xl sm:text-3xl font-bold text-[#FF6B00] tabular-nums">
                {formatCount(totalSkus)}
              </div>
              <div className="text-[11px] uppercase tracking-[0.14em] text-[#8E8B87] mt-1">
                Артикли и димензии
              </div>
            </div>
            <div>
              <div className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
                10
              </div>
              <div className="text-[11px] uppercase tracking-[0.14em] text-[#8E8B87] mt-1">
                Главни категории
              </div>
            </div>
            <div>
              <div className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
                18+ год.
              </div>
              <div className="text-[11px] uppercase tracking-[0.14em] text-[#8E8B87] mt-1">
                Искуство од {BUSINESS_CONFIG.foundedYear}
              </div>
            </div>
            <div>
              <div className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
                24h
              </div>
              <div className="text-[11px] uppercase tracking-[0.14em] text-[#8E8B87] mt-1">
                Брза испорака
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          2. STRICTLY ISOLATED STANDALONE "НАШИ ПРОИЗВОДИ" (CONCRETE PRECAST)
         ===================================================================== */}
      <section
        id="proizvodstvo"
        aria-labelledby="own-production-heading"
        data-testid="homepage-own-production"
        className="py-16 sm:py-20 bg-[#0E0E10] border-b border-[#242328]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl bg-[#161619] border border-[#FF6B00]/45 overflow-hidden shadow-2xl shadow-black/40">
            {/* Full-Width Concrete Production Banner */}
            <div className="relative min-h-[250px] sm:min-h-[290px] flex flex-col justify-end overflow-hidden border-b border-[#26252B]">
              <img
                src={MEDIA_ASSETS.catNashiProizvodi}
                alt="ВИВА ПРОМ сопствено производство на бетонски столбови, блокови, бекатон и галантерија"
                className="absolute inset-0 w-full h-full object-cover object-center opacity-60"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#0E0E10]/96 via-[#0E0E10]/80 to-[#0E0E10]/45" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#161619] via-transparent to-transparent" />

              <div className="relative z-10 p-6 sm:p-9 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
                <div className="max-w-2xl">
                  <div className="inline-flex flex-wrap items-center gap-2.5 mb-3">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FF6B00] text-[#0B0B0D] text-xs font-bold uppercase tracking-wider">
                      <Star className="w-3.5 h-3.5 fill-[#0B0B0D]" aria-hidden="true" />
                      <span>СОПСТВЕНО ПРОИЗВОДСТВО · ВИВА ПРОМ</span>
                    </span>
                    <span className="text-xs font-semibold text-[#D5D2CD] tabular-nums">
                      {formatCount(ownNode?.article_count ?? 34)} модели ·{' '}
                      {formatCount(ownNode?.sku_count ?? 50)} димензии
                    </span>
                  </div>

                  <h2
                    id="own-production-heading"
                    className="font-display text-3xl sm:text-5xl font-bold uppercase tracking-tight text-white leading-none flex items-center gap-3"
                  >
                    <Factory className="w-8 h-8 sm:w-10 sm:h-10 text-[#FF6B00] shrink-0" aria-hidden="true" />
                    <span>НАШИ ПРОИЗВОДИ</span>
                  </h2>

                  <p className="mt-3 text-sm sm:text-base text-[#D5D2CD] leading-relaxed">
                    Одделен производствен погон во Јосифово — армирани бетонски столбови,
                    бетонски блокови, вибропресуван бекатон, стопи и дворна бетонска галантерија
                    по директни фабрички цени.
                  </p>
                </div>

                <button
                  type="button"
                  data-testid="landing-own-production-btn"
                  onClick={() => onGoToOwnProduction()}
                  className="inline-flex items-center justify-center gap-2.5 px-6 py-4 rounded-xl bg-[#FF6B00] hover:bg-[#FF8126] text-[#0B0B0D] font-display text-sm sm:text-base font-bold uppercase tracking-wider shadow-lg shadow-[#FF6B00]/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Прелистај наши производи</span>
                  <ArrowRight className="w-4 h-4 stroke-[2.6]" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* 5 Exclusive Concrete Precast Subcategories */}
            <div className="p-5 sm:p-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
              {orderedOwnSubs.map((sub, idx) => (
                <button
                  key={sub.name}
                  type="button"
                  data-testid={`own-subcat-${sub.name}`}
                  onClick={() => onGoToOwnProduction(sub.name)}
                  className="group rounded-xl bg-[#111114] border border-[#26252B] hover:border-[#FF6B00] p-4 text-left flex flex-col justify-between transition-all cursor-pointer"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="font-display text-xs font-bold tracking-[0.18em] text-[#FF6B00] tabular-nums">
                        0{idx + 1}
                      </span>
                      {sub.article_count > 0 && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#1C1B20] text-[#D5D2CD] tabular-nums">
                          {formatCount(sub.article_count)} арт.
                        </span>
                      )}
                    </div>
                    <h3 className="font-display text-lg font-bold uppercase tracking-tight text-white group-hover:text-[#FF6B00] transition-colors leading-snug">
                      {sub.name}
                    </h3>
                    <p className="mt-1.5 text-xs text-[#9B9894] leading-relaxed">
                      {OWN_SUBCATEGORY_DESCRIPTIONS[sub.name] || ''}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-[#222126] flex items-center justify-between text-xs font-bold text-[#FF6B00]">
                    <span>Отвори</span>
                    <ArrowRight
                      className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          3. THE 10 CORE HARDWARE CATEGORIES (2x5 CLEAN VISUAL GATEWAY GRID)
         ===================================================================== */}
      <section
        id="kategorii"
        aria-labelledby="ten-categories-heading"
        data-testid="landing-ten-categories"
        className="py-16 sm:py-20 bg-[#121214] border-b border-[#242328]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div>
              <SectionEyebrow label="КАТЕГОРИИ НА ПРОДАВНИЦА" />
              <h2
                id="ten-categories-heading"
                className="mt-3 font-display text-3xl sm:text-5xl font-bold uppercase tracking-tight leading-none text-white"
              >
                10 ГЛАВНИ КАТЕГОРИИ
                <SquareDot color="orange" />
              </h2>
              <p className="mt-2.5 text-sm sm:text-base text-[#9B9894] max-w-2xl">
                Изберете категорија за да ги прегледате сите{' '}
                <span className="text-white font-semibold tabular-nums">
                  {formatCount(hardwareArticlesCount)}
                </span>{' '}
                артикли организирани со јасни поткатегории и избор на димензии.
              </p>
            </div>

            <button
              type="button"
              onClick={onGoToStore}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#1A1A1F] border border-[#2E2D34] hover:border-[#FF6B00] text-sm font-bold text-white hover:text-[#FF6B00] transition-colors self-start md:self-auto cursor-pointer whitespace-nowrap"
            >
              <span>Цела продавница</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* 10 Category Cards: 2x5 on xl/lg, 2 cols on sm/md, 1 col on mobile */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 sm:gap-5">
            {HARDWARE_CATEGORIES_META.map((cat) => {
              const liveNode = categoryByName.get(cat.name);
              const count = liveNode?.article_count ?? 0;

              return (
                <button
                  key={cat.slug}
                  type="button"
                  data-testid={`landing-cat-card-${cat.slug}`}
                  onClick={() =>
                    onSelectCategory({
                      kategorija: cat.name,
                      podkategorija: '',
                      pod_podkategorija: '',
                    })
                  }
                  className="group relative rounded-2xl overflow-hidden bg-[#18181C] border border-[#28272D] hover:border-[#FF6B00] text-left flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-black/50 cursor-pointer"
                >
                  {/* Custom Category Hero Photo */}
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#111114] border-b border-[#26252B]">
                    <img
                      src={cat.image}
                      alt={cat.name}
                      loading="lazy"
                      className="w-full h-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#18181C] via-[#18181C]/20 to-transparent" />
                    {count > 0 && (
                      <span className="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-md bg-[#0E0E10]/85 backdrop-blur-xs border border-white/10 text-[11px] font-bold text-[#FF8C42] tabular-nums">
                        {formatCount(count)} арт.
                      </span>
                    )}
                  </div>

                  {/* Card Text */}
                  <div className="p-4 flex-1 flex flex-col justify-between">
                    <div>
                      <h3 className="font-display text-lg font-bold uppercase tracking-tight text-white group-hover:text-[#FF6B00] transition-colors leading-snug">
                        {cat.name}
                      </h3>
                      <p className="mt-1.5 text-xs text-[#9B9894] leading-relaxed line-clamp-2">
                        {cat.shortDesc}
                      </p>
                    </div>

                    <div className="mt-3.5 pt-2.5 border-t border-[#242329] flex items-center justify-between text-xs font-bold text-[#FF6B00]">
                      <span>Прегледај</span>
                      <ArrowRight
                        className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1"
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* =====================================================================
          4. COMPACT VALUE PROPOSITION STRIP
         ===================================================================== */}
      <section className="py-10 bg-[#0E0E10] border-b border-[#242328]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="rounded-xl bg-[#161619] border border-[#26252B] p-5 flex items-start gap-3.5">
            <span className="w-10 h-10 rounded-lg bg-[#FF6B00]/15 border border-[#FF6B00]/35 flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5 text-[#FF6B00]" aria-hidden="true" />
            </span>
            <div>
              <h3 className="font-display text-base font-bold uppercase text-white">
                Сопствен транспорт и испорака
              </h3>
              <p className="mt-1 text-xs text-[#9B9894] leading-relaxed">
                Директна испорака со камион низ Валандово, Гевгелија, Струмица, Дојран и Демир Капија.
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-[#161619] border border-[#26252B] p-5 flex items-start gap-3.5">
            <span className="w-10 h-10 rounded-lg bg-[#FF6B00]/15 border border-[#FF6B00]/35 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-[#FF6B00]" aria-hidden="true" />
            </span>
            <div>
              <h3 className="font-display text-base font-bold uppercase text-white">
                Нарачка без регистрација
              </h3>
              <p className="mt-1 text-xs text-[#9B9894] leading-relaxed">
                Брза онлајн нарачка со инстантна е-пошта потврда, плаќање при испорака или фактура.
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-[#161619] border border-[#26252B] p-5 flex items-start gap-3.5">
            <span className="w-10 h-10 rounded-lg bg-[#FF6B00]/15 border border-[#FF6B00]/35 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5 text-[#FF6B00]" aria-hidden="true" />
            </span>
            <div>
              <h3 className="font-display text-base font-bold uppercase text-white">
                Понуда по фотографија од листа
              </h3>
              <p className="mt-1 text-xs text-[#9B9894] leading-relaxed">
                Сликајте напишана листа на материјали и добијте прецизна понуда истиот ден.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
