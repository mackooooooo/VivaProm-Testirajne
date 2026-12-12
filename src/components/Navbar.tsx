import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Factory,
  Hammer,
  Layers,
  Menu,
  Phone,
  ShoppingCart,
  Star,
  X,
} from 'lucide-react';
import { BUSINESS_CONFIG } from '../config/business';
import { useCart } from '../context/CartContext';
import type { CategorySelection, MainCategoryNode } from '../types/store';
import { formatCount } from '../utils/storeLogic';

interface NavbarProps {
  categories: MainCategoryNode[];
  totalProducts: number;
  selection: CategorySelection;
  onSelectCategory: (next: CategorySelection) => void;
  onOpenMobileCategories: () => void;
}

const NAV_LINKS = [
  { href: '#proizvodstvo', label: 'Наши производи' },
  { href: '#katalog', label: 'Каталог' },
  { href: '#uslugi', label: 'Услуги' },
  { href: '#za-nas', label: 'За нас' },
  { href: '#kontakt', label: 'Контакт' },
];

export function Navbar({
  categories,
  totalProducts,
  selection,
  onSelectCategory,
  onOpenMobileCategories,
}: NavbarProps) {
  const { summary, openDrawer, cartPulse } = useCart();
  const [openDept, setOpenDept] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const closeTimerRef = useRef<number | null>(null);
  const headerRef = useRef<HTMLElement>(null);

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleClose = () => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setOpenDept(null);
    }, 180);
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenDept(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenDept(null);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      clearCloseTimer();
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handlePick = (next: CategorySelection) => {
    clearCloseTimer();
    setOpenDept(null);
    setMobileOpen(false);
    onSelectCategory(next);
  };

  const scrollToTop = () => {
    setOpenDept(null);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeMegaNode = categories.find((c) => c.name === openDept) ?? null;

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-40 bg-[#0A0908]/95 backdrop-blur-md border-b border-[#262320]"
    >
      {/* Row 1: Main Brand Header */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-[68px] flex items-center justify-between gap-4">
        {/* Brand Lockup */}
        <button
          type="button"
          onClick={scrollToTop}
          className="flex items-center gap-3 text-left group shrink-0 cursor-pointer"
          aria-label="ВИВА ПРОМ — Врати на почеток"
        >
          <span className="w-10 h-10 rounded-lg bg-[#F26522] group-hover:bg-[#FF7A38] transition-colors flex items-center justify-center shrink-0">
            <Hammer className="w-5 h-5 text-[#0A0908] stroke-[2.4]" aria-hidden="true" />
          </span>
          <span className="flex flex-col leading-none">
            <span className="font-display text-xl font-bold tracking-wide text-white whitespace-nowrap">
              {BUSINESS_CONFIG.brandName}
            </span>
            <span className="text-[10px] font-medium tracking-[0.16em] text-[#9B958F] mt-1 whitespace-nowrap">
              {BUSINESS_CONFIG.tagline}
            </span>
          </span>
        </button>

        {/* Center: Clean Section Navigation Links (Desktop) */}
        <nav aria-label="Главна навигација" className="hidden lg:flex items-center gap-7">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-sm font-medium text-[#C8C2BC] hover:text-white transition-colors whitespace-nowrap shrink-0 relative py-1 after:content-[''] after:absolute after:left-0 after:bottom-0 after:w-0 after:h-[1.5px] after:bg-[#F26522] hover:after:w-full after:transition-all"
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Right: Cart Button + Phone CTA + Mobile Toggles */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={openDrawer}
            aria-label={`Отвори кошничка (${summary.totalUnits} артикли)`}
            className={`relative flex items-center gap-2 px-3.5 py-2 rounded-md bg-[#141210] border border-[#262320] hover:border-[#F26522] text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              cartPulse ? 'animate-cart-pop border-[#F26522]' : ''
            }`}
          >
            <ShoppingCart className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
            <span className="hidden sm:inline">Кошничка</span>
            <span
              data-testid="cart-badge-count"
              className="min-w-[20px] h-5 px-1.5 rounded bg-[#F26522] text-[#0A0908] text-xs font-bold flex items-center justify-center tabular-nums"
            >
              {summary.totalUnits}
            </span>
          </button>

          <a
            href={BUSINESS_CONFIG.primaryPhoneHref}
            className="hidden md:flex items-center gap-2 px-3.5 py-2 rounded-md bg-[#F26522]/10 border border-[#F26522]/70 hover:bg-[#F26522]/20 hover:border-[#F26522] text-sm font-semibold text-[#F26522] transition-colors whitespace-nowrap shrink-0 tabular-nums"
          >
            <Phone className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
            <span>{BUSINESS_CONFIG.primaryPhone}</span>
          </a>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Затвори мени' : 'Отвори мени'}
            className="lg:hidden w-10 h-10 rounded-md bg-[#141210] border border-[#262320] hover:border-[#F26522] flex items-center justify-center text-white cursor-pointer"
          >
            {mobileOpen ? (
              <X className="w-5 h-5 text-[#F26522]" aria-hidden="true" />
            ) : (
              <Menu className="w-5 h-5 text-[#F5F3F0]" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Row 2: Structured Horizontal Department Bar + Mega-Menu (Desktop) */}
      <div
        className="hidden lg:block border-t border-[#262320] bg-[#110F0D] relative"
        onMouseLeave={scheduleClose}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-12 flex items-center justify-between gap-4">
          <nav
            aria-label="Главни категории"
            data-testid="desktop-department-bar"
            className="flex items-center gap-2"
          >
            {categories.map((cat) => {
              const isOwn = cat.name === 'Наши производи';
              const isOpen = openDept === cat.name;
              const isSelected = selection.kategorija === cat.name;

              return (
                <button
                  key={cat.name}
                  type="button"
                  data-testid={`dept-trigger-${cat.name}`}
                  onMouseEnter={() => {
                    clearCloseTimer();
                    setOpenDept(cat.name);
                  }}
                  onClick={() => {
                    if (isOpen) {
                      handlePick({
                        kategorija: cat.name,
                        podkategorija: '',
                        pod_podkategorija: '',
                      });
                    } else {
                      clearCloseTimer();
                      setOpenDept(cat.name);
                    }
                  }}
                  aria-expanded={isOpen}
                  aria-haspopup="true"
                  className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    isOwn
                      ? isOpen || isSelected
                        ? 'bg-[#F26522] text-[#0A0908] shadow-md shadow-[#F26522]/25'
                        : 'bg-[#F26522]/15 border border-[#F26522]/70 text-[#FF8C52] hover:bg-[#F26522] hover:text-[#0A0908]'
                      : isOpen || isSelected
                        ? 'bg-[#1F1C19] border border-[#F26522]/70 text-white'
                        : 'bg-transparent border border-transparent text-[#D5CFC9] hover:bg-[#1A1714] hover:text-white'
                  }`}
                >
                  {isOwn && (
                    <Star
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isOpen || isSelected
                          ? 'fill-[#0A0908] text-[#0A0908]'
                          : 'fill-[#F26522] text-[#F26522]'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  <span>{cat.name}</span>
                  <span
                    className={`text-[11px] font-bold px-1.5 py-0.5 rounded-full tabular-nums ${
                      isOwn
                        ? isOpen || isSelected
                          ? 'bg-[#0A0908]/20 text-[#0A0908]'
                          : 'bg-[#F26522]/25 text-[#FF9B69]'
                        : 'bg-[#262320] text-[#9B958F]'
                    }`}
                  >
                    {formatCount(cat.count)}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-150 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() =>
              handlePick({ kategorija: '', podkategorija: '', pod_podkategorija: '' })
            }
            className="inline-flex items-center gap-2 text-xs font-medium text-[#9B958F] hover:text-[#F26522] transition-colors cursor-pointer whitespace-nowrap tabular-nums"
          >
            <Layers className="w-3.5 h-3.5 text-[#F26522]" aria-hidden="true" />
            <span>Цел каталог ({formatCount(totalProducts)} артикли)</span>
          </button>
        </div>

        {/* Multi-Column Mega-Menu Panel */}
        {activeMegaNode && (
          <div
            role="region"
            aria-label={`Поткатегории за ${activeMegaNode.name}`}
            data-testid="desktop-mega-menu"
            onMouseEnter={clearCloseTimer}
            onMouseLeave={scheduleClose}
            className="absolute inset-x-0 top-full bg-[#141210] border-b border-[#262320] shadow-2xl shadow-black/85 z-50"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
              {/* Mega-menu Header */}
              <div className="flex items-center justify-between gap-4 pb-4 mb-5 border-b border-[#262320]">
                <div className="flex items-center gap-3">
                  {activeMegaNode.name === 'Наши производи' && (
                    <span className="w-8 h-8 rounded-lg bg-[#F26522]/15 border border-[#F26522]/45 flex items-center justify-center">
                      <Factory className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
                    </span>
                  )}
                  <div>
                    <div className="font-display text-xl font-bold uppercase tracking-wide text-white flex items-center gap-2.5">
                      <span>{activeMegaNode.name}</span>
                      <span className="text-xs font-sans font-semibold px-2 py-0.5 rounded bg-[#1F1C19] border border-[#2F2B27] text-[#F26522] tabular-nums">
                        {formatCount(activeMegaNode.count)} артикли
                      </span>
                    </div>
                    {activeMegaNode.name === 'Наши производи' && (
                      <p className="text-xs text-[#9B958F] mt-0.5">
                        Сопствено производство на бетонски производи во Јосифово — фабрички цени
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    handlePick({
                      kategorija: activeMegaNode.name,
                      podkategorija: '',
                      pod_podkategorija: '',
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
                >
                  <span>Прикажи ги сите ({formatCount(activeMegaNode.count)})</span>
                  <ChevronRight className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                </button>
              </div>

              {/* Multi-Column Subcategories + Nested Sub-Subcategories */}
              <div
                className={`grid gap-6 ${
                  activeMegaNode.children.length <= 5
                    ? 'grid-cols-3 xl:grid-cols-5'
                    : 'grid-cols-3 xl:grid-cols-4'
                }`}
              >
                {activeMegaNode.children.map((sub) => (
                  <div key={sub.name} className="min-w-0">
                    <button
                      type="button"
                      onClick={() =>
                        handlePick({
                          kategorija: activeMegaNode.name,
                          podkategorija: sub.name,
                          pod_podkategorija: '',
                        })
                      }
                      className="w-full flex items-baseline justify-between gap-2 pb-2 mb-2 border-b border-[#262320] text-left group cursor-pointer"
                    >
                      <span className="text-sm font-bold text-white group-hover:text-[#F26522] transition-colors leading-snug">
                        {sub.name}
                      </span>
                      <span className="text-[11px] font-semibold text-[#F26522] tabular-nums shrink-0">
                        {formatCount(sub.count)}
                      </span>
                    </button>

                    <ul className="space-y-1">
                      {sub.children.map((subSub) => {
                        const isActiveSubSub =
                          selection.kategorija === activeMegaNode.name &&
                          selection.podkategorija === sub.name &&
                          selection.pod_podkategorija === subSub.name;

                        return (
                          <li key={subSub.name}>
                            <button
                              type="button"
                              onClick={() =>
                                handlePick({
                                  kategorija: activeMegaNode.name,
                                  podkategorija: sub.name,
                                  pod_podkategorija: subSub.name,
                                })
                              }
                              className={`w-full flex items-baseline justify-between gap-2 px-2 py-1.5 rounded text-left text-xs transition-colors cursor-pointer ${
                                isActiveSubSub
                                  ? 'bg-[#F26522]/15 text-[#F26522] font-semibold'
                                  : 'text-[#C8C2BC] hover:bg-[#1B1815] hover:text-white'
                              }`}
                            >
                              <span className="leading-snug">{subSub.name}</span>
                              <span className="text-[11px] text-[#7A746E] tabular-nums shrink-0">
                                {formatCount(subSub.count)}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Mobile Compact Department Strip (< lg) */}
      <div className="lg:hidden border-t border-[#262320] bg-[#110F0D]">
        <div className="px-4 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={onOpenMobileCategories}
            data-testid="mobile-header-categories-btn"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#1B1815] border border-[#2F2B27] text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-[#F26522]" aria-hidden="true" />
            <span>Категории</span>
          </button>

          {categories.map((cat) => {
            const isOwn = cat.name === 'Наши производи';
            const isSelected = selection.kategorija === cat.name;
            return (
              <button
                key={cat.name}
                type="button"
                onClick={() =>
                  handlePick({
                    kategorija: cat.name,
                    podkategorija: '',
                    pod_podkategorija: '',
                  })
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  isOwn
                    ? isSelected
                      ? 'bg-[#F26522] text-[#0A0908]'
                      : 'bg-[#F26522]/15 border border-[#F26522]/70 text-[#FF8C52]'
                    : isSelected
                      ? 'bg-[#F26522] text-[#0A0908]'
                      : 'bg-[#141210] border border-[#262320] text-[#D5CFC9]'
                }`}
              >
                {isOwn && (
                  <Star
                    className={`w-3 h-3 ${
                      isSelected ? 'fill-[#0A0908]' : 'fill-[#F26522]'
                    }`}
                    aria-hidden="true"
                  />
                )}
                <span>{cat.name}</span>
                <span className="text-[10px] opacity-80 tabular-nums">
                  ({formatCount(cat.count)})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Responsive Mobile Menu Drawer */}
      {mobileOpen && (
        <div className="lg:hidden bg-[#110F0D] border-t border-[#262320] max-h-[calc(100vh-116px)] overflow-y-auto">
          <div className="px-4 py-5 space-y-5">
            <div className="flex flex-col gap-1">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className="px-3 py-2.5 rounded-md text-base font-medium text-[#F5F3F0] hover:bg-[#1B1815] hover:text-[#F26522] transition-colors"
                >
                  {link.label}
                </a>
              ))}
            </div>

            <div className="border-t border-[#262320] pt-4">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenMobileCategories();
                }}
                className="w-full py-3 px-4 rounded-lg bg-[#1B1815] border border-[#F26522]/50 text-white text-sm font-semibold flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
                  <span>Разгледај ги сите категории ({formatCount(totalProducts)})</span>
                </span>
                <ChevronRight className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
              </button>
            </div>

            <div className="border-t border-[#262320] pt-4">
              <a
                href={BUSINESS_CONFIG.primaryPhoneHref}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-md bg-[#F26522] text-[#0A0908] font-semibold text-sm tabular-nums"
              >
                <Phone className="w-4 h-4" aria-hidden="true" />
                <span>Јави се: {BUSINESS_CONFIG.primaryPhone}</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
