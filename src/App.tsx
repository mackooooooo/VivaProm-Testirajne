import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { CartDrawer } from './components/CartDrawer';
import { ContactAndFooter } from './components/ContactAndFooter';
import { Navbar } from './components/Navbar';
import { ProductDetailModal } from './components/ProductDetailModal';
import { QuickOrderModal } from './components/QuickOrderModal';
import { StoreCatalog } from './components/StoreCatalog';
import { ToastContainer } from './components/ToastContainer';
import {
  CATEGORY_BY_SLUG,
  OWN_PRODUCTION_CATEGORY_NAME,
} from './config/business';
import { CartProvider } from './context/CartContext';
import { HomePage } from './pages/Home';
import {
  fetchCategories,
  fetchProductByParentSku,
  fetchProducts,
} from './services/api';
import type {
  CategorySelection,
  GroupedProduct,
  MainCategoryNode,
  Product,
  SearchSuggestionItem,
  SortOption,
} from './types/store';

const EMPTY_SELECTION: CategorySelection = {
  kategorija: '',
  podkategorija: '',
  pod_podkategorija: '',
};

interface ParsedRoute {
  view: 'home' | 'store' | 'own';
  selection: CategorySelection;
  q: string;
  sort: SortOption;
  page: number;
  productParentSku: string | null;
}

