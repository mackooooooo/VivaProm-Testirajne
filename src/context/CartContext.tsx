import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { PRODUCTS, type Product } from '../data/catalog';
import { calculateCartSummary, type CartItem, type CartSummary } from '../utils/storeLogic';

export interface ToastItem {
  id: string;
  message: string;
  detail?: string;
  showCartAction?: boolean;
}

interface StoredCartEntry {
  productId: string;
  quantity: number;
}

interface CartContextValue {
  items: CartItem[];
  summary: CartSummary;
  isDrawerOpen: boolean;
  cartPulse: boolean;
  toasts: ToastItem[];
  openDrawer: () => void;
  closeDrawer: () => void;
  addItem: (product: Product, quantity?: number, options?: { silent?: boolean; openCart?: boolean }) => void;
  removeItem: (productId: string) => void;
  setQuantity: (productId: string, quantity: number) => void;
  incrementItem: (productId: string) => void;
  decrementItem: (productId: string) => void;
  clearCart: () => void;
  getItemQuantity: (productId: string) => number;
  showToast: (message: string, detail?: string, showCartAction?: boolean) => void;
  dismissToast: (id: string) => void;
}

const CART_STORAGE_KEY = 'vivaprom_cart_v1';

const PRODUCT_BY_ID = new Map<string, Product>(PRODUCTS.map((p) => [p.id, p]));

function loadStoredCart(): CartItem[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const entries = JSON.parse(raw) as StoredCartEntry[];
    if (!Array.isArray(entries)) return [];
    const hydrated: CartItem[] = [];
    for (const entry of entries) {
      if (!entry || typeof entry.productId !== 'string') continue;
      const product = PRODUCT_BY_ID.get(entry.productId);
      const qty = Math.floor(Number(entry.quantity));
      if (product && Number.isFinite(qty) && qty > 0) {
        hydrated.push({ product, quantity: Math.min(qty, 99999) });
      }
    }
    return hydrated;
  } catch {
    return [];
  }
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(() => loadStoredCart());
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [cartPulse, setCartPulse] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    try {
      const serialized: StoredCartEntry[] = items.map((item) => ({
        productId: item.product.id,
        quantity: item.quantity,
      }));
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(serialized));
    } catch {
      // Ignore storage quota errors
    }
  }, [items]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, detail?: string, showCartAction = false) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { id, message, detail, showCartAction }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  const triggerCartPulse = useCallback(() => {
    setCartPulse(false);
    window.requestAnimationFrame(() => {
      setCartPulse(true);
      window.setTimeout(() => setCartPulse(false), 380);
    });
  }, []);

  const openDrawer = useCallback(() => setIsDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setIsDrawerOpen(false), []);

  const addItem = useCallback(
    (
      product: Product,
      quantity = 1,
      options?: { silent?: boolean; openCart?: boolean }
    ) => {
      const safeQty = Math.max(1, Math.min(99999, Math.floor(quantity)));
      setItems((prev) => {
        const existingIndex = prev.findIndex((i) => i.product.id === product.id);
        if (existingIndex >= 0) {
          const next = [...prev];
          next[existingIndex] = {
            ...next[existingIndex],
            quantity: Math.min(99999, next[existingIndex].quantity + safeQty),
          };
          return next;
        }
        return [...prev, { product, quantity: safeQty }];
      });

      triggerCartPulse();

      if (options?.openCart) {
        setIsDrawerOpen(true);
      } else if (!options?.silent) {
        showToast(
          `Додадено во кошничка`,
          `${safeQty} × ${product.name}`,
          true
        );
      }
    },
    [showToast, triggerCartPulse]
  );

  const removeItem = useCallback((productId: string) => {
    setItems((prev) => prev.filter((i) => i.product.id !== productId));
  }, []);

  const setQuantity = useCallback((productId: string, quantity: number) => {
    const safeQty = Math.floor(quantity);
    if (!Number.isFinite(safeQty) || safeQty <= 0) {
      setItems((prev) => prev.filter((i) => i.product.id !== productId));
      return;
    }
    const clamped = Math.min(99999, safeQty);
    setItems((prev) =>
      prev.map((item) =>
        item.product.id === productId ? { ...item, quantity: clamped } : item
      )
    );
  }, []);

  const incrementItem = useCallback((productId: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.product.id === productId
          ? { ...item, quantity: Math.min(99999, item.quantity + 1) }
          : item
      )
    );
    triggerCartPulse();
  }, [triggerCartPulse]);

  const decrementItem = useCallback((productId: string) => {
    setItems((prev) =>
      prev
        .map((item) =>
          item.product.id === productId
            ? { ...item, quantity: item.quantity - 1 }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const getItemQuantity = useCallback(
    (productId: string) => {
      const found = items.find((i) => i.product.id === productId);
      return found ? found.quantity : 0;
    },
    [items]
  );

  const summary = useMemo(() => calculateCartSummary(items), [items]);

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      summary,
      isDrawerOpen,
      cartPulse,
      toasts,
      openDrawer,
      closeDrawer,
      addItem,
      removeItem,
      setQuantity,
      incrementItem,
      decrementItem,
      clearCart,
      getItemQuantity,
      showToast,
      dismissToast,
    }),
    [
      items,
      summary,
      isDrawerOpen,
      cartPulse,
      toasts,
      openDrawer,
      closeDrawer,
      addItem,
      removeItem,
      setQuantity,
      incrementItem,
      decrementItem,
      clearCart,
      getItemQuantity,
      showToast,
      dismissToast,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart мора да се користи во рамки на CartProvider.');
  }
  return ctx;
}
