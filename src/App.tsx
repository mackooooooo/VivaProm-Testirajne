import { useCallback, useEffect, useRef, useState } from 'react';
import { CartProvider } from './context/CartContext';
import { AboutSection } from './components/AboutSection';
import { AdminDashboard } from './components/AdminDashboard';
import { CartDrawer } from './components/CartDrawer';
import { ContactAndFooter } from './components/ContactAndFooter';
import { FeaturedCategories } from './components/FeaturedCategories';
import { HeroSection } from './components/HeroSection';
import { Navbar } from './components/Navbar';
import { ProductDetailModal } from './components/ProductDetailModal';
import { PromoBanner } from './components/PromoBanner';
import { QuickOrderModal } from './components/QuickOrderModal';
import { ServicesAndFaq } from './components/ServicesAndFaq';
import { StoreCatalog } from './components/StoreCatalog';
import { ToastContainer } from './components/ToastContainer';
import { fetchCategories, fetchProducts } from './services/api';
import type {
  CategorySelection,
  MainCategoryNode,
  Product,
  SortOption,
} from './types/store';

const EMPTY_SELECTION: CategorySelection = {
  kategorija: '',
  podkategorija: '',
  pod_podkategorija: '',
};

function VivaPromStorefront({ onNavigateAdmin }: { onNavigateAdmin: () => void }) {
  const [categories, setCategories] = useState<MainCategoryNode[]>([]);
  const [totalCatalogProducts, setTotalCatalogProducts] = useState<number>(14997);

  const [selection, setSelection] = useState<CategorySelection>(EMPTY_SELECTION);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('');
  const [page, setPage] = useState(1);

  const [products, setProducts] = useState<Product[]>([]);
  const [totalResults, setTotalResults] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const [featuredProduct, setFeaturedProduct] = useState<Product | null>(null);
  const [mobileCategoryDrawerOpen, setMobileCategoryDrawerOpen] = useState(false);

  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [quickOrderState, setQuickOrderState] = useState<{
    product: Product;
    quantity: number;
  } | null>(null);

  const quoteNameInputRef = useRef<HTMLInputElement | null>(null);

  // Fetch live category tree with exact counts from D1
  useEffect(() => {
    const controller = new AbortController();
    fetchCategories(controller.signal)
      .then((res) => {
        setCategories(res.categories);
        setTotalCatalogProducts(res.total_products);
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          console.error('Failed to load categories:', err);
        }
      });

    // Load a live featured item from Наши производи for the highlight banner
    fetchProducts(
      {
        kategorija: 'Наши производи',
        podkategorija: 'Бетонска галантерија',
        q: '4840',
        limit: 1,
      },
      controller.signal
    )
      .then((res) => {
        if (res.items[0]) {
          setFeaturedProduct(res.items[0]);
        }
      })
      .catch(() => null);

    return () => controller.abort();
  }, [retryCount]);

  // Debounce search query
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
      setPage(1);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // Fetch live products from /api/products
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetchProducts(
      {
        kategorija: selection.kategorija || undefined,
        podkategorija: selection.podkategorija || undefined,
        pod_podkategorija: selection.pod_podkategorija || undefined,
        q: debouncedQuery || undefined,
        sort: sortBy || undefined,
        page,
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
    selection.kategorija,
    selection.podkategorija,
    selection.pod_podkategorija,
    debouncedQuery,
    sortBy,
    page,
    retryCount,
  ]);

  const scrollToElement = useCallback((id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const handleSelectCategoryAndScroll = useCallback(
    (next: CategorySelection) => {
      setSelection(next);
      setPage(1);
      scrollToElement('katalog');
    },
    [scrollToElement]
  );

  const handleSelectCategoryInCatalog = useCallback((next: CategorySelection) => {
    setSelection(next);
    setPage(1);
  }, []);

  const handleResetFilters = useCallback(() => {
    setSelection(EMPTY_SELECTION);
    setSearchQuery('');
    setDebouncedQuery('');
    setSortBy('');
    setPage(1);
    setRetryCount((c) => c + 1);
  }, []);

  const handleRetry = useCallback(() => {
    setRetryCount((c) => c + 1);
  }, []);

  const handlePageChange = useCallback(
    (nextPage: number) => {
      setPage(nextPage);
      scrollToElement('katalog');
    },
    [scrollToElement]
  );

  const handleRequestQuote = useCallback(() => {
    scrollToElement('kontakt');
    window.setTimeout(() => {
      quoteNameInputRef.current?.focus({ preventScroll: true });
    }, 450);
  }, [scrollToElement]);

  const handleExploreStore = useCallback(() => {
    scrollToElement('katalog');
  }, [scrollToElement]);

  return (
    <div className="min-h-screen bg-[#0A0908] text-[#F5F3F0] flex flex-col">
      <Navbar
        categories={categories}
        totalProducts={totalCatalogProducts}
        selection={selection}
        onSelectCategory={handleSelectCategoryAndScroll}
        onOpenMobileCategories={() => setMobileCategoryDrawerOpen(true)}
      />

      <main className="flex-1">
        <HeroSection
          totalProducts={totalCatalogProducts}
          onRequestQuote={handleRequestQuote}
          onExploreStore={handleExploreStore}
        />

        <FeaturedCategories
          categories={categories}
          totalProducts={totalCatalogProducts}
          onSelectCategory={handleSelectCategoryAndScroll}
        />

        <PromoBanner
          featuredProduct={featuredProduct}
          onSelectCategory={handleSelectCategoryAndScroll}
        />

        <StoreCatalog
          categories={categories}
          totalCatalogProducts={totalCatalogProducts}
          selection={selection}
          searchQuery={searchQuery}
          sortBy={sortBy}
          page={page}
          products={products}
          totalResults={totalResults}
          totalPages={totalPages}
          loading={loading}
          error={error}
          mobileDrawerOpen={mobileCategoryDrawerOpen}
          onOpenMobileDrawer={() => setMobileCategoryDrawerOpen(true)}
          onCloseMobileDrawer={() => setMobileCategoryDrawerOpen(false)}
          onSelectCategory={handleSelectCategoryInCatalog}
          onSearchChange={setSearchQuery}
          onSortChange={(nextSort) => {
            setSortBy(nextSort);
            setPage(1);
          }}
          onPageChange={handlePageChange}
          onResetFilters={handleResetFilters}
          onRetry={handleRetry}
          onOpenProductDetail={(product) => setDetailProduct(product)}
          onQuickOrder={(product) => setQuickOrderState({ product, quantity: 1 })}
        />

        <ServicesAndFaq />

        <AboutSection />

        <ContactAndFooter
          quoteNameInputRef={quoteNameInputRef}
          onNavigateAdmin={onNavigateAdmin}
        />
      </main>

      <ProductDetailModal
        product={detailProduct}
        onClose={() => setDetailProduct(null)}
        onQuickOrder={(product, quantity) =>
          setQuickOrderState({ product, quantity })
        }
      />

      <QuickOrderModal
        product={quickOrderState?.product ?? null}
        initialQuantity={quickOrderState?.quantity ?? 1}
        onClose={() => setQuickOrderState(null)}
      />

      <CartDrawer />

      <ToastContainer />
    </div>
  );
}

export default function App() {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((to: string) => {
    window.history.pushState({}, '', to);
    setPathname(to);
    window.scrollTo({ top: 0 });
  }, []);

  if (pathname.startsWith('/admin')) {
    return <AdminDashboard onNavigateStore={() => navigate('/')} />;
  }

  return (
    <CartProvider>
      <VivaPromStorefront onNavigateAdmin={() => navigate('/admin')} />
    </CartProvider>
  );
}
