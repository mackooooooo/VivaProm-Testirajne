import { useCallback, useRef, useState } from 'react';
import {
  type CategoryId,
  type Product,
  type SortOption,
  type StoreMode,
} from './data/catalog';
import { CartProvider } from './context/CartContext';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { FeaturedCategories } from './components/FeaturedCategories';
import { PromoBanner } from './components/PromoBanner';
import { StoreCatalog } from './components/StoreCatalog';
import { ServicesAndFaq } from './components/ServicesAndFaq';
import { AboutSection } from './components/AboutSection';
import { ContactAndFooter } from './components/ContactAndFooter';
import { ProductDetailModal } from './components/ProductDetailModal';
import { QuickOrderModal } from './components/QuickOrderModal';
import { CartDrawer } from './components/CartDrawer';
import { ToastContainer } from './components/ToastContainer';

function VivaPromStorefront() {
  const [storeMode, setStoreMode] = useState<StoreMode>('all');
  const [activeCategory, setActiveCategory] = useState<CategoryId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('featured');

  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [quickOrderState, setQuickOrderState] = useState<{
    product: Product;
    quantity: number;
  } | null>(null);

  const quoteNameInputRef = useRef<HTMLInputElement | null>(null);

  const scrollToElement = useCallback((id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const handleSelectCategoryAndScroll = useCallback(
    (category: CategoryId, mode?: StoreMode) => {
      setActiveCategory(category);
      if (mode) {
        setStoreMode(mode);
      } else {
        setStoreMode(category === 'own-production' ? 'own-production' : 'all');
      }
      setSearchQuery('');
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
      <Navbar onSelectCategory={handleSelectCategoryAndScroll} />

      <main className="flex-1">
        <HeroSection
          onRequestQuote={handleRequestQuote}
          onExploreStore={handleExploreStore}
        />

        <FeaturedCategories onSelectCategory={handleSelectCategoryAndScroll} />

        <PromoBanner />

        <StoreCatalog
          storeMode={storeMode}
          activeCategory={activeCategory}
          searchQuery={searchQuery}
          sortBy={sortBy}
          onStoreModeChange={setStoreMode}
          onCategoryChange={setActiveCategory}
          onSearchChange={setSearchQuery}
          onSortChange={setSortBy}
          onOpenProductDetail={(product) => setDetailProduct(product)}
          onQuickOrder={(product) => setQuickOrderState({ product, quantity: 1 })}
        />

        <ServicesAndFaq />

        <AboutSection />

        <ContactAndFooter quoteNameInputRef={quoteNameInputRef} />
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
  return (
    <CartProvider>
      <VivaPromStorefront />
    </CartProvider>
  );
}
