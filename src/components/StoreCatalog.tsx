import { useEffect, useMemo, useState } from 'react';
import {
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
import { useCart } from '../context/CartContext';
import type {
  CategorySelection,
  MainCategoryNode,
  Product,
  SortOption,
} from '../types/store';
import { formatCount, formatProductPrice } from '../utils/storeLogic';
import { ProductImage } from './ProductImage';
import { SectionEyebrow, SquareDot } from './SectionUI';

interface StoreCatalogProps {
  categories: MainCategoryNode[];
  totalCatalogProducts: number;
  selection: CategorySelection;
  searchQuery: string;
  sortBy: SortOption;
  page: number;
  products: Product[];
  totalResults: number;
  totalPages: number;
  loading: boolean;
  error: string | null;
  mobileDrawerOpen: boolean;
  onOpenMobileDrawer: () => void;
  onCloseMobileDrawer: () => void;
  onSelectCategory: (next: CategorySelection) => void;
  onSearchChange: (q: string) => void;
  onSortChange: (sort: SortOption) => void;
  onPageChange: (page: number) => void;
  onResetFilters: () => void;
  onRetry: () => void;
  onOpenProductDetail: (product: Product) => void;
  onQuickOrder: (product: Product) => void;
}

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

export function StoreCatalog({
  categories,
  totalCatalogProducts,
  selection,
  searchQuery,
  sortBy,
  page,
  products,
  totalResults,
  totalPages,
  loading,
  error,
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
  const { addItem, incrementItem, decrementItem, getItemQuantity } = useCart();

  // Desktop 3-level accordion expanded states
  const [expandedMain, setExpandedMain] = useState<Record<string, boolean>>({
    'Наши производи': true,
  });
  const [expandedSub, setExpandedSub] = useState<Record<string, boolean>>({});

  // Mobile drill-down drawer navigation state
  const [drawerMainName, setDrawerMainName] = useState<string | null>(null);
  const [drawerSubName, setDrawerSubName] = useState<string | null>(null);

  // Sync accordion expansion when category changes from navbar/homepage
  useEffect(() => {
    if (selection.kategorija) {
      setExpandedMain((prev) => ({ ...prev, [selection.kategorija]: true }));
    }
    if (selection.kategorija && selection.podkategorija) {
      const key = `${selection.kategorija}::${selection.podkategorija}`;
      setExpandedSub((prev) => ({ ...prev, [key]: true }));
    }
  }, [selection.kategorija, selection.podkategorija]);

  // Sync mobile drill-down when drawer opens
  useEffect(() => {
    if (mobileDrawerOpen) {
      setDrawerMainName(selection.kategorija || null);
      setDrawerSubName(selection.podkategorija || null);
    }
  }, [mobileDrawerOpen, selection.kategorija, selection.podkategorija]);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobileDrawer();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileDrawerOpen, onCloseMobileDrawer]);

  const hasActiveFilters = Boolean(
    selection.kategorija ||
      selection.podkategorija ||
      selection.pod_podkategorija ||
      searchQuery.trim()
  );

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
        {/* Top Catalog Header + Search & Sort */}
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6 mb-6">
          <div>
            <SectionEyebrow label="ОНЛАЈН КАТАЛОГ" />
            <h2
              id="catalog-heading"
              className="mt-3 font-display text-4xl sm:text-5xl font-bold uppercase tracking-tight leading-none text-white"
            >
              ПРОДАВНИЦА
              <SquareDot color="orange" />
            </h2>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto">
            {/* Search by sifra or Macedonian name */}
            <div className="relative flex-1 sm:w-80 lg:w-96">
              <Search
                className="w-4 h-4 text-[#9B958F] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                data-testid="catalog-search-input"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Пребарај по шифра (пр. 4840, 00-110) или назив..."
                aria-label="Пребарај по шифра или назив"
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

            <div className="flex items-center gap-2.5">
              {/* Mobile Filter Drawer Trigger */}
              <button
                type="button"
                data-testid="mobile-categories-drawer-trigger"
                onClick={onOpenMobileDrawer}
                className="lg:hidden flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-[#141210] border border-[#F26522]/60 text-sm font-semibold text-white cursor-pointer"
              >
                <Filter className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
                <span>Категории</span>
                {selection.kategorija && (
                  <span className="w-2 h-2 rounded-full bg-[#F26522]" aria-hidden="true" />
                )}
              </button>

              {/* Sort Select */}
              <label className="sr-only" htmlFor="catalog-sort">
                Подреди производи
              </label>
              <select
                id="catalog-sort"
                data-testid="catalog-sort-select"
                value={sortBy}
                onChange={(e) => onSortChange(e.target.value as SortOption)}
                className="flex-1 sm:flex-none px-3.5 py-2.5 rounded-md bg-[#141210] border border-[#262320] hover:border-[#3A3530] focus:border-[#F26522] text-sm text-[#F5F3F0] outline-none cursor-pointer"
              >
                <option value="">Препорачани</option>
                <option value="price_asc">Цена: ниска → висока</option>
                <option value="price_desc">Цена: висока → ниска</option>
                <option value="name_asc">Назив: А → Ш</option>
              </select>
            </div>
          </div>
        </div>

        {/* Main Categories Quick Selector Bar (directly above products on all viewports) */}
        {categories.length > 0 && (
          <div
            data-testid="catalog-main-categories"
            aria-label="Главни категории во каталог"
            className="mb-5 flex flex-wrap items-center gap-2.5"
          >
            <button
              type="button"
              onClick={() =>
                onSelectCategory({
                  kategorija: '',
                  podkategorija: '',
                  pod_podkategorija: '',
                })
              }
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                !selection.kategorija
                  ? 'bg-[#F26522] border-[#F26522] text-[#0A0908]'
                  : 'bg-[#141210] border-[#262320] text-[#D5CFC9] hover:border-[#F26522]/70 hover:text-white'
              }`}
            >
              <span>Сите артикли</span>
              <span
                className={`text-xs tabular-nums ${
                  !selection.kategorija ? 'text-[#0A0908]/80' : 'text-[#9B958F]'
                }`}
              >
                ({formatCount(totalCatalogProducts)})
              </span>
            </button>

            {categories.map((cat) => {
              const isOwn = cat.name === 'Наши производи';
              const isActive = selection.kategorija === cat.name;
              return (
                <button
                  key={cat.name}
                  type="button"
                  onClick={() =>
                    onSelectCategory({
                      kategorija: cat.name,
                      podkategorija: '',
                      pod_podkategorija: '',
                    })
                  }
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-[#F26522] border-[#F26522] text-[#0A0908]'
                      : isOwn
                        ? 'bg-[#1B1510] border-[#F26522]/60 text-[#FF8C52] hover:bg-[#F26522] hover:text-[#0A0908]'
                        : 'bg-[#141210] border-[#262320] text-[#D5CFC9] hover:border-[#F26522]/70 hover:text-white'
                  }`}
                >
                  {isOwn && (
                    <Star
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isActive
                          ? 'fill-[#0A0908] text-[#0A0908]'
                          : 'fill-[#F26522] text-[#F26522]'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  <span>{cat.name}</span>
                  <span
                    className={`text-xs tabular-nums ${
                      isActive ? 'text-[#0A0908]/80' : 'text-[#9B958F]'
                    }`}
                  >
                    ({formatCount(cat.count)})
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Breadcrumb Bar + Reset Button */}
        <div
          data-testid="catalog-breadcrumbs"
          className="mb-6 px-4 py-3 rounded-lg bg-[#141210] border border-[#262320] flex flex-wrap items-center justify-between gap-3"
        >
          <nav
            aria-label="Навигациска патека"
            className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm"
          >
            <button
              type="button"
              onClick={() =>
                onSelectCategory({
                  kategorija: '',
                  podkategorija: '',
                  pod_podkategorija: '',
                })
              }
              className={`cursor-pointer transition-colors ${
                !selection.kategorija
                  ? 'text-[#F26522] font-semibold'
                  : 'text-[#9B958F] hover:text-white'
              }`}
            >
              Почетна
            </button>

            {selection.kategorija && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-[#524C46]" aria-hidden="true" />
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
                      ? 'text-[#F26522] font-semibold'
                      : 'text-[#C8C2BC] hover:text-white'
                  }`}
                >
                  {selection.kategorija}
                </button>
              </>
            )}

            {selection.podkategorija && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-[#524C46]" aria-hidden="true" />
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
                      ? 'text-[#F26522] font-semibold'
                      : 'text-[#C8C2BC] hover:text-white'
                  }`}
                >
                  {selection.podkategorija}
                </button>
              </>
            )}

            {selection.pod_podkategorija && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-[#524C46]" aria-hidden="true" />
                <span className="text-[#F26522] font-semibold">
                  {selection.pod_podkategorija}
                </span>
              </>
            )}
          </nav>

          <div className="flex items-center gap-4">
            <span
              data-testid="catalog-count"
              className="text-xs text-[#9B958F] tabular-nums"
            >
              Вкупно{' '}
              <span className="text-white font-semibold">
                {formatCount(totalResults)}
              </span>{' '}
              артикли
            </span>

            {hasActiveFilters && (
              <button
                type="button"
                data-testid="reset-filters-btn"
                onClick={onResetFilters}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#1B1815] border border-[#F26522]/50 hover:bg-[#F26522] text-xs font-semibold text-[#F26522] hover:text-[#0A0908] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Исчисти филтри</span>
              </button>
            )}
          </div>
        </div>

        {/* Main 2-Column Catalog Layout: Sticky Left Sidebar + Product Grid */}
        <div className="flex flex-col lg:flex-row items-start gap-6">
          {/* Desktop Sticky 3-Level Accordion Sidebar */}
          <aside
            aria-label="Дрво на категории"
            data-testid="desktop-category-sidebar"
            className="hidden lg:block w-[300px] xl:w-[320px] shrink-0 lg:sticky lg:top-[132px]"
          >
            <div className="rounded-xl bg-[#141210] border border-[#262320] overflow-hidden">
              <div className="px-4 py-3.5 border-b border-[#262320] flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#9B958F]">
                  КАТЕГОРИИ
                </span>
                <span className="text-xs font-semibold text-[#F26522] tabular-nums">
                  {formatCount(totalCatalogProducts)}
                </span>
              </div>

              <div className="p-2.5 max-h-[calc(100vh-210px)] overflow-y-auto space-y-1">
                {/* All products item */}
                <button
                  type="button"
                  onClick={() =>
                    onSelectCategory({
                      kategorija: '',
                      podkategorija: '',
                      pod_podkategorija: '',
                    })
                  }
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                    !selection.kategorija
                      ? 'bg-[#F26522] text-[#0A0908]'
                      : 'text-[#D5CFC9] hover:bg-[#1B1815] hover:text-white'
                  }`}
                >
                  <span>Сите артикли</span>
                  <span
                    className={`text-xs tabular-nums ${
                      !selection.kategorija ? 'text-[#0A0908]/80' : 'text-[#9B958F]'
                    }`}
                  >
                    {formatCount(totalCatalogProducts)}
                  </span>
                </button>

                {/* 3-Level Accordion Tree */}
                {categories.map((main) => {
                  const isOwn = main.name === 'Наши производи';
                  const isMainOpen = Boolean(expandedMain[main.name]);
                  const isMainActive =
                    selection.kategorija === main.name && !selection.podkategorija;

                  return (
                    <div
                      key={main.name}
                      className="rounded-lg border border-transparent"
                    >
                      <div
                        className={`flex items-center rounded-lg transition-colors ${
                          isMainActive
                            ? 'bg-[#F26522] text-[#0A0908]'
                            : selection.kategorija === main.name
                              ? 'bg-[#1D1916] text-white border border-[#F26522]/40'
                              : 'text-[#F5F3F0] hover:bg-[#1B1815]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedMain((prev) => ({
                              ...prev,
                              [main.name]: !prev[main.name],
                            }))
                          }
                          aria-label={`${isMainOpen ? 'Собери' : 'Отвори'} ${main.name}`}
                          className="p-2 shrink-0 cursor-pointer"
                        >
                          <ChevronDown
                            className={`w-4 h-4 transition-transform ${
                              isMainOpen ? '' : '-rotate-90'
                            } ${isMainActive ? 'text-[#0A0908]' : 'text-[#9B958F]'}`}
                            aria-hidden="true"
                          />
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setExpandedMain((prev) => ({ ...prev, [main.name]: true }));
                            onSelectCategory({
                              kategorija: main.name,
                              podkategorija: '',
                              pod_podkategorija: '',
                            });
                          }}
                          className="flex-1 flex items-center justify-between gap-2 py-2 pr-3 text-left text-sm font-semibold cursor-pointer min-w-0"
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            {isOwn && (
                              <Star
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  isMainActive
                                    ? 'fill-[#0A0908] text-[#0A0908]'
                                    : 'fill-[#F26522] text-[#F26522]'
                                }`}
                                aria-hidden="true"
                              />
                            )}
                            <span className="truncate">{main.name}</span>
                          </span>
                          <span
                            className={`text-xs tabular-nums shrink-0 ${
                              isMainActive ? 'text-[#0A0908]/80 font-bold' : 'text-[#9B958F]'
                            }`}
                          >
                            {formatCount(main.count)}
                          </span>
                        </button>
                      </div>

                      {/* Level 2: podkategorija */}
                      {isMainOpen && (
                        <div className="mt-1 ml-3 pl-2.5 border-l border-[#262320] space-y-0.5">
                          {main.children.map((sub) => {
                            const subKey = `${main.name}::${sub.name}`;
                            const isSubOpen = Boolean(expandedSub[subKey]);
                            const isSubActive =
                              selection.kategorija === main.name &&
                              selection.podkategorija === sub.name &&
                              !selection.pod_podkategorija;

                            return (
                              <div key={sub.name}>
                                <div
                                  className={`flex items-center rounded-md transition-colors ${
                                    isSubActive
                                      ? 'bg-[#F26522]/20 text-[#FF8C52] font-semibold'
                                      : selection.podkategorija === sub.name &&
                                          selection.kategorija === main.name
                                        ? 'text-white font-medium'
                                        : 'text-[#C8C2BC] hover:bg-[#1B1815] hover:text-white'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedSub((prev) => ({
                                        ...prev,
                                        [subKey]: !prev[subKey],
                                      }))
                                    }
                                    aria-label={`${isSubOpen ? 'Собери' : 'Отвори'} ${sub.name}`}
                                    className="p-1.5 shrink-0 cursor-pointer"
                                  >
                                    <ChevronDown
                                      className={`w-3.5 h-3.5 transition-transform ${
                                        isSubOpen ? '' : '-rotate-90'
                                      } text-[#7A746E]`}
                                      aria-hidden="true"
                                    />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setExpandedSub((prev) => ({
                                        ...prev,
                                        [subKey]: true,
                                      }));
                                      onSelectCategory({
                                        kategorija: main.name,
                                        podkategorija: sub.name,
                                        pod_podkategorija: '',
                                      });
                                    }}
                                    className="flex-1 flex items-baseline justify-between gap-2 py-1.5 pr-2 text-left text-xs cursor-pointer min-w-0"
                                  >
                                    <span className="leading-snug">{sub.name}</span>
                                    <span className="text-[11px] text-[#7A746E] tabular-nums shrink-0">
                                      {formatCount(sub.count)}
                                    </span>
                                  </button>
                                </div>

                                {/* Level 3: pod_podkategorija */}
                                {isSubOpen && (
                                  <div className="mt-0.5 ml-3 pl-2.5 border-l border-[#262320] space-y-0.5">
                                    {sub.children.map((subSub) => {
                                      const isSubSubActive =
                                        selection.kategorija === main.name &&
                                        selection.podkategorija === sub.name &&
                                        selection.pod_podkategorija === subSub.name;

                                      return (
                                        <button
                                          key={subSub.name}
                                          type="button"
                                          onClick={() =>
                                            onSelectCategory({
                                              kategorija: main.name,
                                              podkategorija: sub.name,
                                              pod_podkategorija: subSub.name,
                                            })
                                          }
                                          className={`w-full flex items-baseline justify-between gap-2 px-2 py-1.5 rounded text-left text-[11.5px] transition-colors cursor-pointer ${
                                            isSubSubActive
                                              ? 'bg-[#F26522] text-[#0A0908] font-bold'
                                              : 'text-[#9B958F] hover:bg-[#1B1815] hover:text-white'
                                          }`}
                                        >
                                          <span className="leading-snug">
                                            {subSub.name}
                                          </span>
                                          <span
                                            className={`text-[10.5px] tabular-nums shrink-0 ${
                                              isSubSubActive
                                                ? 'text-[#0A0908]/80'
                                                : 'text-[#6E6862]'
                                            }`}
                                          >
                                            {formatCount(subSub.count)}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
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
            </div>
          </aside>

          {/* Right: Product Grid + Pagination */}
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
                  Не се пронајдени артикли
                  {searchQuery.trim() ? ` за „${searchQuery.trim()}“` : ''}
                </p>
                <p className="mt-2 text-sm text-[#9B958F] max-w-md mx-auto">
                  Пробајте со друга шифра, пократок збор или исчистете ги активните
                  филтри.
                </p>
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] text-sm font-bold uppercase tracking-wider cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  <span>Исчисти филтри</span>
                </button>
              </div>
            ) : (
              <>
                <div
                  data-testid="product-grid"
                  className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4"
                >
                  {products.map((product) => {
                    const qtyInCart = getItemQuantity(product.id);
                    const isOwn = product.kategorija === 'Наши производи';

                    return (
                      <article
                        key={product.id}
                        data-testid={`product-card-${product.sifra}`}
                        className="group rounded-xl bg-[#141210] border border-[#262320] hover:border-[#F26522]/75 transition-all duration-200 overflow-hidden flex flex-col justify-between"
                      >
                        <div>
                          {/* Product Image Container */}
                          <button
                            type="button"
                            onClick={() => onOpenProductDetail(product)}
                            className="relative block w-full aspect-[4/3] bg-[#100E0C] border-b border-[#262320] overflow-hidden cursor-pointer"
                          >
                            <ProductImage
                              slikaKod={product.slika_kod}
                              sifra={product.sifra}
                              alt={product.naziv_mk}
                              kategorija={product.kategorija}
                              className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]"
                            />

                            {/* Top-left badge: Own production or category */}
                            {isOwn && (
                              <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F26522] text-[#0A0908] text-[10px] font-bold uppercase tracking-wider shadow">
                                <Star
                                  className="w-3 h-3 fill-[#0A0908]"
                                  aria-hidden="true"
                                />
                                <span>Наши производи</span>
                              </span>
                            )}

                            {/* Top-right Шифра pill */}
                            <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-[#0A0908]/90 border border-[#2F2B27] text-[11px] font-mono font-semibold text-[#F5F3F0] tabular-nums">
                              Шифра: {product.sifra}
                            </span>
                          </button>

                          {/* Card Info */}
                          <div className="p-4 pb-0">
                            <div className="text-[11px] text-[#9B958F] truncate mb-1.5">
                              {product.podkategorija} › {product.pod_podkategorija}
                            </div>

                            <h3 className="font-display text-lg font-bold uppercase tracking-tight leading-snug text-white min-h-[3rem] line-clamp-2">
                              <button
                                type="button"
                                onClick={() => onOpenProductDetail(product)}
                                className="text-left hover:text-[#F26522] transition-colors cursor-pointer"
                              >
                                {product.naziv_mk}
                              </button>
                            </h3>

                            <div className="mt-1 text-xs font-mono text-[#9B958F] tabular-nums">
                              Шифра: <span className="text-[#D5CFC9]">{product.sifra}</span>
                            </div>
                          </div>
                        </div>

                        {/* Card Footer: Price + Actions */}
                        <div className="p-4 pt-3">
                          <div className="mb-3 border-t border-[#262320]" />
                          <div className="flex items-end justify-between gap-2.5">
                            <div>
                              <div className="font-display text-2xl font-bold text-[#F26522] tabular-nums leading-none">
                                {formatProductPrice(product.prodcenad)}
                              </div>
                              {product.prodcenad > 0 && (
                                <div className="text-[11px] text-[#7A746E] mt-1">
                                  со ДДВ / ком.
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => onQuickOrder(product)}
                                aria-label={`Нарачај ${product.naziv_mk}`}
                                className="px-3 h-9 rounded-md bg-[#1B1815] hover:bg-[#24201C] border border-[#2F2B27] hover:border-[#F26522] text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
                              >
                                Нарачај
                              </button>

                              {qtyInCart > 0 ? (
                                <div className="inline-flex items-center h-9 rounded-md bg-[#1B1815] border border-[#F26522]">
                                  <button
                                    type="button"
                                    onClick={() => decrementItem(product.id)}
                                    aria-label={`Намали количина за ${product.naziv_mk}`}
                                    className="w-7 h-full flex items-center justify-center text-[#F5F3F0] hover:text-[#F26522] cursor-pointer"
                                  >
                                    <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                  <span className="min-w-[24px] px-1 text-center text-xs font-bold text-[#F26522] tabular-nums">
                                    {qtyInCart}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => incrementItem(product.id)}
                                    aria-label={`Зголеми количина за ${product.naziv_mk}`}
                                    className="w-7 h-full flex items-center justify-center text-[#F5F3F0] hover:text-[#F26522] cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  data-testid={`add-to-cart-${product.sifra}`}
                                  onClick={() => addItem(product, 1)}
                                  aria-label={`Додај ${product.naziv_mk} во кошничка`}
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
                  })}
                </div>

                {/* Pagination Bar */}
                {totalPages > 1 && (
                  <nav
                    aria-label="Пагинација на каталог"
                    data-testid="catalog-pagination"
                    className="mt-8 pt-6 border-t border-[#262320] flex flex-col sm:flex-row items-center justify-between gap-4"
                  >
                    <div className="text-xs text-[#9B958F] tabular-nums">
                      Страница <span className="text-white font-semibold">{page}</span>{' '}
                      од <span className="text-white font-semibold">{totalPages}</span> ·{' '}
                      {formatCount(totalResults)} артикли
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap justify-center">
                      <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => onPageChange(page - 1)}
                        className="inline-flex items-center gap-1 px-3 h-9 rounded-md bg-[#141210] border border-[#262320] hover:border-[#F26522] disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-white cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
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
                            className={`min-w-[36px] h-9 px-2.5 rounded-md text-xs font-bold tabular-nums transition-colors cursor-pointer ${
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
                        className="inline-flex items-center gap-1 px-3 h-9 rounded-md bg-[#141210] border border-[#262320] hover:border-[#F26522] disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-white cursor-pointer"
                      >
                        <span>Следна</span>
                        <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </nav>
                )}
              </>
            )}
          </div>
        </div>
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
          <div className="w-[88vw] max-w-sm h-full bg-[#110F0D] border-r border-[#262320] flex flex-col shadow-2xl">
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-[#262320] flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-xl font-bold uppercase tracking-wide text-white">
                  Категории
                </h3>
                <p className="text-xs text-[#9B958F] tabular-nums">
                  {formatCount(totalCatalogProducts)} активни артикли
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

            {/* Drill-Down Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {categories.length === 0 ? (
                <div className="py-10 flex items-center justify-center text-[#9B958F]">
                  <Loader2 className="w-5 h-5 animate-spin mr-2" />
                  <span className="text-sm">Се вчитуваат категории...</span>
                </div>
              ) : !drawerMainNode ? (
                /* Level 0: Main Categories */
                <>
                  <button
                    type="button"
                    onClick={() =>
                      applyFromDrawer({
                        kategorija: '',
                        podkategorija: '',
                        pod_podkategorija: '',
                      })
                    }
                    className={`w-full flex items-center justify-between px-3.5 py-3 rounded-lg text-sm font-semibold cursor-pointer ${
                      !selection.kategorija
                        ? 'bg-[#F26522] text-[#0A0908]'
                        : 'bg-[#141210] border border-[#262320] text-white'
                    }`}
                  >
                    <span>Сите артикли</span>
                    <span className="text-xs tabular-nums">
                      {formatCount(totalCatalogProducts)}
                    </span>
                  </button>

                  {categories.map((main) => {
                    const isOwn = main.name === 'Наши производи';
                    return (
                      <button
                        key={main.name}
                        type="button"
                        onClick={() => setDrawerMainName(main.name)}
                        className={`w-full flex items-center justify-between gap-3 px-3.5 py-3.5 rounded-lg border text-left cursor-pointer ${
                          isOwn
                            ? 'bg-[#1B1510] border-[#F26522]/60 text-white'
                            : 'bg-[#141210] border-[#262320] text-[#F5F3F0]'
                        }`}
                      >
                        <span className="flex items-center gap-2 font-semibold text-sm">
                          {isOwn && (
                            <Star
                              className="w-4 h-4 fill-[#F26522] text-[#F26522] shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span>{main.name}</span>
                        </span>
                        <span className="flex items-center gap-2 text-xs text-[#9B958F] tabular-nums shrink-0">
                          <span>{formatCount(main.count)}</span>
                          <ChevronRight className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
                        </span>
                      </button>
                    );
                  })}
                </>
              ) : !drawerSubNode ? (
                /* Level 1: Subcategories of drawerMainNode */
                <>
                  <button
                    type="button"
                    onClick={() => setDrawerMainName(null)}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-xs font-semibold text-[#F26522] hover:bg-[#1B1815] cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    <span>Назад кон сите категории</span>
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
                    className="w-full flex items-center justify-between px-3.5 py-3 rounded-lg bg-[#F26522] text-[#0A0908] text-sm font-bold cursor-pointer"
                  >
                    <span>Сите во {drawerMainNode.name}</span>
                    <span className="text-xs tabular-nums">
                      {formatCount(drawerMainNode.count)}
                    </span>
                  </button>

                  {drawerMainNode.children.map((sub) => (
                    <button
                      key={sub.name}
                      type="button"
                      onClick={() => setDrawerSubName(sub.name)}
                      className="w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-lg bg-[#141210] border border-[#262320] text-left text-sm text-[#F5F3F0] cursor-pointer"
                    >
                      <span className="leading-snug">{sub.name}</span>
                      <span className="flex items-center gap-1.5 text-xs text-[#9B958F] tabular-nums shrink-0">
                        <span>{formatCount(sub.count)}</span>
                        <ChevronRight className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
                      </span>
                    </button>
                  ))}
                </>
              ) : (
                /* Level 2: Sub-Subcategories of drawerSubNode */
                <>
                  <button
                    type="button"
                    onClick={() => setDrawerSubName(null)}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-xs font-semibold text-[#F26522] hover:bg-[#1B1815] cursor-pointer"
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
                    className="w-full flex items-center justify-between px-3.5 py-3 rounded-lg bg-[#F26522] text-[#0A0908] text-sm font-bold cursor-pointer"
                  >
                    <span className="text-left leading-snug">
                      Сите во {drawerSubNode.name}
                    </span>
                    <span className="text-xs tabular-nums shrink-0 ml-2">
                      {formatCount(drawerSubNode.count)}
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
                        className={`w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-lg border text-left text-sm cursor-pointer ${
                          isActive
                            ? 'bg-[#F26522]/20 border-[#F26522] text-[#FF8C52] font-semibold'
                            : 'bg-[#141210] border-[#262320] text-[#D5CFC9]'
                        }`}
                      >
                        <span className="leading-snug">{subSub.name}</span>
                        <span className="text-xs text-[#9B958F] tabular-nums shrink-0">
                          {formatCount(subSub.count)}
                        </span>
                      </button>
                    );
                  })}
                </>
              )}
            </div>

            {hasActiveFilters && (
              <div className="p-4 border-t border-[#262320]">
                <button
                  type="button"
                  onClick={() => {
                    onResetFilters();
                    onCloseMobileDrawer();
                  }}
                  className="w-full py-2.5 rounded-md bg-[#1B1815] border border-[#F26522]/50 text-xs font-semibold text-[#F26522] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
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
