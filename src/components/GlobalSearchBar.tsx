import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Loader2, Search, Sparkles, X } from 'lucide-react';
import { fetchProductSearchSuggestions } from '../services/api';
import type { SearchSuggestionItem } from '../types/store';
import { formatCount, formatProductPrice } from '../utils/storeLogic';
import { ProductImage } from './ProductImage';

interface GlobalSearchBarProps {
  variant: 'header' | 'hero';
  initialQuery?: string;
  onSearchSubmit: (query: string) => void;
  onSelectSuggestion: (item: SearchSuggestionItem) => void;
  testId?: string;
}

export function GlobalSearchBar({
  variant,
  initialQuery = '',
  onSearchSubmit,
  onSelectSuggestion,
  testId,
}: GlobalSearchBarProps) {
  const [value, setValue] = useState(initialQuery);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<SearchSuggestionItem[]>([]);
  const [total, setTotal] = useState(0);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setValue(initialQuery);
  }, [initialQuery]);

  // Close on click outside
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Debounced live autocomplete against /api/products/search
  useEffect(() => {
    const trimmed = value.trim();
    if (trimmed.length < 2) {
      setItems([]);
      setTotal(0);
      setLoading(false);
      setActiveIndex(-1);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    const timer = window.setTimeout(() => {
      fetchProductSearchSuggestions(trimmed, 8, controller.signal)
        .then((res) => {
          if (!controller.signal.aborted) {
            setItems(res.items ?? []);
            setTotal(res.total ?? 0);
            setActiveIndex(-1);
          }
        })
        .catch((err) => {
          if (err?.name !== 'AbortError') {
            setItems([]);
            setTotal(0);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoading(false);
          }
        });
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [value]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    setOpen(false);
    if (!trimmed) {
      onSearchSubmit('');
      return;
    }
    if (activeIndex >= 0 && items[activeIndex]) {
      onSelectSuggestion(items[activeIndex]);
      return;
    }
    onSearchSubmit(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open || items.length === 0) {
      if (e.key === 'Escape') setOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % items.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? items.length - 1 : prev - 1));
    } else if (e.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    }
  };

  const isHero = variant === 'hero';
  const trimmed = value.trim();
  const showDropdown = open && trimmed.length >= 2;

  return (
    <div ref={containerRef} className="relative w-full">
      <form onSubmit={handleSubmit} role="search" className="relative flex items-center">
        <Search
          className={`pointer-events-none absolute left-4 text-[#FF6B00] ${
            isHero ? 'w-5 h-5' : 'w-4 h-4'
          }`}
          aria-hidden="true"
        />

        <input
          ref={inputRef}
          type="search"
          data-testid={testId || (isHero ? 'hero-global-search' : 'header-global-search')}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            if (value.trim().length >= 2) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          autoComplete="off"
          placeholder={
            isHero
              ? 'Пребарајте низ сите 15.000 производи, алати, шрафови, цевки, шифри...'
              : 'Пребарај низ сите 15.000 производи, шифри...'
          }
          aria-label="Пребарајте производи низ целиот каталог"
          className={
            isHero
              ? 'w-full pl-12 pr-36 sm:pr-44 py-4 sm:py-4.5 rounded-xl bg-[#18181B]/95 border-2 border-[#2E2D32] hover:border-[#FF6B00]/70 focus:border-[#FF6B00] focus:ring-4 focus:ring-[#FF6B00]/15 text-sm sm:text-base text-white placeholder:text-[#8E8B87] outline-none transition-all shadow-2xl shadow-black/60'
              : 'w-full pl-10 pr-24 py-2.5 rounded-lg bg-[#161518] border border-[#2C2A2E] hover:border-[#FF6B00]/60 focus:border-[#FF6B00] focus:ring-2 focus:ring-[#FF6B00]/15 text-xs sm:text-sm text-white placeholder:text-[#8A8783] outline-none transition-all'
          }
        />

        <div className="absolute right-2 flex items-center gap-1">
          {value && (
            <button
              type="button"
              data-testid={`${variant}-search-clear`}
              onClick={() => {
                setValue('');
                setItems([]);
                setTotal(0);
                setOpen(false);
                inputRef.current?.focus();
              }}
              aria-label="Исчисти пребарување"
              className="p-1.5 rounded-md text-[#9B958F] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="submit"
            data-testid={`${variant}-search-submit`}
            className={
              isHero
                ? 'inline-flex items-center gap-1.5 px-4 sm:px-5 py-2.5 rounded-lg bg-[#FF6B00] hover:bg-[#FF8126] text-[#0B0B0D] font-display text-xs sm:text-sm font-bold uppercase tracking-wider transition-colors cursor-pointer'
                : 'inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#FF6B00] hover:bg-[#FF8126] text-[#0B0B0D] text-xs font-bold uppercase tracking-wide transition-colors cursor-pointer'
            }
          >
            <span>Барај</span>
          </button>
        </div>
      </form>

      {/* Instant Autocomplete Suggestions Dropdown */}
      {showDropdown && (
        <div
          data-testid={`${variant}-search-dropdown`}
          role="listbox"
          aria-label="Предлози за пребарување"
          className={`absolute top-full mt-2 rounded-xl bg-[#161518] border border-[#2E2D32] shadow-2xl shadow-black/90 overflow-hidden z-50 ${
            isHero
              ? 'inset-x-0'
              : 'left-0 right-0 sm:min-w-[460px] lg:min-w-[520px]'
          }`}
        >
          {loading ? (
            <div className="px-4 py-6 flex items-center justify-center gap-2 text-xs sm:text-sm text-[#A5A19C]">
              <Loader2 className="w-4 h-4 animate-spin text-[#FF6B00]" />
              <span>Пребарување низ 15.000 производи...</span>
            </div>
          ) : items.length === 0 ? (
            <div className="px-5 py-6 text-center space-y-1.5">
              <p className="text-sm font-semibold text-white">
                Нема директни резултати за „{trimmed}“
              </p>
              <p className="text-xs text-[#9B958F]">
                Обидете се со пократок збор, кирилица/латиница или шифра (пр. 4840, рамка, шраф, цевка).
              </p>
            </div>
          ) : (
            <>
              <div className="px-4 py-2 bg-[#121214] border-b border-[#262529] flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#9B958F]">
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#FF6B00]" aria-hidden="true" />
                  <span>Предлози ({formatCount(total)} пронајдени)</span>
                </span>
                <span className="hidden sm:inline">Кликнете артикл или Enter за сите</span>
              </div>

              <ul className="divide-y divide-[#232226] max-h-[360px] overflow-y-auto">
                {items.map((item, idx) => {
                  const isActive = idx === activeIndex;
                  return (
                    <li key={item.parent_sku} role="option" aria-selected={isActive}>
                      <button
                        type="button"
                        data-testid={`search-suggestion-${item.parent_sku}`}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          setOpen(false);
                          onSelectSuggestion(item);
                        }}
                        className={`w-full px-3.5 py-2.5 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                          isActive ? 'bg-[#222026]' : 'hover:bg-[#1C1B1F]'
                        }`}
                      >
                        <div className="w-11 h-11 rounded-lg overflow-hidden border border-[#2C2A2E] bg-[#12100E] shrink-0">
                          <ProductImage
                            slikaKod={item.default_slika_kod}
                            customImageAt={item.custom_image_at}
                            imageStatus={item.image_status}
                            sifra={item.default_sifra}
                            alt={item.parent_naziv}
                            kategorija={item.kategorija}
                            compact
                            className="w-full h-full"
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-white truncate">
                            {item.parent_naziv}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#9B958F]">
                            <span className="font-mono text-[#FF8C42] font-semibold">
                              Шифра: {item.default_sifra}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">
                              {item.kategorija} › {item.podkategorija}
                            </span>
                            {item.broj_varijanti > 1 && (
                              <span className="px-1.5 py-0.2 rounded bg-[#FF6B00]/15 text-[#FF8C42] font-semibold">
                                {item.broj_varijanti} димензии
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0 pl-2">
                          <div className="font-display text-sm sm:text-base font-bold text-[#FF6B00] tabular-nums whitespace-nowrap">
                            {formatProductPrice(item.min_price)}
                          </div>
                          {item.max_price > item.min_price && item.min_price > 0 && (
                            <div className="text-[10px] text-[#8E8B87] tabular-nums">
                              до {formatProductPrice(item.max_price)}
                            </div>
                          )}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>

              <button
                type="button"
                data-testid={`${variant}-search-view-all`}
                onClick={() => {
                  setOpen(false);
                  onSearchSubmit(trimmed);
                }}
                className="w-full px-4 py-3 bg-[#121214] hover:bg-[#FF6B00] border-t border-[#262529] text-xs sm:text-sm font-bold text-[#FF6B00] hover:text-[#0B0B0D] flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>
                  Прикажи ги сите {formatCount(total)} резултати за „{trimmed}“
                </span>
                <ArrowRight className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
