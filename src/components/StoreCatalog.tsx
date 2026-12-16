import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Filter,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Star,
  X,
} from 'lucide-react';
import { MAIN_CATEGORY_IMAGES } from '../config/business';
import { useCart } from '../context/CartContext';
import {
  variantToProduct,
  type CategorySelection,
  type GroupedProduct,
  type MainCategoryNode,
  type Product,
  type ProductVariant,
  type SortOption,
} from '../types/store';
import {
  formatCount,
  formatProductPrice,
  matchesCategorySearch,
} from '../utils/storeLogic';
import { ProductImage } from './ProductImage';
import { SectionEyebrow, SquareDot } from './SectionUI';

interface StoreCatalogProps {
  categories: MainCategoryNode[];
  totalArticles: number;
  totalSkus: number;
  selection: CategorySelection;
  searchQuery: string;
  sortBy: SortOption;
  page: number;
  products: GroupedProduct[];
  totalResults: number;
  totalPages: number;
  loading: boolean;
  error: string | null;
  shouldShowProducts: boolean;
  mobileDrawerOpen: boolean;
  onOpenMobileDrawer: () => void;
  onCloseMobileDrawer: () => void;
  onSelectCategory: (next: CategorySelection) => void;
  onSearchChange: (q: string) => void;
  onSortChange: (sort: SortOption) => void;
  onPageChange: (page: number) => void;
  onResetFilters: () => void;
  onRetry: () => void;
  onOpenProductDetail: (group: GroupedProduct, selectedSifra?: string) => void;
  onQuickOrder: (product: Product) => void;
}

const MAIN_CATEGORY_SUBTITLES: Record<string, string> = {
  'Наши производи':
    'Сопствено производство на бетонски столбови, чешми, жардињери, бекатон, блокови и стопи.',
  'Железарија':
    'Цевки, фитинг и спојки, вентили, шрафови и шајки, моторни пили, електрични и рачни алати, бои и електроматеријали.',
  'Дом и Градина':
    'Тримери, косилки и градинарски машини, санитарија и бања, наводнување, греење, осветлување и подови.',
};

function getPaginationRange(current: number, total: number): (number | '...')[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: (number | '...')[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push('...');
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < total - 1) pages.push('...');
  pages.push(total);
  return pages;
}

interface GroupedProductCardProps {
  group: GroupedProduct;
  onOpenDetail: (group: GroupedProduct, selectedSifra?: string) => void;
  onQuickOrder: (product: Product) => void;
}

