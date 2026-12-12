import { useMemo } from 'react';
import {
  Check,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Star,
  X,
} from 'lucide-react';
import {
  CATEGORIES,
  CATEGORY_MAP,
  PRODUCTS,
  type CategoryId,
  type Product,
  type SortOption,
  type StoreMode,
} from '../data/catalog';
import {
  filterAndSortProducts,
  formatEur,
  getCategoryCounts,
} from '../utils/storeLogic';
import { useCart } from '../context/CartContext';
import { CategoryIcon } from './CategoryIcon';
import { SectionEyebrow, SquareDot } from './SectionUI';

interface StoreCatalogProps {
  storeMode: StoreMode;
  activeCategory: CategoryId;
  searchQuery: string;
  sortBy: SortOption;
  onStoreModeChange: (mode: StoreMode) => void;
  onCategoryChange: (category: CategoryId) => void;
  onSearchChange: (q: string) => void;
  onSortChange: (sort: SortOption) => void;
  onOpenProductDetail: (product: Product) => void;
  onQuickOrder: (product: Product) => void;
}

const STORE_MODE_TABS: { id: StoreMode; label: string }[] = [
  { id: 'all', label: 'Цела продавница' },
  { id: 'own-production', label: '★ Наше производство (Тули и блокови)' },
  { id: 'machines', label: 'Машини & Моторни алати' },
  { id: 'hardware', label: 'Железарија & Секојдневни алати' },
];

const CATEGORY_COUNTS = getCategoryCounts(PRODUCTS);