function parseLocation(loc: string): ParsedRoute {
  const url = new URL(loc, 'http://vivaprom.local');
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  const params = url.searchParams;

  const q = (params.get('q') || params.get('search') || '').trim();
  const rawSort = params.get('sort') || '';
  const sort: SortOption =
    rawSort === 'price_asc' || rawSort === 'price_desc' || rawSort === 'name_asc'
      ? rawSort
      : '';
  const rawPage = Number.parseInt(params.get('page') || '1', 10);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;

  const prodMatch = pathname.match(/^\/produkt\/([^/?#]+)/);
  if (prodMatch) {
    let sku: string | null = null;
    try {
      sku = decodeURIComponent(prodMatch[1]).trim() || null;
    } catch {
      sku = prodMatch[1].trim() || null;
    }
    return {
      view: 'store',
      selection: EMPTY_SELECTION,
      q: '',
      sort: '',
      page: 1,
      productParentSku: sku,
    };
  }

  if (pathname === '/nashi-proizvodi') {
    return {
      view: 'own',
      selection: {
        kategorija: OWN_PRODUCTION_CATEGORY_NAME,
        podkategorija: params.get('podkategorija')?.trim() || '',
        pod_podkategorija: params.get('pod_podkategorija')?.trim() || '',
      },
      q,
      sort,
      page,
      productParentSku: null,
    };
  }

  const katMatch = pathname.match(/^\/kategorija\/([^/?#]+)/);
  if (katMatch) {
    const slug = decodeURIComponent(katMatch[1]).trim().toLowerCase();
    const mapped = CATEGORY_BY_SLUG[slug] || '';
    if (mapped === OWN_PRODUCTION_CATEGORY_NAME) {
      return {
        view: 'own',
        selection: {
          kategorija: OWN_PRODUCTION_CATEGORY_NAME,
          podkategorija: params.get('podkategorija')?.trim() || '',
          pod_podkategorija: params.get('pod_podkategorija')?.trim() || '',
        },
        q,
        sort,
        page,
        productParentSku: null,
      };
    }
    return {
      view: 'store',
      selection: {
        kategorija: mapped,
        podkategorija: params.get('podkategorija')?.trim() || '',
        pod_podkategorija: params.get('pod_podkategorija')?.trim() || '',
      },
      q,
      sort,
      page,
      productParentSku: null,
    };
  }

  if (pathname === '/prodavnica') {
    const rawKat = params.get('kategorija')?.trim() || '';
    const resolvedKat = CATEGORY_BY_SLUG[rawKat.toLowerCase()] || rawKat;
    if (resolvedKat === OWN_PRODUCTION_CATEGORY_NAME) {
      return {
        view: 'own',
        selection: {
          kategorija: OWN_PRODUCTION_CATEGORY_NAME,
          podkategorija: params.get('podkategorija')?.trim() || '',
          pod_podkategorija: params.get('pod_podkategorija')?.trim() || '',
        },
        q,
        sort,
        page,
        productParentSku: null,
      };
    }
    return {
      view: 'store',
      selection: {
        kategorija: resolvedKat,
        podkategorija: params.get('podkategorija')?.trim() || '',
        pod_podkategorija: params.get('pod_podkategorija')?.trim() || '',
      },
      q,
      sort,
      page,
      productParentSku: null,
    };
  }

  return {
    view: 'home',
    selection: EMPTY_SELECTION,
    q: '',
    sort: '',
    page: 1,
    productParentSku: null,
  };
}

function buildCatalogUrl(opts: {
  selection: CategorySelection;
  q?: string;
  sort?: SortOption;
  page?: number;
}): string {
  const isOwn = opts.selection.kategorija === OWN_PRODUCTION_CATEGORY_NAME;
  const basePath = isOwn ? '/nashi-proizvodi' : '/prodavnica';
  const params = new URLSearchParams();
  if (!isOwn && opts.selection.kategorija) {
    params.set('kategorija', opts.selection.kategorija);
  }
  if (opts.selection.podkategorija) {
    params.set('podkategorija', opts.selection.podkategorija);
  }
  if (opts.selection.pod_podkategorija) {
    params.set('pod_podkategorija', opts.selection.pod_podkategorija);
  }
  if (opts.q?.trim()) {
    params.set('q', opts.q.trim());
  }
  if (opts.sort) {
    params.set('sort', opts.sort);
  }
  if (opts.page && opts.page > 1) {
    params.set('page', String(opts.page));
  }
  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

function VivaPromStorefront({
  locationHref,
  onNavigate,
  onNavigateAdmin,
}: {
  locationHref: string;
  onNavigate: (to: string, opts?: { preserveScroll?: boolean; replace?: boolean }) => void;
  onNavigateAdmin: () => void;
}) {
  const parsed = parseLocation(locationHref);

  const [categories, setCategories] = useState<MainCategoryNode[]>([]);
  const [totalArticles, setTotalArticles] = useState<number>(11028);
  const [totalSkus, setTotalSkus] = useState<number>(14987);

  // Preserve the underlying background view (home/store/own) when a /produkt/:sku modal opens
  const [backgroundRoute, setBackgroundRoute] = useState<ParsedRoute>(() =>
    parsed.productParentSku ? { ...parsed, view: 'store' } : parsed
  );
  const previousUrlRef = useRef<string>('/prodavnica');

  useEffect(() => {
    if (!parsed.productParentSku) {
      setBackgroundRoute(parsed);
      previousUrlRef.current = locationHref;
    }
  }, [locationHref]);

  const activeRoute = parsed.productParentSku ? backgroundRoute : parsed;
  const isCatalogView = activeRoute.view === 'store' || activeRoute.view === 'own';
  const isOwnPage = activeRoute.view === 'own';

  // Local instant input for in-catalog search box (synced with URL ?q=)
  const [catalogSearchInput, setCatalogSearchInput] = useState(activeRoute.q);
  useEffect(() => {
    setCatalogSearchInput(activeRoute.q);
  }, [activeRoute.q]);

  const [products, setProducts] = useState<GroupedProduct[]>([]);
  const [totalResults, setTotalResults] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const [mobileCategoryDrawerOpen, setMobileCategoryDrawerOpen] = useState(false);

  const [detailState, setDetailState] = useState<{
    group: GroupedProduct;
    sifra?: string;
  } | null>(null);
  const [quickOrderState, setQuickOrderState] = useState<{
    product: Product;
    quantity: number;
  } | null>(null);
  const [prefillQuote, setPrefillQuote] = useState<{
    text: string;
    nonce: number;
  } | null>(null);

  const quoteNameInputRef = useRef<HTMLInputElement | null>(null);

  // Load live category tree from D1
  useEffect(() => {
    const controller = new AbortController();
    fetchCategories(controller.signal)
      .then((res) => {
        setCategories(res.categories);
        setTotalArticles(res.total_parent_articles ?? res.total_products);
        setTotalSkus(res.total_skus ?? res.total_products);
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          console.error('Failed to load categories:', err);
        }
      });
    return () => controller.abort();
  }, [retryCount]);

  // Sync /produkt/:parent_sku deep links & back/forward
  useEffect(() => {
    const routeSku = parsed.productParentSku;
    if (!routeSku) {
      setDetailState((prev) => (prev ? null : prev));
      return;
    }
    if (detailState?.group.parent_sku === routeSku) {
      return;
    }

    const controller = new AbortController();
    fetchProductByParentSku(routeSku, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted && res.product) {
          setDetailState({
            group: res.product,
            sifra: res.product.default_sifra,
          });
        }
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          console.error('Failed to load /produkt route:', err);
        }
      });
    return () => controller.abort();
  }, [parsed.productParentSku]);

  // Debounce in-catalog search typing -> update URL cleanly
  useEffect(() => {
    if (!isCatalogView || parsed.productParentSku) return;
    if (catalogSearchInput.trim() === activeRoute.q) return;

    const timer = window.setTimeout(() => {
      const nextUrl = buildCatalogUrl({
        selection: activeRoute.selection,
        q: catalogSearchInput.trim(),
        sort: activeRoute.sort,
        page: 1,
      });
      onNavigate(nextUrl, { preserveScroll: true, replace: true });
    }, 260);

    return () => window.clearTimeout(timer);
  }, [
    catalogSearchInput,
    isCatalogView,
    parsed.productParentSku,
    activeRoute.q,
    activeRoute.selection,
    activeRoute.sort,
    onNavigate,
  ]);

  // Fetch products strictly when on /prodavnica or /nashi-proizvodi (NEVER cluttering /)
  useEffect(() => {
    if (!isCatalogView) {
      setProducts([]);
      setTotalResults(0);
      setTotalPages(1);
      setLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetchProducts(
      {
        kategorija: activeRoute.selection.kategorija || undefined,
        podkategorija: activeRoute.selection.podkategorija || undefined,
        pod_podkategorija: activeRoute.selection.pod_podkategorija || undefined,
        exclude_own:
          !isOwnPage && !activeRoute.selection.kategorija && !activeRoute.q,
        q: activeRoute.q || undefined,
        sort: activeRoute.sort || undefined,
        page: activeRoute.page,
        limit: 24,
      },
      controller.signal
    )
      .then((res) => {
        setProducts(res.items);
        setTotalResults(res.total);
        setTotalPages(res.totalPages);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setError(
          err instanceof Error
            ? err.message
            : 'Грешка при вчитување на производите.'
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [
    isCatalogView,
    activeRoute.selection.kategorija,
    activeRoute.selection.podkategorija,
    activeRoute.selection.pod_podkategorija,
    activeRoute.q,
    activeRoute.sort,
    activeRoute.page,
    retryCount,
  ]);

  const handleNavigateHome = useCallback(() => {
    onNavigate('/');
  }, [onNavigate]);

  const handleNavigateStore = useCallback(() => {
    onNavigate('/prodavnica');
  }, [onNavigate]);

  const handleNavigateOwnProduction = useCallback(
    (podkategorija?: string) => {
      onNavigate(
        buildCatalogUrl({
          selection: {
            kategorija: OWN_PRODUCTION_CATEGORY_NAME,
            podkategorija: podkategorija || '',
            pod_podkategorija: '',
          },
        })
      );
    },
    [onNavigate]
  );

  const handleSelectCategory = useCallback(
    (next: CategorySelection) => {
      const keepQuery =
        next.kategorija === activeRoute.selection.kategorija ? activeRoute.q : '';
      onNavigate(
        buildCatalogUrl({
          selection: next,
          q: keepQuery,
          sort: activeRoute.sort,
          page: 1,
        })
      );
    },
    [activeRoute.selection.kategorija, activeRoute.q, activeRoute.sort, onNavigate]
  );

  const handleGlobalSearchSubmit = useCallback(
    (query: string) => {
      const trimmed = query.trim();
      onNavigate(
        buildCatalogUrl({
          selection: EMPTY_SELECTION,
          q: trimmed,
          page: 1,
        })
      );
    },
    [onNavigate]
  );

  const handleSelectSuggestion = useCallback(
    (item: SearchSuggestionItem) => {
      const targetPath = `/produkt/${encodeURIComponent(item.parent_sku)}`;
      onNavigate(targetPath, { preserveScroll: true });
    },
    [onNavigate]
  );

  const handleOpenProductDetail = useCallback(
    (group: GroupedProduct, sifra?: string) => {
      setDetailState({ group, sifra });
      const targetPath = `/produkt/${encodeURIComponent(group.parent_sku)}`;
      if (window.location.pathname !== targetPath) {
        onNavigate(targetPath, { preserveScroll: true });
      }
    },
    [onNavigate]
  );

  const handleCloseProductDetail = useCallback(() => {
    setDetailState(null);
    if (window.location.pathname.startsWith('/produkt/')) {
      onNavigate(previousUrlRef.current || '/prodavnica', {
        preserveScroll: true,
      });
    }
  }, [onNavigate]);

  const handleSortChange = useCallback(
    (nextSort: SortOption) => {
      onNavigate(
        buildCatalogUrl({
          selection: activeRoute.selection,
          q: activeRoute.q,
          sort: nextSort,
          page: 1,
        }),
        { preserveScroll: true }
      );
    },
    [activeRoute.selection, activeRoute.q, onNavigate]
  );

  const handlePageChange = useCallback(
    (nextPage: number) => {
      onNavigate(
        buildCatalogUrl({
          selection: activeRoute.selection,
          q: activeRoute.q,
          sort: activeRoute.sort,
          page: nextPage,
        })
      );
    },
    [activeRoute.selection, activeRoute.q, activeRoute.sort, onNavigate]
  );

  const handleResetFilters = useCallback(() => {
    setCatalogSearchInput('');
    if (isOwnPage) {
      onNavigate('/nashi-proizvodi');
    } else {
      onNavigate('/prodavnica');
    }
  }, [isOwnPage, onNavigate]);

  const handleRequestQuote = useCallback(() => {
    const el = document.getElementById('kontakt');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    window.setTimeout(() => {
      quoteNameInputRef.current?.focus({ preventScroll: true });
    }, 450);
  }, []);

  const handleRequestQuoteWithText = useCallback(
    (text: string) => {
      setPrefillQuote({ text, nonce: Date.now() });
      handleRequestQuote();
    },
    [handleRequestQuote]
  );

  const handleRequestProductQuote = useCallback(
    (product: Product, quantity = 1) => {
      const qtyPart = quantity > 1 ? ` × ${quantity} ком.` : '';
      const variantPart = product.varijanta_vrednost
        ? ` (${product.varijanta_vrednost})`
        : '';
      handleRequestQuoteWithText(
        `Барање за цена и понуда:\nШифра: ${product.sifra} — ${product.naziv_mk}${variantPart}${qtyPart}`
      );
    },
    [handleRequestQuoteWithText]
  );

  const handleNavigateCategories = useCallback(() => {
    const scrollToCats = () => {
      document
        .getElementById('kategorii')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    if (activeRoute.view !== 'home') {
      onNavigate('/');
      window.setTimeout(scrollToCats, 120);
    } else {
      scrollToCats();
    }
  }, [activeRoute.view, onNavigate]);

  return (
    <div className="min-h-screen bg-[#121214] text-[#F5F3F0] flex flex-col">
      <Navbar
        categories={categories}
        totalArticles={totalArticles}
        currentPath={new URL(locationHref, 'http://vivaprom.local').pathname}
        currentSearchQuery={activeRoute.q}
        selection={activeRoute.selection}
        onNavigateHome={handleNavigateHome}
        onNavigateStore={handleNavigateStore}
        onNavigateOwnProduction={handleNavigateOwnProduction}
        onSelectCategory={handleSelectCategory}
        onGlobalSearchSubmit={handleGlobalSearchSubmit}
        onSelectSuggestion={handleSelectSuggestion}
        onOpenMobileCategories={() => {
          if (!isCatalogView) {
            onNavigate('/prodavnica');
          }
          setMobileCategoryDrawerOpen(true);
        }}
      />

      <main className="flex-1">
        {isCatalogView ? (
          <StoreCatalog
            categories={categories}
            totalArticles={totalArticles}
            totalSkus={totalSkus}
            selection={activeRoute.selection}
            searchQuery={catalogSearchInput}
            sortBy={activeRoute.sort}
            page={activeRoute.page}
            products={products}
            totalResults={totalResults}
            totalPages={totalPages}
            loading={loading}
            error={error}
            isOwnProductionPage={isOwnPage}
            mobileDrawerOpen={mobileCategoryDrawerOpen}
            onOpenMobileDrawer={() => setMobileCategoryDrawerOpen(true)}
            onCloseMobileDrawer={() => setMobileCategoryDrawerOpen(false)}
            onNavigateHome={handleNavigateHome}
            onNavigateStore={handleNavigateStore}
            onNavigateOwnProduction={handleNavigateOwnProduction}
            onSelectCategory={handleSelectCategory}
            onSearchChange={setCatalogSearchInput}
            onSortChange={handleSortChange}
            onPageChange={handlePageChange}
            onResetFilters={handleResetFilters}
            onRetry={() => setRetryCount((c) => c + 1)}
            onOpenProductDetail={handleOpenProductDetail}
            onQuickOrder={(product) => setQuickOrderState({ product, quantity: 1 })}
            onRequestProductQuote={(product) => handleRequestProductQuote(product, 1)}
          />
        ) : (
          <HomePage
            categories={categories}
            totalArticles={totalArticles}
            totalSkus={totalSkus}
            onGoToStore={handleNavigateStore}
            onGoToOwnProduction={handleNavigateOwnProduction}
            onSelectCategory={handleSelectCategory}
            onSearchSubmit={handleGlobalSearchSubmit}
            onSelectSuggestion={handleSelectSuggestion}
            onRequestQuote={handleRequestQuote}
          />
        )}

        <ContactAndFooter
          quoteNameInputRef={quoteNameInputRef}
          prefillMaterialsRequest={prefillQuote}
          onNavigateHome={handleNavigateHome}
          onNavigateStore={handleNavigateStore}
          onNavigateOwnProduction={() => handleNavigateOwnProduction()}
          onNavigateCategories={handleNavigateCategories}
          onNavigateAdmin={onNavigateAdmin}
        />
      </main>

      <ProductDetailModal
        group={detailState?.group ?? null}
        initialSifra={detailState?.sifra}
        onClose={handleCloseProductDetail}
        onQuickOrder={(product, quantity) =>
          setQuickOrderState({ product, quantity })
        }
        onRequestProductQuote={handleRequestProductQuote}
      />

      <QuickOrderModal
        product={quickOrderState?.product ?? null}
        initialQuantity={quickOrderState?.quantity ?? 1}
        onClose={() => setQuickOrderState(null)}
      />

      <CartDrawer
        onNavigateStore={handleNavigateStore}
        onRequestQuoteWithText={handleRequestQuoteWithText}
      />

      <ToastContainer />
    </div>
  );
}

function currentHref(): string {
  if (typeof window === 'undefined') return '/';
  return `${window.location.pathname}${window.location.search}`;
}

function isAdminRoute(href: string): boolean {
  const pathname = href.split(/[?#]/)[0].replace(/\/+$/, '').toLowerCase();
  return (
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname.endsWith('/admin')
  );
}

export default function App() {
  const [locationHref, setLocationHref] = useState<string>(currentHref);

  useEffect(() => {
    const onPopState = () => setLocationHref(currentHref());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const isAdmin = isAdminRoute(locationHref);

  useEffect(() => {
    if (isAdmin && typeof window !== 'undefined') {
      const cleanPath = window.location.pathname.replace(/\/+$/, '');
      if (cleanPath !== '/admin') {
        window.history.replaceState({}, '', '/admin');
        setLocationHref('/admin');
      }
    }
  }, [isAdmin, locationHref]);

  const navigate = useCallback(
    (to: string, opts?: { preserveScroll?: boolean; replace?: boolean }) => {
      if (opts?.replace) {
        window.history.replaceState({}, '', to);
      } else {
        window.history.pushState({}, '', to);
      }
      setLocationHref(to);
      if (!opts?.preserveScroll) {
        window.scrollTo({ top: 0 });
      }
    },
    []
  );

  if (isAdmin) {
    return <AdminDashboard onNavigateStore={() => navigate('/')} />;
  }

  return (
    <CartProvider>
      <VivaPromStorefront
        locationHref={locationHref}
        onNavigate={navigate}
        onNavigateAdmin={() => navigate('/admin')}
      />
    </CartProvider>
  );
}