function GroupedProductCard({
  group,
  onOpenDetail,
  onQuickOrder,
}: GroupedProductCardProps) {
  const { addItem, incrementItem, decrementItem, getItemQuantity } = useCart();

  const [selectedSifra, setSelectedSifra] = useState<string>(
    group.default_sifra || group.variants[0]?.sifra || ''
  );

  useEffect(() => {
    setSelectedSifra(group.default_sifra || group.variants[0]?.sifra || '');
  }, [group.parent_sku, group.default_sifra, group.variants]);

  const activeVariant: ProductVariant | undefined =
    group.variants.find((v) => v.sifra === selectedSifra) ?? group.variants[0];

  if (!activeVariant) return null;

  const activeProduct = variantToProduct(group, activeVariant);
  const qtyInCart = getItemQuantity(activeVariant.id);
  const isOwn = group.kategorija === 'Наши производи';
  const hasVariants = group.variants.length > 1;
  const hasPriceRange =
    hasVariants && group.min_price > 0 && group.max_price > group.min_price;

  return (
    <article
      data-testid={`product-card-${group.parent_sku}`}
      data-sifra={activeVariant.sifra}
      className="group rounded-xl bg-[#141210] border border-[#262320] hover:border-[#F26522]/75 transition-all duration-200 overflow-hidden flex flex-col justify-between"
    >
      <div>
        <button
          type="button"
          onClick={() => onOpenDetail(group, activeVariant.sifra)}
          className="relative block w-full aspect-[4/3] bg-[#100E0C] border-b border-[#262320] overflow-hidden cursor-pointer"
        >
          <ProductImage
            slikaKod={activeVariant.slika_kod}
            fallbackSlikaKod={group.primary_slika_kod || group.default_slika_kod}
            customImageAt={activeVariant.custom_image_at}
            fallbackCustomImageAt={group.primary_custom_image_at}
            sifra={activeVariant.sifra}
            alt={group.parent_naziv}
            kategorija={group.kategorija}
            className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]"
          />

          {isOwn && (
            <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-[#F26522] text-[#0A0908] text-[11px] font-bold uppercase tracking-wider shadow">
              <Star className="w-3 h-3 fill-[#0A0908]" aria-hidden="true" />
              <span>Наши производи</span>
            </span>
          )}

          {hasVariants && (
            <span className="absolute bottom-2.5 left-2.5 px-2.5 py-0.5 rounded bg-[#0A0908]/90 border border-[#F26522]/60 text-[11px] font-bold text-[#FF8C52] tabular-nums">
              {group.variants.length} димензии
            </span>
          )}

          <span
            data-testid={`card-sifra-${group.parent_sku}`}
            className="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded bg-[#0A0908]/90 border border-[#2F2B27] text-xs font-mono font-semibold text-[#F5F3F0] tabular-nums"
          >
            Шифра: {activeVariant.sifra}
          </span>
        </button>

        <div className="p-4 pb-0">
          <div className="text-xs text-[#9B958F] truncate mb-1.5">
            {group.podkategorija} › {group.pod_podkategorija}
          </div>

          <h3 className="font-display text-xl font-bold uppercase tracking-tight leading-snug text-white min-h-[3.25rem] line-clamp-2">
            <button
              type="button"
              onClick={() => onOpenDetail(group, activeVariant.sifra)}
              className="text-left hover:text-[#F26522] transition-colors cursor-pointer"
            >
              {group.parent_naziv}
            </button>
          </h3>

          <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#9B958F] tabular-nums">
            <span>
              Шифра:{' '}
              <span className="text-[#E5E0DA] font-semibold">
                {activeVariant.sifra}
              </span>
            </span>
            {hasPriceRange && (
              <span className="font-sans text-[11px] text-[#9B958F]">
                {formatProductPrice(group.min_price)} –{' '}
                {formatProductPrice(group.max_price)}
              </span>
            )}
          </div>

          {hasVariants && (
            <div className="mt-3 pt-3 border-t border-[#221F1C]">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9B958F] mb-2">
                {group.varijanta_tip || 'Избери димензија'}:
              </div>

              {group.variants.length <= 6 ? (
                <div
                  data-testid={`variant-pills-${group.parent_sku}`}
                  className="flex flex-wrap gap-1.5"
                >
                  {group.variants.map((variant) => {
                    const isSelected = variant.sifra === activeVariant.sifra;
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        onClick={() => setSelectedSifra(variant.sifra)}
                        aria-pressed={isSelected}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#F26522] border-[#F26522] text-[#0A0908]'
                            : 'bg-[#0F0D0B] border-[#2C2824] text-[#D5CFC9] hover:border-[#F26522] hover:text-white'
                        }`}
                      >
                        {variant.varijanta_vrednost || variant.sifra}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <select
                  data-testid={`variant-select-${group.parent_sku}`}
                  value={activeVariant.sifra}
                  onChange={(e) => setSelectedSifra(e.target.value)}
                  aria-label={`${group.varijanta_tip || 'Димензија'} за ${group.parent_naziv}`}
                  className="w-full px-3 py-2 rounded-md bg-[#0A0908] border border-[#2F2B27] focus:border-[#F26522] text-xs font-semibold text-white outline-none cursor-pointer"
                >
                  {group.variants.map((variant) => (
                    <option key={variant.id} value={variant.sifra}>
                      {variant.varijanta_vrednost || variant.naziv_mk} —{' '}
                      {formatProductPrice(variant.prodcenad)} (Шифра:{' '}
                      {variant.sifra})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="p-4 pt-3">
        <div className="mb-3 border-t border-[#262320]" />
        <div className="flex items-end justify-between gap-2.5">
          <div>
            <div
              data-testid={`card-price-${group.parent_sku}`}
              className="font-display text-2xl font-bold text-[#F26522] tabular-nums leading-none"
            >
              {formatProductPrice(activeVariant.prodcenad)}
            </div>
            {activeVariant.prodcenad > 0 && (
              <div className="text-[11px] text-[#7A746E] mt-1">со ДДВ / ком.</div>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onQuickOrder(activeProduct)}
              aria-label={`Нарачај ${activeVariant.naziv_mk}`}
              className="px-3 h-9 rounded-md bg-[#1B1815] hover:bg-[#24201C] border border-[#2F2B27] hover:border-[#F26522] text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              Нарачај
            </button>

            {qtyInCart > 0 ? (
              <div className="inline-flex items-center h-9 rounded-md bg-[#1B1815] border border-[#F26522]">
                <button
                  type="button"
                  onClick={() => decrementItem(activeVariant.id)}
                  aria-label={`Намали количина за ${activeVariant.naziv_mk}`}
                  className="w-7 h-full flex items-center justify-center text-[#F5F3F0] hover:text-[#F26522] cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <span className="min-w-[24px] px-1 text-center text-xs font-bold text-[#F26522] tabular-nums">
                  {qtyInCart}
                </span>
                <button
                  type="button"
                  onClick={() => incrementItem(activeVariant.id)}
                  aria-label={`Зголеми количина за ${activeVariant.naziv_mk}`}
                  className="w-7 h-full flex items-center justify-center text-[#F5F3F0] hover:text-[#F26522] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-testid={`add-to-cart-${activeVariant.sifra}`}
                onClick={() => addItem(activeProduct, 1)}
                aria-label={`Додај ${activeVariant.naziv_mk} во кошничка`}
                className="w-9 h-9 rounded-md bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

export function StoreCatalog({
  categories,
  totalArticles,
  totalSkus,
  selection,
  searchQuery,
  sortBy,
  page,
  products,
  totalResults,
  totalPages,
  loading,
  error,
  shouldShowProducts,
  mobileDrawerOpen,
  onOpenMobileDrawer,
  onCloseMobileDrawer,
  onSelectCategory,
  onSearchChange,
  onSortChange,
  onPageChange,
  onResetFilters,
  onRetry,
  onOpenProductDetail,
  onQuickOrder,
}: StoreCatalogProps) {
  const [subPanelExpanded, setSubPanelExpanded] = useState<boolean>(true);
  const [subSearch, setSubSearch] = useState<string>('');
  const [sidebarSearch, setSidebarSearch] = useState<string>('');
  const [expandedMain, setExpandedMain] = useState<string>(selection.kategorija || '');
  const [expandedSub, setExpandedSub] = useState<string>(selection.podkategorija || '');

  // Mobile drill-down drawer state
  const [drawerMainName, setDrawerMainName] = useState<string | null>(null);
  const [drawerSubName, setDrawerSubName] = useState<string | null>(null);
  const [drawerSubSearch, setDrawerSubSearch] = useState<string>('');

  useEffect(() => {
    if (selection.kategorija) {
      setSubPanelExpanded(true);
      setSubSearch('');
      setExpandedMain(selection.kategorija);
    }
  }, [selection.kategorija]);

  useEffect(() => {
    if (selection.podkategorija) {
      setExpandedSub(selection.podkategorija);
    }
  }, [selection.podkategorija]);

  useEffect(() => {
    if (mobileDrawerOpen) {
      setDrawerMainName(selection.kategorija || null);
      setDrawerSubName(selection.podkategorija || null);
      setDrawerSubSearch('');
    }
  }, [mobileDrawerOpen, selection.kategorija, selection.podkategorija]);

  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobileDrawer();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileDrawerOpen, onCloseMobileDrawer]);

  const activeMainNode = useMemo(
    () => categories.find((c) => c.name === selection.kategorija) ?? null,
    [categories, selection.kategorija]
  );

  const activeSubNode = useMemo(
    () =>
      activeMainNode?.children.find((s) => s.name === selection.podkategorija) ??
      null,
    [activeMainNode, selection.podkategorija]
  );

  const visibleSubcategories = useMemo(() => {
    const subs = activeMainNode?.children ?? [];
    const term = subSearch.trim();
    if (!term) return subs;
    return subs.filter(
      (s) =>
        matchesCategorySearch(s.name, term) ||
        s.children.some((ss) => matchesCategorySearch(ss.name, term))
    );
  }, [activeMainNode, subSearch]);

  const filteredSidebarCategories = useMemo(() => {
    const term = sidebarSearch.trim();
    if (!term) return categories;
    return categories
      .map((main) => {
        const mainMatch = matchesCategorySearch(main.name, term);
        const matchedSubs = main.children
          .map((sub) => {
            const subMatch = matchesCategorySearch(sub.name, term);
            const matchedSubSubs = sub.children.filter((ss) =>
              matchesCategorySearch(ss.name, term)
            );
            if (subMatch) return sub;
            if (matchedSubSubs.length > 0) {
              return { ...sub, children: matchedSubSubs };
            }
            return null;
          })
          .filter((s): s is NonNullable<typeof s> => s !== null);
        if (mainMatch && matchedSubs.length === 0) return main;
        if (matchedSubs.length > 0) return { ...main, children: matchedSubs };
        return null;
      })
      .filter((m): m is NonNullable<typeof m> => m !== null);
  }, [categories, sidebarSearch]);

  const activeScopeLabel =
    selection.pod_podkategorija ||
    selection.podkategorija ||
    selection.kategorija;

  const pageNumbers = useMemo(
    () => getPaginationRange(page, totalPages),
    [page, totalPages]
  );

  const drawerMainNode = useMemo(
    () => categories.find((c) => c.name === drawerMainName) ?? null,
    [categories, drawerMainName]
  );

  const drawerSubNode = useMemo(
    () => drawerMainNode?.children.find((s) => s.name === drawerSubName) ?? null,
    [drawerMainNode, drawerSubName]
  );

  const applyFromDrawer = (next: CategorySelection) => {
    onSelectCategory(next);
    onCloseMobileDrawer();
  };

  return (
    <section
      id="katalog"
      aria-labelledby="catalog-heading"
      className="scroll-mt-24 py-16 lg:py-22 bg-[#0A0908] border-b border-[#262320]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Top Catalog Header */}
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-5 mb-7">
          <div>
            <SectionEyebrow label="ОНЛАЈН КАТАЛОГ" />
            <h2
              id="catalog-heading"
              className="mt-3 font-display text-4xl sm:text-5xl font-bold uppercase tracking-tight leading-none text-white"
            >
              ПРОДАВНИЦА
              <SquareDot color="orange" />
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#9B958F]">
              {activeMainNode
                ? `Прегледувате категорија „${activeScopeLabel}“. Пребарајте или изберете поткатегорија подолу.`
                : `Изберете една од главните категории подолу за да ги отворите производите (${formatCount(totalArticles)} артикли · ${formatCount(totalSkus)} димензии).`}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              data-testid="mobile-categories-drawer-trigger"
              onClick={onOpenMobileDrawer}
              className="lg:hidden inline-flex items-center justify-center gap-2 px-4 py-3 rounded-md bg-[#141210] border border-[#F26522]/60 text-sm font-bold text-white cursor-pointer"
            >
              <Filter className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
              <span>Категории</span>
            </button>

            {activeMainNode && (
              <button
                type="button"
                data-testid="back-to-categories-btn"
                onClick={onResetFilters}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#141210] border border-[#262320] hover:border-[#F26522] text-sm font-semibold text-[#E5E0DA] hover:text-white cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
                <span>Назад кон категории</span>
              </button>
            )}
          </div>
        </div>

        {/* ============================================================
            VIEW A: NO CATEGORY CLICKED YET -> 3 AI-ILLUSTRATED MAIN
            CATEGORY CARDS ONLY (ZERO PRODUCTS SHOWN)
           ============================================================ */}
        {!activeMainNode ? (
          <div data-testid="select-category-prompt" className="space-y-6">
            <div
              data-testid="catalog-main-categories"
              className="grid grid-cols-1 md:grid-cols-3 gap-6"
            >
              {categories.map((cat) => {
                const isOwn = cat.name === 'Наши производи';
                const imgSrc = MAIN_CATEGORY_IMAGES[cat.name];

                return (
                  <button
                    key={cat.name}
                    type="button"
                    data-testid={`catalog-main-tab-${cat.name}`}
                    onClick={() =>
                      onSelectCategory({
                        kategorija: cat.name,
                        podkategorija: '',
                        pod_podkategorija: '',
                      })
                    }
                    className={`group relative rounded-2xl overflow-hidden bg-[#141210] border text-left flex flex-col justify-between transition-all duration-200 cursor-pointer ${
                      isOwn
                        ? 'border-[#F26522]/65 hover:border-[#F26522] shadow-lg shadow-[#F26522]/10'
                        : 'border-[#262320] hover:border-[#F26522]'
                    }`}
                  >
                    {/* AI-Generated Visual Cover */}
                    <div className="relative h-56 sm:h-60 w-full overflow-hidden border-b border-[#262320]">
                      {imgSrc && (
                        <img
                          src={imgSrc}
                          alt={cat.name}
                          className="w-full h-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#141210] via-[#0A0908]/45 to-transparent" />

                      {isOwn && (
                        <span className="absolute top-3.5 left-3.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F26522] text-[#0A0908] text-xs font-bold uppercase tracking-wider shadow">
                          <Star className="w-3.5 h-3.5 fill-[#0A0908]" aria-hidden="true" />
                          <span>Сопствено производство</span>
                        </span>
                      )}

                      <span className="absolute top-3.5 right-3.5 px-3 py-1 rounded-md bg-[#0A0908]/85 border border-[#2F2B27] text-xs font-bold text-[#F26522] tabular-nums">
                        {formatCount(cat.article_count)} артикли
                      </span>
                    </div>

                    {/* Card Details */}
                    <div className="p-6 flex-1 flex flex-col justify-between">
                      <div>
                        <h3 className="font-display text-3xl font-bold uppercase tracking-tight text-white group-hover:text-[#F26522] transition-colors">
                          {cat.name}
                        </h3>
                        <p className="mt-2 text-sm text-[#9B958F] leading-relaxed">
                          {MAIN_CATEGORY_SUBTITLES[cat.name] || ''}
                        </p>
                        <div className="mt-3 text-xs font-semibold text-[#C8C2BC] tabular-nums">
                          {cat.children.length} поткатегории ·{' '}
                          {formatCount(cat.sku_count)} димензии и варијанти
                        </div>
                      </div>

                      <div className="mt-5 pt-4 border-t border-[#262320] flex items-center justify-between text-sm font-bold text-[#F26522]">
                        <span>Отвори {cat.name}</span>
                        <ArrowRight
                          className="w-4 h-4 transition-transform group-hover:translate-x-1"
                          aria-hidden="true"
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          /* ============================================================
             VIEW B: CATEGORY CLICKED -> SWITCHER + CATEGORY BANNER +
             DEDICATED CATEGORY SEARCH BAR + CLAMPED BIG SUBCATEGORIES +
             LIVE FILTERED PRODUCTS
             ============================================================ */
          <>
            {/* Quick Department Switcher Bar */}
            <div
              data-testid="catalog-main-categories"
              className="mb-5 flex flex-wrap items-center gap-2.5"
            >
              {categories.map((cat) => {
                const isOwn = cat.name === 'Наши производи';
                const isSelected = selection.kategorija === cat.name;
                return (
                  <button
                    key={cat.name}
                    type="button"
                    data-testid={`catalog-main-tab-${cat.name}`}
                    onClick={() =>
                      onSelectCategory({
                        kategorija: cat.name,
                        podkategorija: '',
                        pod_podkategorija: '',
                      })
                    }
                    className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm sm:text-base font-bold border transition-all cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'bg-[#F26522] border-[#F26522] text-[#0A0908] shadow-md shadow-[#F26522]/25'
                        : isOwn
                          ? 'bg-[#1D1510] border-[#F26522]/60 text-[#FF8C52] hover:bg-[#F26522] hover:text-[#0A0908]'
                          : 'bg-[#141210] border-[#262320] text-[#E5E0DA] hover:border-[#F26522]'
                    }`}
                  >
                    {isOwn && (
                      <Star
                        className={`w-4 h-4 shrink-0 ${
                          isSelected
                            ? 'fill-[#0A0908] text-[#0A0908]'
                            : 'fill-[#F26522] text-[#F26522]'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                    <span>{cat.name}</span>
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded-full tabular-nums ${
                        isSelected
                          ? 'bg-[#0A0908]/20 text-[#0A0908]'
                          : 'bg-[#262320] text-[#C8C2BC]'
                      }`}
                    >
                      {formatCount(cat.article_count)}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Unified Active Category Panel (AI Banner + Dedicated Category Search + Big Clamped Subcategories) */}
            <div
              data-testid="unified-category-panel"
              className="rounded-2xl bg-[#141210] border border-[#262320] overflow-hidden mb-7"
            >
              {/* Active Category AI Visual Header + Dedicated Category Search Bar */}
              <div className="relative border-b border-[#262320] overflow-hidden">
                {MAIN_CATEGORY_IMAGES[activeMainNode.name] && (
                  <img
                    src={MAIN_CATEGORY_IMAGES[activeMainNode.name]}
                    alt={activeMainNode.name}
                    className="absolute inset-0 w-full h-full object-cover object-center opacity-35"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-r from-[#0F0D0B]/95 via-[#0F0D0B]/88 to-[#0F0D0B]/75" />

                <div className="relative z-10 p-5 sm:p-6 space-y-4">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="font-display text-2xl sm:text-3xl font-bold uppercase tracking-wide text-white">
                          {activeScopeLabel}
                        </h3>
                        <span className="text-xs sm:text-sm font-bold px-2.5 py-1 rounded-md bg-[#0A0908]/85 border border-[#F26522]/45 text-[#F26522] tabular-nums">
                          {formatCount(totalResults)} артикли
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-[#C8C2BC] mt-1">
                        {activeMainNode.children.length} поткатегории во{' '}
                        {activeMainNode.name}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSubPanelExpanded((prev) => !prev)}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0A0908]/85 border border-[#2F2B27] hover:border-[#F26522] text-sm font-semibold text-white cursor-pointer whitespace-nowrap self-start md:self-auto"
                    >
                      <span>
                        {subPanelExpanded
                          ? 'Собери поткатегории'
                          : 'Прикажи поткатегории'}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#F26522] transition-transform ${
                          subPanelExpanded ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  </div>

                  {/* DEDICATED SEARCH BAR FOR THE CLICKED CATEGORY + SORT */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <div className="relative flex-1">
                      <Search
                        className="w-5 h-5 text-[#F26522] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        data-testid="catalog-search-input"
                        value={searchQuery}
                        onChange={(e) => onSearchChange(e.target.value)}
                        placeholder={`Пребарај во ${activeScopeLabel} (по шифра, назив или димензија)...`}
                        aria-label={`Пребарај во ${activeScopeLabel}`}
                        className="w-full pl-11 pr-10 py-3.5 rounded-xl bg-[#0A0908]/95 border border-[#3A3530] hover:border-[#F26522]/70 focus:border-[#F26522] text-sm sm:text-base text-white placeholder:text-[#8A837C] outline-none transition-colors shadow-inner"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => onSearchChange('')}
                          aria-label="Исчисти пребарување"
                          className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#9B958F] hover:text-white cursor-pointer"
                        >
                          <X className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    <label className="sr-only" htmlFor="catalog-sort">
                      Подреди производи
                    </label>
                    <select
                      id="catalog-sort"
                      data-testid="catalog-sort-select"
                      value={sortBy}
                      onChange={(e) => onSortChange(e.target.value as SortOption)}
                      className="px-4 py-3.5 rounded-xl bg-[#0A0908]/95 border border-[#3A3530] hover:border-[#F26522]/70 focus:border-[#F26522] text-sm font-medium text-[#F5F3F0] outline-none cursor-pointer sm:w-56"
                    >
                      <option value="">Препорачани</option>
                      <option value="price_asc">Цена: ниска → висока</option>
                      <option value="price_desc">Цена: висока → ниска</option>
                      <option value="name_asc">Назив: А → Ш</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Clamped Big Subcategories Panel */}
              {subPanelExpanded && (
                <div className="p-4 sm:p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <span className="font-display text-lg sm:text-xl font-bold uppercase tracking-wide text-white">
                      Поткатегории во {activeMainNode.name}
                    </span>

                    {activeMainNode.children.length > 8 && (
                      <div className="relative w-full sm:w-72">
                        <Search
                          className="w-4 h-4 text-[#9B958F] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          type="search"
                          value={subSearch}
                          onChange={(e) => setSubSearch(e.target.value)}
                          placeholder="Брз филтер на поткатегории..."
                          aria-label="Филтрирај поткатегории"
                          className="w-full pl-9 pr-8 py-2 rounded-lg bg-[#0A0908] border border-[#2C2824] focus:border-[#F26522] text-sm text-white placeholder:text-[#7A746E] outline-none"
                        />
                        {subSearch && (
                          <button
                            type="button"
                            onClick={() => setSubSearch('')}
                            aria-label="Исчисти филтер на поткатегории"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9B958F] hover:text-white cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Bigger, Readable Clamped Subcategories Grid */}
                  <div
                    data-testid="clamped-subcategories-grid"
                    className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 max-h-[360px] overflow-y-auto pr-1"
                  >
                    {visibleSubcategories.map((sub) => {
                      const isSubSelected =
                        selection.kategorija === activeMainNode.name &&
                        selection.podkategorija === sub.name;

                      return (
                        <button
                          key={sub.name}
                          type="button"
                          data-testid={`subcat-btn-${sub.name}`}
                          onClick={() =>
                            onSelectCategory({
                              kategorija: activeMainNode.name,
                              podkategorija: sub.name,
                              pod_podkategorija: '',
                            })
                          }
                          className={`flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                            isSubSelected
                              ? 'bg-[#F26522] border-[#F26522] text-[#0A0908] shadow-md shadow-[#F26522]/20'
                              : 'bg-[#0F0D0B] border-[#262320] hover:border-[#F26522] hover:bg-[#191613] text-[#F5F3F0]'
                          }`}
                        >
                          <span className="text-sm sm:text-[15px] font-semibold leading-snug">
                            {sub.name}
                          </span>
                          <span
                            className={`text-xs sm:text-sm font-bold px-2 py-0.5 rounded-md tabular-nums shrink-0 ${
                              isSubSelected
                                ? 'bg-[#0A0908]/20 text-[#0A0908]'
                                : 'bg-[#1D1916] text-[#F26522]'
                            }`}
                          >
                            {formatCount(sub.article_count)}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Sub-Subcategories Row */}
                  {activeSubNode && activeSubNode.children.length > 0 && (
                    <div
                      data-testid="clamped-subsubcategories-bar"
                      className="pt-4 border-t border-[#262320]"
                    >
                      <div className="text-xs sm:text-sm font-bold uppercase tracking-wider text-[#F26522] mb-3">
                        {activeSubNode.name} — Избери подгрупа:
                      </div>
                      <div className="flex flex-wrap gap-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            onSelectCategory({
                              kategorija: activeMainNode.name,
                              podkategorija: activeSubNode.name,
                              pod_podkategorija: '',
                            })
                          }
                          className={`px-4 py-2.5 rounded-lg text-sm font-semibold border transition-colors cursor-pointer ${
                            !selection.pod_podkategorija
                              ? 'bg-[#F26522] border-[#F26522] text-[#0A0908]'
                              : 'bg-[#0F0D0B] border-[#2C2824] text-[#D5CFC9] hover:border-[#F26522] hover:text-white'
                          }`}
                        >
                          Сите во {activeSubNode.name} (
                          {formatCount(activeSubNode.article_count)})
                        </button>

                        {activeSubNode.children.map((subSub) => {
                          const isActiveSubSub =
                            selection.pod_podkategorija === subSub.name;

                          return (
                            <button
                              key={subSub.name}
                              type="button"
                              data-testid={`subsubcat-btn-${subSub.name}`}
                              onClick={() =>
                                onSelectCategory({
                                  kategorija: activeMainNode.name,
                                  podkategorija: activeSubNode.name,
                                  pod_podkategorija: subSub.name,
                                })
                              }
                              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold border transition-colors cursor-pointer ${
                                isActiveSubSub
                                  ? 'bg-[#F26522] border-[#F26522] text-[#0A0908]'
                                  : 'bg-[#0F0D0B] border-[#2C2824] text-[#E5E0DA] hover:border-[#F26522] hover:text-white'
                              }`}
                            >
                              <span>{subSub.name}</span>
                              <span
                                className={`text-xs font-bold tabular-nums ${
                                  isActiveSubSub
                                    ? 'text-[#0A0908]/80'
                                    : 'text-[#F26522]'
                                }`}
                              >
                                ({formatCount(subSub.article_count)})
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Breadcrumbs + Reset Bar */}
            <div
              data-testid="catalog-breadcrumbs"
              className="mb-6 px-4 py-3.5 rounded-xl bg-[#141210] border border-[#262320] flex flex-wrap items-center justify-between gap-3"
            >
              <nav
                aria-label="Навигациска патека"
                className="flex flex-wrap items-center gap-1.5 text-sm"
              >
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="text-[#9B958F] hover:text-white cursor-pointer transition-colors"
                >
                  Почетна
                </button>

                <ChevronRight
                  className="w-4 h-4 text-[#524C46]"
                  aria-hidden="true"
                />
                <button
                  type="button"
                  onClick={() =>
                    onSelectCategory({
                      kategorija: selection.kategorija,
                      podkategorija: '',
                      pod_podkategorija: '',
                    })
                  }
                  className={`cursor-pointer transition-colors ${
                    !selection.podkategorija
                      ? 'text-[#F26522] font-bold'
                      : 'text-[#D5CFC9] hover:text-white'
                  }`}
                >
                  {selection.kategorija}
                </button>

                {selection.podkategorija && (
                  <>
                    <ChevronRight
                      className="w-4 h-4 text-[#524C46]"
                      aria-hidden="true"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onSelectCategory({
                          kategorija: selection.kategorija,
                          podkategorija: selection.podkategorija,
                          pod_podkategorija: '',
                        })
                      }
                      className={`cursor-pointer transition-colors ${
                        !selection.pod_podkategorija
                          ? 'text-[#F26522] font-bold'
                          : 'text-[#D5CFC9] hover:text-white'
                      }`}
                    >
                      {selection.podkategorija}
                    </button>
                  </>
                )}

                {selection.pod_podkategorija && (
                  <>
                    <ChevronRight
                      className="w-4 h-4 text-[#524C46]"
                      aria-hidden="true"
                    />
                    <span className="text-[#F26522] font-bold">
                      {selection.pod_podkategorija}
                    </span>
                  </>
                )}

                {searchQuery.trim() && (
                  <>
                    <ChevronRight
                      className="w-4 h-4 text-[#524C46]"
                      aria-hidden="true"
                    />
                    <span className="text-white font-semibold">
                      Пребарување: „{searchQuery.trim()}“
                    </span>
                  </>
                )}
              </nav>

              <div className="flex items-center gap-4">
                <span
                  data-testid="catalog-count"
                  className="text-sm text-[#9B958F] tabular-nums"
                >
                  Вкупно{' '}
                  <span className="text-white font-bold">
                    {formatCount(totalResults)}
                  </span>{' '}
                  артикли
                </span>

                <button
                  type="button"
                  data-testid="reset-filters-btn"
                  onClick={onResetFilters}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1B1815] border border-[#F26522]/50 hover:bg-[#F26522] text-xs font-bold text-[#F26522] hover:text-[#0A0908] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Исчисти филтри</span>
                </button>
              </div>
            </div>

            {/* Product Area: Sticky Left 3-Level Accordion Sidebar (Desktop) + Product Grid */}
            {shouldShowProducts && (
              <div className="flex flex-col lg:flex-row items-start gap-6">
                {/* Desktop Sticky 3-Level Category Accordion */}
                <aside
                  aria-label="Дрво на категории"
                  data-testid="catalog-left-sidebar"
                  className="hidden lg:flex flex-col w-72 shrink-0 sticky top-[128px] max-h-[calc(100vh-148px)] rounded-xl bg-[#141210] border border-[#262320] overflow-hidden"
                >
                  <div className="p-3.5 border-b border-[#262320] space-y-2.5 shrink-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-base font-bold uppercase tracking-wide text-white">
                        Категории
                      </span>
                      <span className="text-[11px] font-semibold text-[#9B958F] tabular-nums">
                        {formatCount(totalArticles)} арт.
                      </span>
                    </div>
                    <div className="relative">
                      <Search
                        className="w-3.5 h-3.5 text-[#8A837C] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        data-testid="sidebar-category-filter"
                        value={sidebarSearch}
                        onChange={(e) => setSidebarSearch(e.target.value)}
                        placeholder="Филтрирај (пр. тример, цевки)..."
                        aria-label="Филтрирај дрво на категории"
                        className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-[#0A0908] border border-[#2C2824] focus:border-[#F26522] text-xs text-white placeholder:text-[#7A746E] outline-none"
                      />
                      {sidebarSearch && (
                        <button
                          type="button"
                          onClick={() => setSidebarSearch('')}
                          aria-label="Исчисти филтер"
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-[#9B958F] hover:text-white cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
                    {filteredSidebarCategories.map((main) => {
                      const isMainOpen =
                        Boolean(sidebarSearch.trim()) || expandedMain === main.name;
                      const isMainActive = selection.kategorija === main.name;
                      const isOwn = main.name === 'Наши производи';

                      return (
                        <div key={main.name} className="rounded-lg bg-[#0F0D0B] border border-[#221F1C]">
                          <div className="flex items-center">
                            <button
                              type="button"
                              onClick={() => {
                                setExpandedMain(main.name);
                                onSelectCategory({
                                  kategorija: main.name,
                                  podkategorija: '',
                                  pod_podkategorija: '',
                                });
                              }}
                              className={`flex-1 flex items-center justify-between gap-2 px-3 py-2.5 text-left text-xs font-bold transition-colors cursor-pointer ${
                                isMainActive && !selection.podkategorija
                                  ? 'text-[#F26522]'
                                  : isOwn
                                    ? 'text-[#FF8C52] hover:text-[#F26522]'
                                    : 'text-white hover:text-[#F26522]'
                              }`}
                            >
                              <span className="truncate">{main.name}</span>
                              <span className="text-[11px] font-semibold text-[#8A837C] tabular-nums shrink-0">
                                {formatCount(main.article_count)}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedMain((prev) => (prev === main.name ? '' : main.name))
                              }
                              aria-label={`Прошири ${main.name}`}
                              className="px-2 py-2.5 text-[#8A837C] hover:text-white cursor-pointer"
                            >
                              <ChevronDown
                                className={`w-3.5 h-3.5 transition-transform ${
                                  isMainOpen ? 'rotate-180' : ''
                                }`}
                                aria-hidden="true"
                              />
                            </button>
                          </div>

                          {isMainOpen && (
                            <div className="px-2 pb-2 space-y-0.5 border-t border-[#1F1C19] pt-1.5">
                              {main.children.map((sub) => {
                                const isSubOpen =
                                  Boolean(sidebarSearch.trim()) ||
                                  (isMainActive && expandedSub === sub.name) ||
                                  selection.podkategorija === sub.name;
                                const isSubActive =
                                  isMainActive && selection.podkategorija === sub.name;

                                return (
                                  <div key={sub.name}>
                                    <div className="flex items-center rounded-md hover:bg-[#191613]">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setExpandedMain(main.name);
                                          setExpandedSub(sub.name);
                                          onSelectCategory({
                                            kategorija: main.name,
                                            podkategorija: sub.name,
                                            pod_podkategorija: '',
                                          });
                                        }}
                                        className={`flex-1 flex items-baseline justify-between gap-1.5 px-2 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                                          isSubActive && !selection.pod_podkategorija
                                            ? 'text-[#F26522] font-bold'
                                            : isSubActive
                                              ? 'text-white font-semibold'
                                              : 'text-[#D5CFC9] hover:text-white'
                                        }`}
                                      >
                                        <span className="leading-snug">{sub.name}</span>
                                        <span className="text-[11px] text-[#7A746E] tabular-nums shrink-0">
                                          {formatCount(sub.article_count)}
                                        </span>
                                      </button>
                                      {sub.children.length > 0 && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setExpandedSub((prev) =>
                                              prev === sub.name ? '' : sub.name
                                            )
                                          }
                                          aria-label={`Прошири ${sub.name}`}
                                          className="px-1.5 py-1.5 text-[#7A746E] hover:text-white cursor-pointer shrink-0"
                                        >
                                          <ChevronDown
                                            className={`w-3 h-3 transition-transform ${
                                              isSubOpen ? 'rotate-180' : ''
                                            }`}
                                            aria-hidden="true"
                                          />
                                        </button>
                                      )}
                                    </div>

                                    {isSubOpen && sub.children.length > 0 && (
                                      <ul className="pl-3 pr-1 py-1 space-y-0.5 border-l border-[#262320] ml-2.5">
                                        {sub.children.map((subSub) => {
                                          const isSubSubActive =
                                            isSubActive &&
                                            selection.pod_podkategorija === subSub.name;
                                          return (
                                            <li key={subSub.name}>
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setExpandedMain(main.name);
                                                  setExpandedSub(sub.name);
                                                  onSelectCategory({
                                                    kategorija: main.name,
                                                    podkategorija: sub.name,
                                                    pod_podkategorija: subSub.name,
                                                  });
                                                }}
                                                className={`w-full flex items-baseline justify-between gap-1.5 px-2 py-1 rounded text-left text-[11.5px] transition-colors cursor-pointer ${
                                                  isSubSubActive
                                                    ? 'bg-[#F26522]/20 text-[#FF8C52] font-semibold'
                                                    : 'text-[#9B958F] hover:bg-[#191613] hover:text-white'
                                                }`}
                                              >
                                                <span className="leading-snug">{subSub.name}</span>
                                                <span className="text-[10.5px] opacity-75 tabular-nums shrink-0">
                                                  {formatCount(subSub.article_count)}
                                                </span>
                                              </button>
                                            </li>
                                          );
                                        })}
                                      </ul>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </aside>

                {/* Main Product Grid Column */}
                <div className="flex-1 min-w-0 w-full">
                {error ? (
                  <div className="rounded-xl bg-[#241614] border border-[#522D28] p-8 text-center">
                    <p className="font-display text-xl uppercase text-[#F59E8B]">
                      {error}
                    </p>
                    <button
                      type="button"
                      onClick={onRetry}
                      className="mt-4 px-5 py-2.5 rounded-md bg-[#F26522] text-[#0A0908] text-xs font-bold uppercase tracking-wider cursor-pointer"
                    >
                      Обиди се повторно
                    </button>
                  </div>
                ) : loading ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                    {Array.from({ length: 6 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl bg-[#141210] border border-[#262320] p-4 animate-pulse"
                      >
                        <div className="aspect-[4/3] rounded-lg bg-[#1B1815] mb-4" />
                        <div className="h-3 w-24 bg-[#1B1815] rounded mb-2" />
                        <div className="h-5 w-4/5 bg-[#1B1815] rounded mb-2" />
                        <div className="h-4 w-1/2 bg-[#1B1815] rounded mb-4" />
                        <div className="h-10 w-full bg-[#1B1815] rounded" />
                      </div>
                    ))}
                  </div>
                ) : products.length === 0 ? (
                  <div className="rounded-xl bg-[#141210] border border-[#262320] p-12 text-center">
                    <p className="font-display text-2xl uppercase text-white">
                      Не се пронајдени артикли во „{activeScopeLabel}“
                      {searchQuery.trim() ? ` за „${searchQuery.trim()}“` : ''}
                    </p>
                    <p className="mt-2 text-sm text-[#9B958F] max-w-md mx-auto">
                      Пробајте со друга шифра, пократок збор или исчистете го
                      пребарувањето.
                    </p>
                    {searchQuery.trim() ? (
                      <button
                        type="button"
                        onClick={() => onSearchChange('')}
                        className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] text-sm font-bold uppercase tracking-wider cursor-pointer"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                        <span>Исчисти пребарување</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onResetFilters}
                        className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] text-sm font-bold uppercase tracking-wider cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" aria-hidden="true" />
                        <span>Назад кон категории</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <div
                      data-testid="product-grid"
                      className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4"
                    >
                      {products.map((group) => (
                        <GroupedProductCard
                          key={group.parent_sku}
                          group={group}
                          onOpenDetail={onOpenProductDetail}
                          onQuickOrder={onQuickOrder}
                        />
                      ))}
                    </div>

                    {totalPages > 1 && (
                      <nav
                        aria-label="Пагинација на каталог"
                        data-testid="catalog-pagination"
                        className="mt-8 pt-6 border-t border-[#262320] flex flex-col sm:flex-row items-center justify-between gap-4"
                      >
                        <div className="text-sm text-[#9B958F] tabular-nums">
                          Страница{' '}
                          <span className="text-white font-semibold">{page}</span>{' '}
                          од{' '}
                          <span className="text-white font-semibold">
                            {totalPages}
                          </span>{' '}
                          · {formatCount(totalResults)} артикли
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap justify-center">
                          <button
                            type="button"
                            disabled={page <= 1}
                            onClick={() => onPageChange(page - 1)}
                            className="inline-flex items-center gap-1 px-3.5 h-10 rounded-md bg-[#141210] border border-[#262320] hover:border-[#F26522] disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-white cursor-pointer"
                          >
                            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                            <span>Претходна</span>
                          </button>

                          {pageNumbers.map((item, idx) =>
                            item === '...' ? (
                              <span
                                key={`ellipsis-${idx}`}
                                className="px-2 text-xs text-[#7A746E]"
                              >
                                …
                              </span>
                            ) : (
                              <button
                                key={item}
                                type="button"
                                onClick={() => onPageChange(item)}
                                aria-current={item === page ? 'page' : undefined}
                                className={`min-w-[40px] h-10 px-3 rounded-md text-sm font-bold tabular-nums transition-colors cursor-pointer ${
                                  item === page
                                    ? 'bg-[#F26522] text-[#0A0908]'
                                    : 'bg-[#141210] border border-[#262320] hover:border-[#F26522] text-[#D5CFC9]'
                                }`}
                              >
                                {item}
                              </button>
                            )
                          )}

                          <button
                            type="button"
                            disabled={page >= totalPages}
                            onClick={() => onPageChange(page + 1)}
                            className="inline-flex items-center gap-1 px-3.5 h-10 rounded-md bg-[#141210] border border-[#262320] hover:border-[#F26522] disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-white cursor-pointer"
                          >
                            <span>Следна</span>
                            <ChevronRight className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </nav>
                    )}
                  </>
                )}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Mobile Slide-Out Drill-Down Category Drawer */}
      {mobileDrawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Категории"
          data-testid="mobile-category-drawer"
          className="fixed inset-0 z-50 lg:hidden flex bg-black/75 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseMobileDrawer();
          }}
        >
          <div className="w-[90vw] max-w-sm h-full bg-[#110F0D] border-r border-[#262320] flex flex-col shadow-2xl">
            <div className="px-5 py-4 border-b border-[#262320] flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-2xl font-bold uppercase tracking-wide text-white">
                  Категории
                </h3>
                <p className="text-xs text-[#9B958F] tabular-nums">
                  {formatCount(totalArticles)} артикли ({formatCount(totalSkus)}{' '}
                  варијанти)
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseMobileDrawer}
                aria-label="Затвори категории"
                className="w-9 h-9 rounded-md bg-[#1B1815] border border-[#262320] flex items-center justify-center text-[#C8C2BC] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {categories.length === 0 ? (
                <div className="py-10 flex items-center justify-center text-[#9B958F]">
                  <Loader2 className="w-5 h-5 animate-spin mr-2" />
                  <span className="text-sm">Се вчитуваат категории...</span>
                </div>
              ) : !drawerMainNode ? (
                <>
                  {categories.map((main) => {
                    const isOwn = main.name === 'Наши производи';
                    return (
                      <button
                        key={main.name}
                        type="button"
                        onClick={() => setDrawerMainName(main.name)}
                        className={`w-full flex items-center justify-between gap-3 px-4 py-4 rounded-xl border text-left cursor-pointer ${
                          isOwn
                            ? 'bg-[#1B1510] border-[#F26522]/60 text-white'
                            : 'bg-[#141210] border-[#262320] text-[#F5F3F0]'
                        }`}
                      >
                        <span className="flex items-center gap-2 font-bold text-base">
                          {isOwn && (
                            <Star
                              className="w-4 h-4 fill-[#F26522] text-[#F26522] shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span>{main.name}</span>
                        </span>
                        <span className="flex items-center gap-2 text-sm text-[#9B958F] tabular-nums shrink-0">
                          <span>{formatCount(main.article_count)}</span>
                          <ChevronRight
                            className="w-4 h-4 text-[#F26522]"
                            aria-hidden="true"
                          />
                        </span>
                      </button>
                    );
                  })}
                </>
              ) : !drawerSubNode ? (
                <>
                  <button
                    type="button"
                    onClick={() => setDrawerMainName(null)}
                    className="w-full flex items-center gap-2 px-3 py-2.5 rounded-md text-sm font-bold text-[#F26522] hover:bg-[#1B1815] cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    <span>Назад кон главни категории</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      applyFromDrawer({
                        kategorija: drawerMainNode.name,
                        podkategorija: '',
                        pod_podkategorija: '',
                      })
                    }
                    className="w-full flex items-center justify-between px-4 py-3.5 rounded-xl bg-[#F26522] text-[#0A0908] text-sm font-bold cursor-pointer"
                  >
                    <span>Сите во {drawerMainNode.name}</span>
                    <span className="text-sm tabular-nums">
                      {formatCount(drawerMainNode.article_count)}
                    </span>
                  </button>

                  {drawerMainNode.children.length > 6 && (
                    <div className="relative">
                      <Search
                        className="w-4 h-4 text-[#8A837C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={drawerSubSearch}
                        onChange={(e) => setDrawerSubSearch(e.target.value)}
                        placeholder="Брз филтер (тример, цевки, шраф)..."
                        aria-label="Филтрирај поткатегории"
                        className="w-full pl-9 pr-8 py-2.5 rounded-lg bg-[#0A0908] border border-[#2C2824] focus:border-[#F26522] text-sm text-white placeholder:text-[#7A746E] outline-none"
                      />
                      {drawerSubSearch && (
                        <button
                          type="button"
                          onClick={() => setDrawerSubSearch('')}
                          aria-label="Исчисти филтер"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9B958F] hover:text-white cursor-pointer"
                        >
                          <X className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  )}

                  {drawerMainNode.children
                    .filter(
                      (sub) =>
                        matchesCategorySearch(sub.name, drawerSubSearch) ||
                        sub.children.some((ss) =>
                          matchesCategorySearch(ss.name, drawerSubSearch)
                        )
                    )
                    .map((sub) => (
                    <button
                      key={sub.name}
                      type="button"
                      onClick={() => {
                        setDrawerSubSearch('');
                        setDrawerSubName(sub.name);
                      }}
                      className="w-full flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-[#141210] border border-[#262320] text-left text-[15px] font-medium text-[#F5F3F0] cursor-pointer"
                    >
                      <span className="leading-snug">{sub.name}</span>
                      <span className="flex items-center gap-1.5 text-sm text-[#9B958F] tabular-nums shrink-0">
                        <span>{formatCount(sub.article_count)}</span>
                        <ChevronRight
                          className="w-4 h-4 text-[#F26522]"
                          aria-hidden="true"
                        />
                      </span>
                    </button>
                  ))}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setDrawerSubName(null)}
                    className="w-full flex items-center gap-2 px-3 py-2.5 rounded-md text-sm font-bold text-[#F26522] hover:bg-[#1B1815] cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    <span>Назад кон {drawerMainNode.name}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      applyFromDrawer({
                        kategorija: drawerMainNode.name,
                        podkategorija: drawerSubNode.name,
                        pod_podkategorija: '',
                      })
                    }
                    className="w-full flex items-center justify-between px-4 py-3.5 rounded-xl bg-[#F26522] text-[#0A0908] text-sm font-bold cursor-pointer"
                  >
                    <span className="text-left leading-snug">
                      Сите во {drawerSubNode.name}
                    </span>
                    <span className="text-sm tabular-nums shrink-0 ml-2">
                      {formatCount(drawerSubNode.article_count)}
                    </span>
                  </button>

                  {drawerSubNode.children.map((subSub) => {
                    const isActive =
                      selection.kategorija === drawerMainNode.name &&
                      selection.podkategorija === drawerSubNode.name &&
                      selection.pod_podkategorija === subSub.name;

                    return (
                      <button
                        key={subSub.name}
                        type="button"
                        onClick={() =>
                          applyFromDrawer({
                            kategorija: drawerMainNode.name,
                            podkategorija: drawerSubNode.name,
                            pod_podkategorija: subSub.name,
                          })
                        }
                        className={`w-full flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl border text-left text-[15px] font-medium cursor-pointer ${
                          isActive
                            ? 'bg-[#F26522]/20 border-[#F26522] text-[#FF8C52] font-bold'
                            : 'bg-[#141210] border-[#262320] text-[#E5E0DA]'
                        }`}
                      >
                        <span className="leading-snug">{subSub.name}</span>
                        <span className="text-sm text-[#9B958F] tabular-nums shrink-0">
                          {formatCount(subSub.article_count)}
                        </span>
                      </button>
                    );
                  })}
                </>
              )}
            </div>

            {selection.kategorija && (
              <div className="p-4 border-t border-[#262320]">
                <button
                  type="button"
                  onClick={() => {
                    onResetFilters();
                    onCloseMobileDrawer();
                  }}
                  className="w-full py-3 rounded-lg bg-[#1B1815] border border-[#F26522]/50 text-sm font-bold text-[#F26522] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  <span>Исчисти филтри</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