export function StoreCatalog({
  storeMode,
  activeCategory,
  searchQuery,
  sortBy,
  onStoreModeChange,
  onCategoryChange,
  onSearchChange,
  onSortChange,
  onOpenProductDetail,
  onQuickOrder,
}: StoreCatalogProps) {
  const { addItem, incrementItem, decrementItem, getItemQuantity } = useCart();

  const filteredProducts = useMemo(
    () =>
      filterAndSortProducts(PRODUCTS, {
        storeMode,
        category: activeCategory,
        searchQuery,
        sortBy,
      }),
    [storeMode, activeCategory, searchQuery, sortBy]
  );

  const handleResetFilters = () => {
    onStoreModeChange('all');
    onCategoryChange('all');
    onSearchChange('');
    onSortChange('featured');
  };

  return (
    <section
      id="katalog"
      aria-labelledby="catalog-heading"
      className="scroll-mt-20 py-18 lg:py-24 bg-[#0A0908] border-b border-[#262320]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header Row: Title + Live Search & Sort */}
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6 mb-8">
          <div>
            <SectionEyebrow label="КАТАЛОГ ПО КАТЕГОРИИ" />
            <h2
              id="catalog-heading"
              className="mt-3 font-display text-4xl sm:text-5xl font-bold uppercase tracking-tight leading-none text-white"
            >
              СИТЕ ПРОИЗВОДИ
              <SquareDot color="orange" />
            </h2>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto">
            {/* Search Input */}
            <div className="relative flex-1 sm:w-80">
              <Search
                className="w-4 h-4 text-[#9B958F] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Пребарај производ, димензија или категорија..."
                aria-label="Пребарај производ, димензија или категорија"
                className="w-full pl-10 pr-9 py-2.5 rounded-md bg-[#141210] border border-[#262320] hover:border-[#3A3530] focus:border-[#F26522] text-sm text-white placeholder:text-[#7A746E] outline-none transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Исчисти пребарување"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#9B958F] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Sort Select */}
            <label className="sr-only" htmlFor="catalog-sort">
              Подреди производи
            </label>
            <select
              id="catalog-sort"
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value as SortOption)}
              className="px-3.5 py-2.5 rounded-md bg-[#141210] border border-[#262320] hover:border-[#3A3530] focus:border-[#F26522] text-sm text-[#F5F3F0] outline-none cursor-pointer"
            >
              <option value="featured">Препорачани</option>
              <option value="price-asc">Цена: ниска → висока</option>
              <option value="price-desc">Цена: висока → ниска</option>
            </select>
          </div>
        </div>

        {/* Store Mode Quick Segmented Tabs */}
        <div
          role="tablist"
          aria-label="Брз избор на оддел"
          className="flex flex-wrap items-center gap-2 p-1.5 rounded-lg bg-[#141210] border border-[#262320] mb-5"
        >
          {STORE_MODE_TABS.map((tab) => {
            const active = storeMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  onStoreModeChange(tab.id);
                  if (tab.id === 'own-production') {
                    onCategoryChange('own-production');
                  } else if (tab.id === 'all') {
                    onCategoryChange('all');
                  } else {
                    onCategoryChange('all');
                  }
                }}
                className={`px-3.5 py-2 rounded-md text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#F26522] text-[#0A0908]'
                    : 'text-[#C8C2BC] hover:text-white hover:bg-[#1B1815]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Category Filter Pills */}
        <div
          aria-label="Филтер по категорија"
          className="flex flex-wrap items-center gap-2 mb-8"
        >
          {CATEGORIES.map((cat) => {
            const isActive =
              activeCategory === cat.id &&
              (cat.id !== 'all' || storeMode === 'all');
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  onStoreModeChange(cat.id === 'own-production' ? 'own-production' : 'all');
                  onCategoryChange(cat.id);
                }}
                aria-pressed={isActive}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs sm:text-sm font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-[#F26522] border-[#F26522] text-[#0A0908] font-semibold'
                    : cat.highlighted
                      ? 'bg-[#161412] border-[#F26522]/45 text-[#F5F3F0] hover:border-[#F26522]'
                      : 'bg-[#161412] border-[#262320] text-[#C8C2BC] hover:border-[#F26522]/60 hover:text-white'
                }`}
              >
                <CategoryIcon
                  name={cat.icon}
                  className={`w-3.5 h-3.5 ${
                    isActive ? 'text-[#0A0908]' : 'text-[#F26522]'
                  }`}
                />
                <span>{cat.label}</span>
                <span
                  className={`text-[11px] tabular-nums ${
                    isActive ? 'text-[#0A0908]/80 font-bold' : 'text-[#9B958F]'
                  }`}
                >
                  ({CATEGORY_COUNTS[cat.id]})
                </span>
              </button>
            );
          })}
        </div>

        {/* Results Meta Line */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5 text-xs sm:text-sm text-[#9B958F]">
          <div data-testid="catalog-count" className="tabular-nums">
            Прикажани <span className="text-white font-semibold">{filteredProducts.length}</span> од{' '}
            <span className="text-white font-semibold">{PRODUCTS.length}</span> производи
          </div>
          {(activeCategory !== 'all' || storeMode !== 'all' || searchQuery.trim().length > 0) && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F26522] hover:text-[#FF7A38] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Прикажи ги сите производи</span>
            </button>
          )}
        </div>

        {/* Product Grid or Empty State */}
        {filteredProducts.length === 0 ? (
          <div className="rounded-xl bg-[#141210] border border-[#262320] p-12 text-center">
            <p className="font-display text-2xl uppercase text-white">
              Не се пронајдени производи за „{searchQuery}“
            </p>
            <p className="mt-2 text-sm text-[#9B958F] max-w-md mx-auto">
              Пробајте со друг збор, изберете друга категорија или испратете ни барање за
              понуда — на залиха во магацинот имаме преку 1.000 артикли.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] text-sm font-bold uppercase tracking-wider cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Ресетирај филтри</span>
            </button>
          </div>
        ) : (
          <div
            data-testid="product-grid"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
          >
            {filteredProducts.map((product) => {
              const catMeta = CATEGORY_MAP[product.category];
              const qtyInCart = getItemQuantity(product.id);

              return (
                <article
                  key={product.id}
                  className="group rounded-xl bg-[#141210] border border-[#262320] hover:border-[#F26522]/75 transition-all duration-200 p-5 sm:p-6 flex flex-col justify-between"
                >
                  <div>
                    {/* Card Top Row: Category + Stock */}
                    <div className="flex items-center justify-between gap-2 text-xs mb-3.5">
                      {product.isOwnProduction ? (
                        <span className="inline-flex items-center gap-1.5 text-[#F26522] font-semibold min-w-0">
                          <Star className="w-3.5 h-3.5 fill-[#F26522] shrink-0" aria-hidden="true" />
                          <span className="truncate">Наше производство</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[#9B958F] min-w-0">
                          <CategoryIcon
                            name={catMeta.icon}
                            className="w-3.5 h-3.5 text-[#F26522] shrink-0"
                          />
                          <span className="truncate">{catMeta.shortLabel}</span>
                        </span>
                      )}

                      <span className="inline-flex items-center gap-1 text-[#82C992] font-medium shrink-0">
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>На залиха</span>
                      </span>
                    </div>

                    {/* Title (clickable for Product Detail Modal) */}
                    <h3 className="font-display text-xl font-bold uppercase tracking-tight leading-snug text-white">
                      <button
                        type="button"
                        onClick={() => onOpenProductDetail(product)}
                        className="text-left hover:text-[#F26522] transition-colors cursor-pointer"
                      >
                        {product.name}
                      </button>
                    </h3>

                    {/* 2-line Macedonian description */}
                    <p className="mt-2 text-sm text-[#9B958F] leading-relaxed line-clamp-2 min-h-[2.625rem]">
                      {product.description}
                    </p>
                  </div>

                  <div>
                    <div className="my-4 border-t border-[#262320]" />

                    {/* Card Bottom Row: Price + Order & Cart Controls */}
                    <div className="flex items-end justify-between gap-3">
                      <div>
                        <div className="flex items-baseline gap-2">
                          <span className="font-display text-2xl font-bold text-[#F26522] tabular-nums leading-none">
                            {formatEur(product.priceEur)}
                          </span>
                          {product.oldPriceEur && (
                            <span className="text-xs text-[#9B958F] line-through tabular-nums">
                              {formatEur(product.oldPriceEur)}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#9B958F] mt-1">{product.unit}</div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onQuickOrder(product)}
                          aria-label={`Нарачај ${product.name}`}
                          className="px-3.5 h-10 rounded-md bg-[#1B1815] hover:bg-[#24201C] border border-[#2F2B27] hover:border-[#F26522] text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Нарачај
                        </button>

                        {qtyInCart > 0 ? (
                          <div className="inline-flex items-center h-10 rounded-md bg-[#1B1815] border border-[#F26522]">
                            <button
                              type="button"
                              onClick={() => decrementItem(product.id)}
                              aria-label={`Намали количина за ${product.name}`}
                              className="w-8 h-full flex items-center justify-center text-[#F5F3F0] hover:text-[#F26522] cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <span
                              aria-label={`Во кошничка: ${qtyInCart}`}
                              className="min-w-[26px] px-1 text-center text-xs font-bold text-[#F26522] tabular-nums"
                            >
                              {qtyInCart}
                            </span>
                            <button
                              type="button"
                              onClick={() => incrementItem(product.id)}
                              aria-label={`Зголеми количина за ${product.name}`}
                              className="w-8 h-full flex items-center justify-center text-[#F5F3F0] hover:text-[#F26522] cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => addItem(product, 1)}
                            aria-label={`Додај ${product.name} во кошничка`}
                            className="w-10 h-10 rounded-md bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                          >
                            <Plus className="w-5 h-5 stroke-[2.5]" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
