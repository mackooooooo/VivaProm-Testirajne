import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Factory,
  Hammer,
  Layers,
  Menu,
  Phone,
  Search,
  ShoppingCart,
  Star,
  Store,
  X,
} from 'lucide-react';
import {
  BUSINESS_CONFIG,
  HARDWARE_CATEGORIES_META,
  OWN_PRODUCTION_CATEGORY_NAME,
} from '../config/business';
import { useCart } from '../context/CartContext';
import type {
  CategorySelection,
  MainCategoryNode,
  SearchSuggestionItem,
} from '../types/store';
import { formatCount, matchesCategorySearch } from '../utils/storeLogic';
import { GlobalSearchBar } from './GlobalSearchBar';

interface NavbarProps {
  categories: MainCategoryNode[];
  totalArticles: number;
  currentPath: string;
  currentSearchQuery: string;
  selection: CategorySelection;
  onNavigateHome: () => void;
  onNavigateStore: () => void;
  onNavigateOwnProduction: (podkategorija?: string) => void;
  onSelectCategory: (next: CategorySelection) => void;
  onGlobalSearchSubmit: (query: string) => void;
  onSelectSuggestion: (item: SearchSuggestionItem) => void;
  onOpenMobileCategories: () => void;
}

export function Navbar({
  categories,
  totalArticles: _totalArticles,
  currentPath,
  currentSearchQuery,
  selection,
  onNavigateHome,
  onNavigateStore,
  onNavigateOwnProduction,
  onSelectCategory,
  onGlobalSearchSubmit,
  onSelectSuggestion,
  onOpenMobileCategories,
}: NavbarProps) {
  const { summary, openDrawer, cartPulse } = useCart();
  const [megaOpen, setMegaOpen] = useState(false);
  const [hoveredCatName, setHoveredCatName] = useState<string>(
    HARDWARE_CATEGORIES_META[0].name
  );
  const [megaFilter, setMegaFilter] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  const ownNode = useMemo(
    () => categories.find((c) => c.name === OWN_PRODUCTION_CATEGORY_NAME) ?? null,
    [categories]
  );

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.name, c])),
    [categories]
  );

  const activeHoveredNode = useMemo(
    () =>
      categoryMap.get(hoveredCatName) ??
      categoryMap.get(HARDWARE_CATEGORIES_META[0].name) ??
      null,
    [categoryMap, hoveredCatName]
  );

  const filteredMegaChildren = useMemo(() => {
    const list = activeHoveredNode?.children ?? [];
    const term = megaFilter.trim();
    if (!term) return list;
    return list
      .map((sub) => {
        if (matchesCategorySearch(sub.name, term)) return sub;
        const matchedKids = sub.children.filter((ss) =>
          matchesCategorySearch(ss.name, term)
        );
        if (matchedKids.length > 0) return { ...sub, children: matchedKids };
        return null;
      })
      .filter((s): s is NonNullable<typeof s> => s !== null);
  }, [activeHoveredNode, megaFilter]);

  useEffect(() => {
    if (!megaOpen) {
      setMegaFilter('');
    }
  }, [megaOpen]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setMegaOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMegaOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const isOwnActive =
    currentPath.startsWith('/nashi-proizvodi') ||
    selection.kategorija === OWN_PRODUCTION_CATEGORY_NAME;
  const isStoreActive = currentPath.startsWith('/prodavnica');

  const handlePickCategory = (next: CategorySelection) => {
    setMegaOpen(false);
    setMobileOpen(false);
    onSelectCategory(next);
  };

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-40 bg-[#121214]/95 backdrop-blur-md border-b border-[#26252B]"
    >
      {/* Main Header Row */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-[72px] flex items-center justify-between gap-3 lg:gap-5">
        {/* Brand Logo */}
        <button
          type="button"
          data-testid="nav-brand-logo"
          onClick={() => {
            setMegaOpen(false);
            setMobileOpen(false);
            onNavigateHome();
          }}
          className="flex items-center gap-2.5 text-left group shrink-0 cursor-pointer"
          aria-label="ВИВА ПРОМ — Почетна"
        >
          <span className="w-10 h-10 rounded-lg bg-[#FF6B00] group-hover:bg-[#FF8126] transition-colors flex items-center justify-center shrink-0">
            <Hammer className="w-5 h-5 text-[#0B0B0D] stroke-[2.4]" aria-hidden="true" />
          </span>
          <span className="flex flex-col leading-none">
            <span className="font-display text-xl font-bold tracking-wide text-white whitespace-nowrap">
              {BUSINESS_CONFIG.brandName}
            </span>
            <span className="text-[10px] font-medium tracking-[0.16em] text-[#9B9894] mt-1 whitespace-nowrap">
              {BUSINESS_CONFIG.tagline}
            </span>
          </span>
        </button>

        {/* Center: Omnipresent Global Search Bar (Desktop) */}
        <div className="hidden lg:block flex-1 min-w-[280px] xl:min-w-[360px] max-w-2xl">
          <GlobalSearchBar
            variant="header"
            testId="header-global-search"
            initialQuery={currentSearchQuery}
            onSearchSubmit={(q) => {
              setMegaOpen(false);
              onGlobalSearchSubmit(q);
            }}
            onSelectSuggestion={(item) => {
              setMegaOpen(false);
              onSelectSuggestion(item);
            }}
          />
        </div>

        {/* Desktop Nav Actions: Strictly Isolated Наши производи + Продавница + Категории + Cart */}
        <div className="flex items-center gap-2 shrink-0">
          <nav aria-label="Главна навигација" className="hidden lg:flex items-center gap-2">
            {/* Strictly Isolated Standalone Наши производи */}
            <button
              type="button"
              data-testid="nav-own-production-btn"
              onClick={() => {
                setMegaOpen(false);
                onNavigateOwnProduction();
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold uppercase tracking-wide transition-colors whitespace-nowrap cursor-pointer ${
                isOwnActive
                  ? 'bg-[#FF6B00] text-[#0B0B0D] shadow-md shadow-[#FF6B00]/20'
                  : 'bg-[#FF6B00]/12 border border-[#FF6B00]/55 text-[#FF8C42] hover:bg-[#FF6B00] hover:text-[#0B0B0D]'
              }`}
            >
              <Star
                className={`w-3.5 h-3.5 shrink-0 ${
                  isOwnActive
                    ? 'fill-[#0B0B0D] text-[#0B0B0D]'
                    : 'fill-[#FF6B00] text-[#FF6B00]'
                }`}
                aria-hidden="true"
              />
              <span>Наши производи</span>
            </button>

            <button
              type="button"
              data-testid="nav-store-btn"
              onClick={() => {
                setMegaOpen(false);
                onNavigateStore();
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                isStoreActive && !isOwnActive
                  ? 'bg-[#232229] border border-[#FF6B00]/60 text-white'
                  : 'bg-[#19191D] border border-[#2C2B31] text-[#D5D2CD] hover:border-[#FF6B00] hover:text-white'
              }`}
            >
              <Store className="w-3.5 h-3.5 text-[#FF6B00]" aria-hidden="true" />
              <span>Продавница</span>
            </button>

            <button
              type="button"
              data-testid="nav-categories-trigger"
              onClick={() => setMegaOpen((prev) => !prev)}
              aria-expanded={megaOpen}
              aria-haspopup="true"
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                megaOpen
                  ? 'bg-[#232229] border border-[#FF6B00] text-white'
                  : 'bg-[#19191D] border border-[#2C2B31] text-[#D5D2CD] hover:border-[#FF6B00] hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-[#FF6B00]" aria-hidden="true" />
              <span>Категории</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${
                  megaOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
          </nav>

          {/* Cart Button */}
          <button
            type="button"
            onClick={openDrawer}
            aria-label={`Отвори кошничка (${summary.totalUnits} артикли)`}
            className={`relative flex items-center gap-2 px-3 py-2 rounded-lg bg-[#19191D] border border-[#2C2B31] hover:border-[#FF6B00] text-xs sm:text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              cartPulse ? 'animate-cart-pop border-[#FF6B00]' : ''
            }`}
          >
            <ShoppingCart className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
            <span className="hidden sm:inline">Кошничка</span>
            <span
              data-testid="cart-badge-count"
              className="min-w-[20px] h-5 px-1.5 rounded bg-[#FF6B00] text-[#0B0B0D] text-xs font-bold flex items-center justify-center tabular-nums"
            >
              {summary.totalUnits}
            </span>
          </button>

          {/* Phone CTA (Extra-Wide Desktop) */}
          <a
            href={BUSINESS_CONFIG.primaryPhoneHref}
            className="hidden 2xl:flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#19191D] border border-[#2C2B31] hover:border-[#FF6B00] text-xs font-semibold text-[#D5D2CD] hover:text-white transition-colors whitespace-nowrap shrink-0 tabular-nums"
          >
            <Phone className="w-3.5 h-3.5 text-[#FF6B00]" aria-hidden="true" />
            <span>{BUSINESS_CONFIG.primaryPhone}</span>
          </a>

          {/* Mobile Menu Button */}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Затвори мени' : 'Отвори мени'}
            className="lg:hidden w-10 h-10 rounded-lg bg-[#19191D] border border-[#2C2B31] hover:border-[#FF6B00] flex items-center justify-center text-white cursor-pointer"
          >
            {mobileOpen ? (
              <X className="w-5 h-5 text-[#FF6B00]" aria-hidden="true" />
            ) : (
              <Menu className="w-5 h-5 text-[#F5F3F0]" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Desktop 10-Category Mega-Menu Panel */}
      {megaOpen && (
        <div
          role="region"
          aria-label="Категории на продавницата"
          data-testid="desktop-mega-menu"
          className="hidden lg:block absolute inset-x-0 top-full bg-[#161619] border-b border-[#2B2A30] shadow-2xl shadow-black/90 z-50"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 space-y-4">
            {/* Strictly Isolated Own Production Strip inside Menu */}
            <div className="rounded-xl bg-[#1D1712] border border-[#FF6B00]/45 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-lg bg-[#FF6B00] text-[#0B0B0D] flex items-center justify-center shrink-0">
                  <Factory className="w-4 h-4 stroke-[2.3]" aria-hidden="true" />
                </span>
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-[#FF8C42]">
                    Сопствено бетонско производство · ВИВА ПРОМ
                  </div>
                  <div className="text-xs text-[#D5D2CD]">
                    Бетонски столбови · Блокови · Бекатон и ивичници · Стопи · Бетонска галантерија
                    {ownNode ? ` (${formatCount(ownNode.article_count)} модели)` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMegaOpen(false);
                  onNavigateOwnProduction();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FF6B00] hover:bg-[#FF8126] text-[#0B0B0D] text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                <span>Отвори Наши производи</span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* 10 Hardware Categories Master-Detail Grid */}
            <div className="grid grid-cols-12 gap-5 max-h-[60vh]">
              {/* Left: The 10 Hardware Categories */}
              <div className="col-span-4 space-y-1 overflow-y-auto pr-1">
                {HARDWARE_CATEGORIES_META.map((meta) => {
                  const node = categoryMap.get(meta.name);
                  const isHovered = hoveredCatName === meta.name;
                  return (
                    <button
                      key={meta.slug}
                      type="button"
                      onMouseEnter={() => {
                        if (hoveredCatName !== meta.name) {
                          setHoveredCatName(meta.name);
                          setMegaFilter('');
                        }
                      }}
                      onClick={() =>
                        handlePickCategory({
                          kategorija: meta.name,
                          podkategorija: '',
                          pod_podkategorija: '',
                        })
                      }
                      className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-left transition-colors cursor-pointer ${
                        isHovered
                          ? 'bg-[#FF6B00] text-[#0B0B0D] font-bold'
                          : 'bg-[#121214] hover:bg-[#1E1D22] text-[#E5E2DD] font-medium'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={meta.image}
                          alt=""
                          aria-hidden="true"
                          className="w-8 h-6 rounded object-cover shrink-0 border border-white/10"
                        />
                        <span className="text-xs leading-snug truncate">{meta.name}</span>
                      </span>
                      <span
                        className={`text-[11px] tabular-nums shrink-0 ${
                          isHovered ? 'text-[#0B0B0D]/80 font-bold' : 'text-[#8E8B87]'
                        }`}
                      >
                        {formatCount(node?.article_count ?? 0)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Right: Subcategories & Sub-Subcategories for the Hovered Category */}
              <div className="col-span-8 rounded-xl bg-[#121214] border border-[#26252B] p-4 overflow-y-auto max-h-[58vh]">
                {activeHoveredNode ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#242329]">
                      <div>
                        <h3 className="font-display text-xl font-bold uppercase text-white">
                          {activeHoveredNode.name}
                        </h3>
                        <p className="text-xs text-[#9B9894] tabular-nums">
                          {formatCount(activeHoveredNode.article_count)} артикли ·{' '}
                          {activeHoveredNode.children.length} поткатегории
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="relative w-52">
                          <Search
                            className="w-3.5 h-3.5 text-[#8E8B87] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                            aria-hidden="true"
                          />
                          <input
                            type="search"
                            data-testid="mega-menu-filter-input"
                            value={megaFilter}
                            onChange={(e) => setMegaFilter(e.target.value)}
                            placeholder="Филтрирај поткатегории..."
                            aria-label="Филтрирај поткатегории во менито"
                            className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-[#18181C] border border-[#2C2B31] focus:border-[#FF6B00] text-xs text-white placeholder:text-[#7A7773] outline-none"
                          />
                          {megaFilter && (
                            <button
                              type="button"
                              onClick={() => setMegaFilter('')}
                              aria-label="Исчисти филтер во менито"
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#9B9894] hover:text-white cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handlePickCategory({
                              kategorija: activeHoveredNode.name,
                              podkategorija: '',
                              pod_podkategorija: '',
                            })
                          }
                          className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-[#FF6B00] hover:bg-[#FF8126] text-[#0B0B0D] text-xs font-bold uppercase cursor-pointer whitespace-nowrap"
                        >
                          <span>Сите ({formatCount(activeHoveredNode.article_count)})</span>
                          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {filteredMegaChildren.length === 0 ? (
                      <p className="text-xs text-[#9B9894] py-4 text-center">
                        Нема поткатегории што одговараат на „{megaFilter.trim()}“.
                      </p>
                    ) : (
                    <div className="grid grid-cols-2 xl:grid-cols-3 gap-3">
                      {filteredMegaChildren.map((sub) => (
                        <div
                          key={sub.name}
                          className="rounded-lg bg-[#18181C] border border-[#26252B] p-3"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              handlePickCategory({
                                kategorija: activeHoveredNode.name,
                                podkategorija: sub.name,
                                pod_podkategorija: '',
                              })
                            }
                            className="w-full flex items-baseline justify-between gap-2 pb-1.5 mb-1.5 border-b border-[#26252B] text-left group cursor-pointer"
                          >
                            <span className="text-xs font-bold text-white group-hover:text-[#FF6B00] leading-snug">
                              {sub.name}
                            </span>
                            <span className="text-[11px] font-bold text-[#FF6B00] tabular-nums shrink-0">
                              {formatCount(sub.article_count)}
                            </span>
                          </button>

                          <ul className="space-y-0.5">
                            {sub.children.slice(0, 5).map((ss) => (
                              <li key={ss.name}>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handlePickCategory({
                                      kategorija: activeHoveredNode.name,
                                      podkategorija: sub.name,
                                      pod_podkategorija: ss.name,
                                    })
                                  }
                                  className="w-full flex items-baseline justify-between gap-1.5 py-0.5 text-left text-[11.5px] text-[#B5B2AD] hover:text-white cursor-pointer"
                                >
                                  <span className="truncate">{ss.name}</span>
                                  <span className="text-[10.5px] text-[#7A7773] tabular-nums shrink-0">
                                    {formatCount(ss.article_count)}
                                  </span>
                                </button>
                              </li>
                            ))}
                            {sub.children.length > 5 && (
                              <li>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handlePickCategory({
                                      kategorija: activeHoveredNode.name,
                                      podkategorija: sub.name,
                                      pod_podkategorija: '',
                                    })
                                  }
                                  className="text-[11px] font-semibold text-[#FF8C42] hover:underline pt-0.5 cursor-pointer"
                                >
                                  + уште {sub.children.length - 5} подгрупи →
                                </button>
                              </li>
                            )}
                          </ul>
                        </div>
                      ))}
                    </div>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Omnipresent Global Search Bar + Quick Nav Strip (< lg) */}
      <div className="lg:hidden border-t border-[#242329] bg-[#121214] px-4 py-2.5 space-y-2">
        <GlobalSearchBar
          variant="header"
          testId="mobile-global-search"
          initialQuery={currentSearchQuery}
          onSearchSubmit={(q) => {
            setMobileOpen(false);
            onGlobalSearchSubmit(q);
          }}
          onSelectSuggestion={(item) => {
            setMobileOpen(false);
            onSelectSuggestion(item);
          }}
        />

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            data-testid="mobile-header-categories-btn"
            onClick={onOpenMobileCategories}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#1C1B20] border border-[#FF6B00]/55 text-[11.5px] font-bold text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-[#FF6B00]" aria-hidden="true" />
            <span>Категории</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateOwnProduction()}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11.5px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
              isOwnActive
                ? 'bg-[#FF6B00] text-[#0B0B0D]'
                : 'bg-[#FF6B00]/15 border border-[#FF6B00]/55 text-[#FF8C42]'
            }`}
          >
            <Star
              className={`w-3 h-3 ${isOwnActive ? 'fill-[#0B0B0D]' : 'fill-[#FF6B00]'}`}
              aria-hidden="true"
            />
            <span>Наши производи</span>
          </button>

          <button
            type="button"
            onClick={onNavigateStore}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11.5px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
              isStoreActive && !isOwnActive
                ? 'bg-[#FF6B00] text-[#0B0B0D]'
                : 'bg-[#19191D] border border-[#2C2B31] text-[#D5D2CD]'
            }`}
          >
            <Store
              className={`w-3 h-3 ${isStoreActive && !isOwnActive ? 'text-[#0B0B0D]' : 'text-[#FF6B00]'}`}
              aria-hidden="true"
            />
            <span>Продавница</span>
          </button>
        </div>
      </div>

      {/* Mobile Menu Drawer */}
      {mobileOpen && (
        <div className="lg:hidden bg-[#141417] border-t border-[#26252B] max-h-[75vh] overflow-y-auto">
          <div className="px-4 py-4 space-y-3">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onNavigateStore();
              }}
              className="w-full py-3 px-4 rounded-xl bg-[#FF6B00] text-[#0B0B0D] font-display text-sm font-bold uppercase tracking-wider flex items-center justify-between cursor-pointer"
            >
              <span>Оди во Продавница</span>
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onNavigateOwnProduction();
              }}
              className="w-full py-3 px-4 rounded-xl bg-[#1D1712] border border-[#FF6B00]/55 text-[#FF8C42] font-display text-sm font-bold uppercase tracking-wider flex items-center justify-between cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Factory className="w-4 h-4" aria-hidden="true" />
                <span>Наши производи (Бетон)</span>
              </span>
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>

            <div className="pt-2 border-t border-[#26252B] space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#8E8B87] px-2 pb-1">
                10 Главни категории
              </div>
              {HARDWARE_CATEGORIES_META.map((meta) => (
                <button
                  key={meta.slug}
                  type="button"
                  onClick={() =>
                    handlePickCategory({
                      kategorija: meta.name,
                      podkategorija: '',
                      pod_podkategorija: '',
                    })
                  }
                  className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-[#1A1A1F] text-left text-xs font-semibold text-[#E5E2DD] hover:text-white cursor-pointer"
                >
                  <span>{meta.name}</span>
                  <ChevronRight className="w-3.5 h-3.5 text-[#FF6B00]" aria-hidden="true" />
                </button>
              ))}
            </div>

            <div className="pt-3 border-t border-[#26252B]">
              <a
                href={BUSINESS_CONFIG.primaryPhoneHref}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-lg bg-[#19191D] border border-[#2C2B31] text-white font-semibold text-sm tabular-nums"
              >
                <Phone className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
                <span>Јави се: {BUSINESS_CONFIG.primaryPhone}</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
