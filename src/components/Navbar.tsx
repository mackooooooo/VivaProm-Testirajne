import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Hammer,
  Menu,
  Phone,
  ShoppingCart,
  Star,
  X,
} from 'lucide-react';
import { BUSINESS_CONFIG } from '../config/business';
import { CATEGORIES, PRODUCTS, type CategoryId, type StoreMode } from '../data/catalog';
import { getCategoryCounts } from '../utils/storeLogic';
import { useCart } from '../context/CartContext';
import { CategoryIcon } from './CategoryIcon';

interface NavbarProps {
  onSelectCategory: (category: CategoryId, mode?: StoreMode) => void;
}

const NAV_LINKS = [
  { href: '#promocii', label: 'Промоции' },
  { href: '#proizvodstvo', label: 'Производство' },
  { href: '#uslugi', label: 'Услуги' },
  { href: '#za-nas', label: 'За нас' },
  { href: '#kontakt', label: 'Контакт' },
];

const CATEGORY_COUNTS = getCategoryCounts(PRODUCTS);

export function Navbar({ onSelectCategory }: NavbarProps) {
  const { summary, openDrawer, cartPulse } = useCart();
  const [megaOpen, setMegaOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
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

  const handleCategoryPick = (categoryId: CategoryId) => {
    setMegaOpen(false);
    setMobileOpen(false);
    const mode: StoreMode =
      categoryId === 'own-production'
        ? 'own-production'
        : categoryId === 'motor-machines'
          ? 'machines'
          : 'all';
    onSelectCategory(categoryId, mode);
  };

  const scrollToTop = () => {
    setMegaOpen(false);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <header className="sticky top-0 z-40 bg-[#0A0908]/95 backdrop-blur-md border-b border-[#262320]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-[72px] flex items-center justify-between gap-4">
        {/* Left: Brand Lockup */}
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

        {/* Center: Categories Mega-Menu + Nav Links (Desktop) */}
        <nav
          aria-label="Главна навигација"
          className="hidden lg:flex items-center gap-6"
        >
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setMegaOpen((prev) => !prev)}
              aria-expanded={megaOpen}
              aria-haspopup="true"
              className={`flex items-center gap-2 px-3.5 py-2 rounded-md text-sm font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                megaOpen
                  ? 'bg-[#1B1815] border-[#F26522] text-white'
                  : 'bg-[#141210] border-[#262320] text-[#F5F3F0] hover:border-[#F26522]/70'
              }`}
            >
              <span>Категории</span>
              <ChevronDown
                className={`w-4 h-4 text-[#F26522] transition-transform duration-200 ${
                  megaOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {megaOpen && (
              <div
                role="menu"
                aria-label="Категории на производи"
                className="absolute left-0 top-[calc(100%+10px)] w-[680px] bg-[#141210] border border-[#262320] rounded-xl shadow-2xl shadow-black/80 p-5 z-50"
              >
                {/* Priority Own Production Highlight */}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleCategoryPick('own-production')}
                  className="w-full mb-4 p-3.5 rounded-lg bg-[#1B1815] border border-[#F26522]/45 hover:border-[#F26522] transition-colors flex items-center justify-between gap-4 text-left cursor-pointer group"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-9 h-9 rounded-md bg-[#F26522]/15 border border-[#F26522]/40 flex items-center justify-center shrink-0">
                      <Star className="w-4 h-4 text-[#F26522] fill-[#F26522]" aria-hidden="true" />
                    </span>
                    <div>
                      <div className="text-sm font-semibold text-white group-hover:text-[#F26522] transition-colors">
                        ★ Наше производство — Тула и блокови
                      </div>
                      <div className="text-xs text-[#9B958F]">
                        Бетонски блокови 12/20/25 см, столбени блокови, бекатон, ивичници, оџаци и колци
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[#F26522] tabular-nums shrink-0">
                    {CATEGORY_COUNTS['own-production']} арт.
                  </span>
                </button>

                {/* All Store Categories Grid */}
                <div className="grid grid-cols-2 gap-1.5">
                  {CATEGORIES.filter((c) => c.id !== 'all' && c.id !== 'own-production').map(
                    (cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        role="menuitem"
                        onClick={() => handleCategoryPick(cat.id)}
                        className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-left hover:bg-[#1B1815] border border-transparent hover:border-[#262320] transition-colors cursor-pointer group"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <CategoryIcon
                            name={cat.icon}
                            className="w-4 h-4 text-[#F26522] shrink-0"
                          />
                          <span className="text-sm text-[#F5F3F0] group-hover:text-white truncate">
                            {cat.label}
                          </span>
                        </span>
                        <span className="text-xs text-[#9B958F] tabular-nums shrink-0">
                          {CATEGORY_COUNTS[cat.id]}
                        </span>
                      </button>
                    )
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-[#262320] flex items-center justify-between">
                  <span className="text-xs text-[#9B958F]">
                    Вкупно {PRODUCTS.length} онлајн артикли · Над 1.000 на залиха во магацин
                  </span>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleCategoryPick('all')}
                    className="text-xs font-semibold text-[#F26522] hover:text-[#FF7A38] transition-colors cursor-pointer"
                  >
                    Прикажи цела продавница →
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-6">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="text-sm font-medium text-[#C8C2BC] hover:text-white transition-colors whitespace-nowrap shrink-0 relative py-1 after:content-[''] after:absolute after:left-0 after:bottom-0 after:w-0 after:h-[1.5px] after:bg-[#F26522] hover:after:w-full after:transition-all"
              >
                {link.label}
              </a>
            ))}
          </div>
        </nav>

        {/* Right: Cart Button + Phone CTA + Mobile Toggle */}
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

      {/* Responsive Mobile Menu Drawer */}
      {mobileOpen && (
        <div className="lg:hidden bg-[#110F0D] border-t border-[#262320] max-h-[calc(100vh-72px)] overflow-y-auto">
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
              <div className="text-xs font-semibold uppercase tracking-widest text-[#9B958F] px-3 mb-2.5">
                Категории
              </div>
              <button
                type="button"
                onClick={() => handleCategoryPick('own-production')}
                className="w-full mb-2 px-3 py-2.5 rounded-lg bg-[#1B1815] border border-[#F26522]/45 text-left flex items-center justify-between text-sm font-semibold text-white cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Star className="w-4 h-4 text-[#F26522] fill-[#F26522]" aria-hidden="true" />
                  <span>Наше производство — Тула и блокови</span>
                </span>
                <span className="text-xs text-[#F26522] tabular-nums">
                  {CATEGORY_COUNTS['own-production']}
                </span>
              </button>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                {CATEGORIES.filter((c) => c.id !== 'all' && c.id !== 'own-production').map(
                  (cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => handleCategoryPick(cat.id)}
                      className="flex items-center justify-between px-3 py-2 rounded-md text-sm text-[#C8C2BC] hover:bg-[#1B1815] hover:text-white text-left cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <CategoryIcon name={cat.icon} className="w-4 h-4 text-[#F26522]" />
                        <span>{cat.label}</span>
                      </span>
                      <span className="text-xs text-[#9B958F] tabular-nums">
                        {CATEGORY_COUNTS[cat.id]}
                      </span>
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="border-t border-[#262320] pt-4 flex flex-col gap-2.5">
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
