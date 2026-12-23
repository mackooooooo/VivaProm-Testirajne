import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Hammer,
  ImagePlus,
  Layers,
  Loader2,
  Lock,
  LogOut,
  Package,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  ShoppingBag,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  AdminAuthError,
  adminLogin,
  adminLogout,
  bulkUpdateAdminProductStatus,
  createAdminProduct,
  deleteAdminOrder,
  deleteAdminProduct,
  deleteAdminQuote,
  fetchAdminOrders,
  fetchAdminProducts,
  fetchAdminQuotes,
  fetchAdminStats,
  fetchAllCatalogCategories,
  updateAdminOrderStatus,
  updateAdminProduct,
  updateAdminQuoteStatus,
  uploadAdminProductImage,
} from '../services/api';
import type {
  AdminStatsResponse,
  MainCategoryNode,
  OrderRecord,
  OrderStatus,
  Product,
  QuoteRecord,
  QuoteStatus,
} from '../types/store';
import {
  compressImageToWebp,
  formatCount,
  formatMkdAmount,
} from '../utils/storeLogic';
import { ProductImage } from './ProductImage';
import { AdminImageReview } from './AdminImageReview';

function safeTelHref(phone: string): string {
  return `tel:${String(phone || '').replace(/[^\d+]/g, '')}`;
}

function safeMailtoHref(email: string): string {
  return `mailto:${encodeURIComponent(String(email || '').trim())}`;
}

const ADMIN_TOKEN_KEY = 'vivaprom_admin_token_v2';
const ORDER_STATUSES: OrderStatus[] = [
  'Ново',
  'Во обработка',
  'Испратено',
  'Завршено',
];

const QUOTE_STATUSES: QuoteStatus[] = ['Ново', 'Одговорено', 'Завршено'];

type ProductStatusFilter = 'all' | 'active' | 'inactive' | 'flagged' | 'image_review';

interface AdminDashboardProps {
  onNavigateStore: () => void;
}

function readValidStoredAdminToken(): string {
  try {
    const stored = window.localStorage.getItem(ADMIN_TOKEN_KEY) || '';
    if (!stored) return '';
    const parts = stored.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      window.localStorage.removeItem(ADMIN_TOKEN_KEY);
      return '';
    }
    const padded = parts[0].replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const payload = JSON.parse(atob(padded + '='.repeat(padLen))) as {
      exp?: number;
      sub?: string;
    };
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      payload?.sub !== 'admin' ||
      typeof payload?.exp !== 'number' ||
      payload.exp <= nowSec
    ) {
      window.localStorage.removeItem(ADMIN_TOKEN_KEY);
      return '';
    }
    return stored;
  } catch {
    try {
      window.localStorage.removeItem(ADMIN_TOKEN_KEY);
    } catch {
      // ignore
    }
    return '';
  }
}

export function AdminDashboard({ onNavigateStore }: AdminDashboardProps) {
  const [token, setToken] = useState<string>(readValidStoredAdminToken);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [activeTab, setActiveTab] = useState<
    'products' | 'image-review' | 'orders' | 'quotes'
  >('products');
  const [categories, setCategories] = useState<MainCategoryNode[]>([]);
  const [stats, setStats] = useState<AdminStatsResponse | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);

  // Orders state
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('');
  const [orderFeedback, setOrderFeedback] = useState<{
    type: 'ok' | 'err';
    msg: string;
  } | null>(null);

  // Quotes (Materials list requests) state
  const [quotes, setQuotes] = useState<QuoteRecord[]>([]);
  const [quotesLoading, setQuotesLoading] = useState(false);
  const [quoteStatusFilter, setQuoteStatusFilter] = useState<string>('');
  const [quoteFeedback, setQuoteFeedback] = useState<{
    type: 'ok' | 'err';
    msg: string;
  } | null>(null);
  const [zoomedQuotePhoto, setZoomedQuotePhoto] = useState<{
    url: string;
    reference: string;
    customerName: string;
  } | null>(null);

  // Products state
  const [products, setProducts] = useState<Product[]>([]);
  const [productsTotal, setProductsTotal] = useState(0);
  const [productsPage, setProductsPage] = useState(1);
  const [productsTotalPages, setProductsTotalPages] = useState(1);
  const [productsLoading, setProductsLoading] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [podFilter, setPodFilter] = useState('');
  const [podPodFilter, setPodPodFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<ProductStatusFilter>('all');

  // Inline price editing & upload feedback
  const [priceDrafts, setPriceDrafts] = useState<Record<number, string>>({});
  const [savingPriceId, setSavingPriceId] = useState<number | null>(null);
  const [savedPriceId, setSavedPriceId] = useState<number | null>(null);
  const [uploadingId, setUploadingId] = useState<number | null>(null);
  const [imageCacheBust, setImageCacheBust] = useState<Record<string, number>>({});
  const [productToast, setProductToast] = useState<{
    type: 'ok' | 'err';
    msg: string;
  } | null>(null);

  // Modals
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [bulkStatusModal, setBulkStatusModal] = useState<
    'deactivate_all' | 'activate_all' | null
  >(null);
  const [bulkStatusBusy, setBulkStatusBusy] = useState(false);

  const handleLogout = useCallback((reason?: string) => {
    setToken((prevToken) => {
      if (prevToken && !reason) {
        void adminLogout(prevToken);
      }
      return '';
    });
    setStats(null);
    setOrders([]);
    setQuotes([]);
    setProducts([]);
    if (reason) setLoginError(reason);
    try {
      window.localStorage.removeItem(ADMIN_TOKEN_KEY);
    } catch {
      // ignore
    }
  }, []);

  const handleApiError = useCallback(
    (err: unknown, fallbackMsg: string): string => {
      if (err instanceof AdminAuthError) {
        handleLogout('Вашата сесија истече. Најавете се повторно.');
        return err.message;
      }
      return err instanceof Error ? err.message : fallbackMsg;
    },
    [handleLogout]
  );

  const flashProductToast = (msg: string, type: 'ok' | 'err' = 'ok') => {
    setProductToast({ type, msg });
    window.setTimeout(() => setProductToast(null), 4000);
  };

  const flashOrderFeedback = (msg: string, type: 'ok' | 'err' = 'ok') => {
    setOrderFeedback({ type, msg });
    window.setTimeout(() => setOrderFeedback(null), 4000);
  };

  const flashQuoteFeedback = (msg: string, type: 'ok' | 'err' = 'ok') => {
    setQuoteFeedback({ type, msg });
    window.setTimeout(() => setQuoteFeedback(null), 4000);
  };

  // Load full categories tree for admin cascading dropdowns (always keeps all 11/53/214 options even when 0 products are active)
  useEffect(() => {
    fetchAllCatalogCategories()
      .then((data) => setCategories(data.categories))
      .catch(() => null);
  }, []);

  // Debounce product search
  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setProductsPage(1);
    }, 220);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const loadStats = useCallback(async () => {
    if (!token) return;
    setStatsLoading(true);
    try {
      const data = await fetchAdminStats(token);
      setStats(data);
    } catch (err) {
      handleApiError(err, 'Грешка при вчитување на статистиката.');
    } finally {
      setStatsLoading(false);
    }
  }, [token, handleApiError]);

  const loadOrders = useCallback(async () => {
    if (!token) return;
    setOrdersLoading(true);
    try {
      const data = await fetchAdminOrders(token, orderStatusFilter || undefined);
      setOrders(data.orders);
    } catch (err) {
      const msg = handleApiError(err, 'Грешка при вчитување на нарачките.');
      if (!(err instanceof AdminAuthError)) flashOrderFeedback(msg, 'err');
    } finally {
      setOrdersLoading(false);
    }
  }, [token, orderStatusFilter, handleApiError]);

  const loadQuotes = useCallback(async () => {
    if (!token) return;
    setQuotesLoading(true);
    try {
      const data = await fetchAdminQuotes(token, quoteStatusFilter || undefined);
      setQuotes(data.quotes);
    } catch (err) {
      const msg = handleApiError(err, 'Грешка при вчитување на барањата за понуда.');
      if (!(err instanceof AdminAuthError)) flashQuoteFeedback(msg, 'err');
    } finally {
      setQuotesLoading(false);
    }
  }, [token, quoteStatusFilter, handleApiError]);

  const loadProducts = useCallback(async () => {
    if (!token) return;
    setProductsLoading(true);
    try {
      const data = await fetchAdminProducts(token, {
        q: debouncedSearch,
        kategorija: catFilter,
        podkategorija: podFilter,
        pod_podkategorija: podPodFilter,
        status: statusFilter,
        page: productsPage,
        limit: 30,
      });
      setProducts(data.items);
      setProductsTotal(data.total);
      setProductsTotalPages(data.totalPages);
      const drafts: Record<number, string> = {};
      for (const p of data.items) {
        drafts[p.id] = String(p.prodcenad);
      }
      setPriceDrafts(drafts);
    } catch (err) {
      const msg = handleApiError(err, 'Грешка при вчитување на артиклите.');
      if (!(err instanceof AdminAuthError)) flashProductToast(msg, 'err');
    } finally {
      setProductsLoading(false);
    }
  }, [
    token,
    debouncedSearch,
    catFilter,
    podFilter,
    podPodFilter,
    statusFilter,
    productsPage,
    handleApiError,
  ]);

  // Fetch stats whenever authenticated
  useEffect(() => {
    if (!token) return;
    loadStats();
  }, [token, loadStats]);

  // Fetch active tab data
  useEffect(() => {
    if (!token) return;
    if (activeTab === 'orders') {
      loadOrders();
    } else if (activeTab === 'quotes') {
      loadQuotes();
    } else if (activeTab === 'products') {
      loadProducts();
    }
  }, [token, activeTab, loadOrders, loadQuotes, loadProducts]);

  // Cascading dropdown options for filter bar
  const selectedMainCatNode = useMemo(
    () => categories.find((c) => c.name === catFilter) ?? null,
    [categories, catFilter]
  );
  const selectedPodCatNode = useMemo(
    () => selectedMainCatNode?.children.find((s) => s.name === podFilter) ?? null,
    [selectedMainCatNode, podFilter]
  );

  // Close delete confirm / bulk status / quote photo modals on Escape
  useEffect(() => {
    if (!zoomedQuotePhoto && !deletingProduct && !bulkStatusModal) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (zoomedQuotePhoto) {
        setZoomedQuotePhoto(null);
      } else if (bulkStatusModal && !bulkStatusBusy) {
        setBulkStatusModal(null);
      } else if (deletingProduct && !deletingBusy) {
        setDeletingProduct(null);
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [zoomedQuotePhoto, deletingProduct, deletingBusy, bulkStatusModal, bulkStatusBusy]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    try {
      const res = await adminLogin(password);
      setToken(res.token);
      try {
        window.localStorage.setItem(ADMIN_TOKEN_KEY, res.token);
      } catch {
        // ignore
      }
      setPassword('');
    } catch (err) {
      setLoginError(
        err instanceof Error
          ? err.message
          : 'Погрешна лозинка. Обидете се повторно.'
      );
    } finally {
      setLoggingIn(false);
    }
  };

  const handleOrderStatusChange = async (
    orderId: string | number,
    status: OrderStatus
  ) => {
    try {
      await updateAdminOrderStatus(token, orderId, status);
      setOrders((prev) =>
        prev.map((o) => (String(o.id) === String(orderId) ? { ...o, status } : o))
      );
      flashOrderFeedback(`Нарачка #${orderId} е ажурирана во „${status}“.`);
      loadStats();
    } catch (err) {
      const msg = handleApiError(err, 'Грешка при промена на статус.');
      flashOrderFeedback(msg, 'err');
    }
  };

  const handleDeleteOrder = async (orderId: string | number) => {
    try {
      await deleteAdminOrder(token, orderId);
      setOrders((prev) => prev.filter((o) => String(o.id) !== String(orderId)));
      flashOrderFeedback(`Нарачка #${orderId} е избришана.`);
      loadStats();
    } catch (err) {
      const msg = handleApiError(err, 'Грешка при бришење на нарачка.');
      flashOrderFeedback(msg, 'err');
    }
  };

  const handleQuoteStatusChange = async (
    quoteId: string | number,
    status: QuoteStatus
  ) => {
    try {
      await updateAdminQuoteStatus(token, quoteId, status);
      setQuotes((prev) =>
        prev.map((q) => (String(q.id) === String(quoteId) ? { ...q, status } : q))
      );
      flashQuoteFeedback(`Барањето #${quoteId} е ажурирано во „${status}“.`);
      loadStats();
    } catch (err) {
      const msg = handleApiError(err, 'Грешка при промена на статус.');
      if (!(err instanceof AdminAuthError)) flashQuoteFeedback(msg, 'err');
    }
  };

  const handleDeleteQuote = async (quoteId: string | number) => {
    try {
      await deleteAdminQuote(token, quoteId);
      setQuotes((prev) => prev.filter((q) => String(q.id) !== String(quoteId)));
      flashQuoteFeedback(`Барањето #${quoteId} е избришано.`);
      loadStats();
    } catch (err) {
      const msg = handleApiError(err, 'Грешка при бришење на барањето.');
      if (!(err instanceof AdminAuthError)) flashQuoteFeedback(msg, 'err');
    }
  };

  const handleSaveInlinePrice = async (product: Product) => {
    const raw = priceDrafts[product.id] ?? String(product.prodcenad);
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) {
      flashProductToast('Внесете валидна цена (ненегативен број).', 'err');
      return;
    }

    setSavingPriceId(product.id);
    try {
      const res = await updateAdminProduct(token, product.id, { prodcenad: parsed });
      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? res.product : p))
      );
      setSavedPriceId(product.id);
      flashProductToast(
        `Цената за Шифра ${product.sifra} е зачувана (${formatMkdAmount(parsed)}).`
      );
      window.setTimeout(() => {
        setSavedPriceId((curr) => (curr === product.id ? null : curr));
      }, 2200);
    } catch (err) {
      const msg = handleApiError(err, 'Грешка при зачувување на цената.');
      flashProductToast(msg, 'err');
    } finally {
      setSavingPriceId(null);
    }
  };

  const handleToggleActive = async (product: Product) => {
    const nextAktiven = product.aktiven === 1 ? 0 : 1;
    try {
      const res = await updateAdminProduct(token, product.id, {
        aktiven: nextAktiven,
      });
      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? res.product : p))
      );
      flashProductToast(
        `Артиклот ${product.sifra} е ${nextAktiven === 1 ? 'активиран' : 'деактивиран'}.`
      );
      loadStats();
    } catch (err) {
      const msg = handleApiError(err, 'Грешка при промена на статус.');
      flashProductToast(msg, 'err');
    }
  };

  const handleUploadImage = async (product: Product, file: File | null) => {
    if (!file) return;
    setUploadingId(product.id);
    try {
      const webpBlob = await compressImageToWebp(file, 800, 0.82);
      const uploaded = await uploadAdminProductImage(
        token,
        product.slika_kod,
        webpBlob
      );
      const versionTs = uploaded.updatedAt || String(Date.now());
      const versionNum = Number(versionTs) || Date.now();
      setImageCacheBust((prev) => ({
        ...prev,
        [product.slika_kod]: Date.now(),
      }));
      setProducts((prev) =>
        prev.map((p) =>
          p.slika_kod === product.slika_kod
            ? { ...p, img_v: versionNum, custom_image_at: versionTs, image_status: 'verified' }
            : p.fallback_slika_kod === product.slika_kod
              ? { ...p, fallback_custom_image_at: versionTs, image_status: 'verified' }
              : p
        )
      );
      loadStats();
      flashProductToast(
        `Сликата ${uploaded.key} е успешно прикачена!`
      );
    } catch (err) {
      const msg = handleApiError(err, 'Грешка при прикачување на сликата.');
      flashProductToast(msg, 'err');
    } finally {
      setUploadingId(null);
    }
  };

  const handleConfirmDeleteProduct = async () => {
    if (!deletingProduct) return;
    setDeletingBusy(true);
    try {
      const res = await deleteAdminProduct(token, deletingProduct.id);
      setProducts((prev) => prev.filter((p) => p.id !== deletingProduct.id));
      setProductsTotal((t) => Math.max(0, t - 1));
      flashProductToast(
        `Артиклот ${deletingProduct.sifra} (${res.deletedSlikaKod}) е избришан.`
      );
      setDeletingProduct(null);
      loadStats();
    } catch (err) {
      const msg = handleApiError(err, 'Грешка при бришење на артиклот.');
      flashProductToast(msg, 'err');
    } finally {
      setDeletingBusy(false);
    }
  };

  const handleConfirmBulkStatus = async () => {
    if (!bulkStatusModal) return;
    setBulkStatusBusy(true);
    try {
      const res = await bulkUpdateAdminProductStatus(token, bulkStatusModal);
      setBulkStatusModal(null);
      if (res.action === 'deactivate_all') {
        flashProductToast(
          `Деактивирани се ${formatCount(res.affectedRows)} артикли. Сега сите артикли се скриени од продавницата и можете да ги уредувате и активирате еден по еден.`
        );
      } else {
        flashProductToast(
          `Активирани се ${formatCount(res.affectedRows)} артикли. Каталогот е повторно видлив во продавницата.`
        );
      }
      await Promise.all([loadProducts(), loadStats()]);
    } catch (err) {
      const msg = handleApiError(
        err,
        'Грешка при масовно ажурирање на статусот на артиклите.'
      );
      flashProductToast(msg, 'err');
    } finally {
      setBulkStatusBusy(false);
    }
  };

  // =========================================================================
  // 1. BRANDED MACEDONIAN CYRILLIC LOGIN SCREEN (Deep Navy #1B365D + Blue #2563EB + Crisp White Card)
  // =========================================================================
  if (!token) {
    return (
      <div
        data-testid="admin-login-screen"
        className="min-h-screen bg-gradient-to-br from-[#1B365D] via-[#142947] to-[#0E1E36] text-slate-900 flex flex-col items-center justify-center p-4"
      >
        <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl shadow-black/40 border border-white/15 overflow-hidden">
          {/* Card Navy Header Band */}
          <div className="bg-[#1B365D] px-7 py-6 text-white flex items-center gap-3.5">
            <span className="w-11 h-11 rounded-xl bg-[#2563EB] flex items-center justify-center shrink-0 shadow-lg shadow-blue-900/40">
              <Hammer className="w-5 h-5 text-white stroke-[2.3]" aria-hidden="true" />
            </span>
            <div>
              <h1 className="font-display text-2xl font-bold uppercase tracking-wide leading-none">
                ВИВА ПРОМ
              </h1>
              <p className="text-xs text-blue-200 mt-1">
                Администраторски панел · Каталог и Нарачки
              </p>
            </div>
          </div>

          <div className="p-7 sm:p-8">
            <h2 className="text-lg font-bold text-[#1B365D]">
              Најава за администратор
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Внесете ја вашата администраторска лозинка за пристап до системот.
            </p>

            <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="admin-password"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5"
                >
                  Лозинка
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="admin-password"
                    data-testid="admin-password-input"
                    type={showPassword ? 'text' : 'password'}
                    autoFocus
                    autoComplete="current-password"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Внесете лозинка..."
                    className="w-full pl-10 pr-11 py-3 rounded-lg bg-slate-50 border border-slate-300 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
                  />
                  <button
                    type="button"
                    data-testid="toggle-password-visibility"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Сокриј лозинка' : 'Прикажи лозинка'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-[#1B365D] cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {loginError && (
                <div
                  role="alert"
                  data-testid="admin-login-error"
                  className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700 flex items-center gap-2"
                >
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{loginError}</span>
                </div>
              )}

              <button
                type="submit"
                data-testid="admin-login-btn"
                disabled={loggingIn || !password}
                className="w-full py-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white font-semibold text-sm tracking-wide shadow-md shadow-blue-600/25 transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                {loggingIn && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{loggingIn ? 'Се проверува...' : 'Најави се'}</span>
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-slate-200 text-center">
              <button
                type="button"
                onClick={onNavigateStore}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#2563EB] cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Назад кон продавницата</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. AUTHENTICATED ADMIN DASHBOARD
  // =========================================================================
  return (
    <div
      data-testid="admin-dashboard-shell"
      className="min-h-screen bg-[#F4F6FA] text-slate-900 flex flex-col"
    >
      {/* Top Bar (Deep Navy #1B365D) */}
      <header className="sticky top-0 z-30 bg-[#1B365D] text-white shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 min-h-16 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-[#2563EB] flex items-center justify-center shrink-0">
              <Hammer className="w-4 h-4 text-white stroke-[2.4]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="font-display text-base sm:text-lg font-bold uppercase tracking-wide leading-tight truncate">
                ВИВА ПРОМ · АДМИН
              </div>
              <div className="text-[11px] text-blue-200 mt-0.5 truncate">
                Управување со каталог, цени, слики и нарачки
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onNavigateStore}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Кон продавница</span>
            </button>

            <button
              type="button"
              data-testid="admin-logout-btn"
              onClick={() => handleLogout()}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg bg-red-500/20 hover:bg-red-500/35 border border-red-300/30 text-xs font-semibold text-red-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Одјави се</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="bg-[#152B4A] border-t border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap items-center gap-1.5 sm:gap-2 py-2">
            <button
              type="button"
              data-testid="admin-tab-products"
              onClick={() => setActiveTab('products')}
              className={`inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                activeTab === 'products'
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-blue-100 hover:bg-white/10'
              }`}
            >
              <Package className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Артикли и Слики</span>
            </button>

            <button
              type="button"
              data-testid="admin-tab-image-review"
              onClick={() => setActiveTab('image-review')}
              className={`inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                activeTab === 'image-review'
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-blue-100 hover:bg-white/10'
              }`}
            >
              <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Проверка на слики</span>
              {stats && (stats.imageReviewCount ?? 0) > 0 && (
                <span
                  data-testid="admin-tab-image-review-badge"
                  className="px-1.5 py-0.5 rounded-full bg-amber-400 text-[#1B365D] text-[11px] font-bold tabular-nums"
                >
                  {formatCount(stats.imageReviewCount ?? 0)}
                </span>
              )}
            </button>

            <button
              type="button"
              data-testid="admin-tab-orders"
              onClick={() => setActiveTab('orders')}
              className={`inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                activeTab === 'orders'
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-blue-100 hover:bg-white/10'
              }`}
            >
              <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Нарачки</span>
              {stats && stats.newOrders > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-[#1B365D] text-[11px] font-bold tabular-nums">
                  {stats.newOrders}
                </span>
              )}
            </button>

            <button
              type="button"
              data-testid="admin-tab-quotes"
              onClick={() => setActiveTab('quotes')}
              className={`inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                activeTab === 'quotes'
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-blue-100 hover:bg-white/10'
              }`}
            >
              <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Понуди / Листи</span>
              {stats && stats.newQuotes > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-[#1B365D] text-[11px] font-bold tabular-nums">
                  {stats.newQuotes}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* KPI Stats Strip (GET /api/admin/stats) */}
        <section
          aria-label="Статистика"
          data-testid="admin-stats-strip"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5"
        >
          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Групирани артикли</span>
              <Layers className="w-4 h-4 text-[#2563EB]" />
            </div>
            <div
              data-testid="stat-total-articles"
              className="mt-2 font-display text-2xl font-bold text-[#1B365D] tabular-nums"
            >
              {statsLoading && !stats ? '…' : formatCount(stats?.totalArticles ?? 0)}
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Вкупно SKU</span>
              <Package className="w-4 h-4 text-[#2563EB]" />
            </div>
            <div
              data-testid="stat-total-skus"
              className="mt-2 font-display text-2xl font-bold text-[#1B365D] tabular-nums"
            >
              {statsLoading && !stats ? '…' : formatCount(stats?.totalSkus ?? 0)}
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Активни SKU</span>
              <BarChart3 className="w-4 h-4 text-emerald-600" />
            </div>
            <div
              data-testid="stat-active-skus"
              className="mt-2 font-display text-2xl font-bold text-emerald-700 tabular-nums"
            >
              {statsLoading && !stats ? '…' : formatCount(stats?.activeSkus ?? 0)}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className="rounded-xl bg-white border border-slate-200 hover:border-[#2563EB] p-4 shadow-xs text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Нови / Вкупно нарачки</span>
              <ShoppingBag className="w-4 h-4 text-[#2563EB]" />
            </div>
            <div
              data-testid="stat-orders"
              className="mt-2 font-display text-2xl font-bold text-[#1B365D] tabular-nums"
            >
              {statsLoading && !stats
                ? '…'
                : `${formatCount(stats?.newOrders ?? 0)} / ${formatCount(stats?.totalOrders ?? 0)}`}
            </div>
          </button>

          <button
            type="button"
            data-testid="stat-image-review-card"
            onClick={() => setActiveTab('image-review')}
            className="rounded-xl bg-white border border-amber-200 hover:border-amber-500 p-4 shadow-xs text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>Несигурни слики</span>
              <ShieldAlert className="w-4 h-4 text-amber-600" />
            </div>
            <div
              data-testid="stat-image-review"
              className="mt-2 font-display text-2xl font-bold text-amber-600 tabular-nums"
            >
              {statsLoading && !stats
                ? '…'
                : formatCount(stats?.imageReviewCount ?? 0)}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('products');
              setStatusFilter('flagged');
              setProductsPage(1);
            }}
            className="rounded-xl bg-white border border-slate-200 hover:border-amber-500 p-4 shadow-xs text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Означени (data_flag)</span>
              <AlertTriangle className="w-4 h-4 text-amber-500" />
            </div>
            <div
              data-testid="stat-flagged"
              className="mt-2 font-display text-2xl font-bold text-amber-600 tabular-nums"
            >
              {statsLoading && !stats ? '…' : formatCount(stats?.flaggedCount ?? 0)}
            </div>
          </button>
        </section>

        {activeTab === 'image-review' ? (
          <AdminImageReview
            token={token}
            categories={categories}
            onAuthError={handleLogout}
            onStatsChanged={loadStats}
          />
        ) : activeTab === 'orders' ? (
          /* ================= ORDERS TAB ================= */
          <div className="space-y-4">
            <div className="rounded-xl bg-white border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
              <div className="flex flex-wrap items-center gap-2">
                {['', ...ORDER_STATUSES].map((st) => (
                  <button
                    key={st || 'all'}
                    type="button"
                    onClick={() => setOrderStatusFilter(st)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
                      orderStatusFilter === st
                        ? 'bg-[#2563EB] border-[#2563EB] text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-[#2563EB]'
                    }`}
                  >
                    {st || 'Сите нарачки'}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  loadOrders();
                  loadStats();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-[#2563EB] ${ordersLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Освежи</span>
              </button>
            </div>

            {orderFeedback && (
              <div
                className={`p-3.5 rounded-xl border text-xs font-semibold ${
                  orderFeedback.type === 'err'
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                {orderFeedback.msg}
              </div>
            )}

            {ordersLoading ? (
              <div className="py-16 flex items-center justify-center text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin mr-2 text-[#2563EB]" />
                <span>Се вчитуваат нарачките...</span>
              </div>
            ) : orders.length === 0 ? (
              <div className="rounded-xl bg-white border border-slate-200 p-12 text-center shadow-xs">
                <ShoppingBag className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                <p className="font-display text-xl uppercase text-[#1B365D]">
                  Нема евидентирани нарачки
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Новите онлајн нарачки од продавницата ќе се појават овде автоматски.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {orders.map((order) => (
                  <div
                    key={order.id}
                    data-testid={`admin-order-${order.id}`}
                    className="rounded-xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-display text-xl font-bold text-[#1B365D] tabular-nums">
                            Нарачка #{order.id}
                          </span>
                          <span className="text-xs text-slate-500 tabular-nums">
                            {order.created_at}
                          </span>
                        </div>
                        <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-1 text-xs">
                          <div>
                            <span className="text-slate-500">Купувач: </span>
                            <span className="font-semibold text-slate-900">
                              {order.customer_name}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">Телефон: </span>
                            <a
                              href={safeTelHref(order.phone)}
                              className="font-semibold text-[#2563EB] hover:underline"
                            >
                              {order.phone}
                            </a>
                          </div>
                          {order.customer_email && (
                            <div>
                              <span className="text-slate-500">Е-пошта: </span>
                              <a
                                href={safeMailtoHref(order.customer_email)}
                                className="font-semibold text-[#2563EB] hover:underline break-all"
                              >
                                {order.customer_email}
                              </a>
                            </div>
                          )}
                          <div>
                            <span className="text-slate-500">Адреса: </span>
                            <span className="text-slate-800">{order.address}</span>
                          </div>
                        </div>
                        {order.note && (
                          <div className="mt-1.5 text-xs text-slate-600">
                            <span className="text-slate-500">Забелешка: </span>
                            {order.note}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <label
                          htmlFor={`order-status-${order.id}`}
                          className="sr-only"
                        >
                          Статус за нарачка #{order.id}
                        </label>
                        <select
                          id={`order-status-${order.id}`}
                          data-testid={`order-status-select-${order.id}`}
                          value={order.status}
                          onChange={(e) =>
                            handleOrderStatusChange(
                              order.id,
                              e.target.value as OrderStatus
                            )
                          }
                          className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 focus:border-[#2563EB] text-xs font-bold text-[#1B365D] outline-none cursor-pointer"
                        >
                          {ORDER_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          data-testid={`delete-order-${order.id}`}
                          onClick={() => handleDeleteOrder(order.id)}
                          title="Избриши нарачка"
                          aria-label={`Избриши нарачка #${order.id}`}
                          className="p-2 rounded-lg bg-red-50 border border-red-200 hover:bg-red-100 text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-200 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 uppercase text-[10.5px]">
                            <th className="py-2.5 px-3">Шифра</th>
                            <th className="py-2.5 px-3">Артикл</th>
                            <th className="py-2.5 px-3 text-right">Кол.</th>
                            <th className="py-2.5 px-3 text-right">Ед. цена</th>
                            <th className="py-2.5 px-3 text-right">Износ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {order.items.map((item, idx) => (
                            <tr key={`${item.sifra}-${idx}`}>
                              <td className="py-2 px-3 font-mono font-semibold text-[#2563EB] whitespace-nowrap">
                                Шифра: {item.sifra}
                              </td>
                              <td className="py-2 px-3 text-slate-900 font-medium">
                                <span>{item.naziv_mk}</span>
                                {item.varijanta_vrednost && (
                                  <span className="ml-1.5 inline-block px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-[10.5px] font-semibold text-[#2563EB]">
                                    {item.varijanta_vrednost}
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums text-slate-700">
                                {item.qty}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums text-slate-500">
                                {formatMkdAmount(item.prodcenad)}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums font-semibold text-slate-900">
                                {formatMkdAmount(item.qty * item.prodcenad)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="border-t border-slate-200 bg-slate-50">
                            <td
                              colSpan={4}
                              className="py-2.5 px-3 text-right font-semibold uppercase text-slate-500"
                            >
                              Вкупно за нарачка:
                            </td>
                            <td className="py-2.5 px-3 text-right font-display text-base font-bold text-[#1B365D] tabular-nums">
                              {formatMkdAmount(order.total_mkd)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : activeTab === 'quotes' ? (
          /* ================= QUOTES / MATERIALS LISTS TAB ================= */
          <div className="space-y-4">
            <div className="rounded-xl bg-white border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
              <div className="flex flex-wrap items-center gap-2">
                {['', ...QUOTE_STATUSES].map((st) => (
                  <button
                    key={st || 'all'}
                    type="button"
                    onClick={() => setQuoteStatusFilter(st)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
                      quoteStatusFilter === st
                        ? 'bg-[#2563EB] border-[#2563EB] text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-[#2563EB]'
                    }`}
                  >
                    {st || 'Сите понуди'}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  loadQuotes();
                  loadStats();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-[#2563EB] ${quotesLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Освежи</span>
              </button>
            </div>

            {quoteFeedback && (
              <div
                className={`p-3.5 rounded-xl border text-xs font-semibold ${
                  quoteFeedback.type === 'err'
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                {quoteFeedback.msg}
              </div>
            )}

            {quotesLoading ? (
              <div className="py-16 flex items-center justify-center text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin mr-2 text-[#2563EB]" />
                <span>Се вчитуваат барањата за понуда...</span>
              </div>
            ) : quotes.length === 0 ? (
              <div className="rounded-xl bg-white border border-slate-200 p-12 text-center shadow-xs">
                <FileText className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                <p className="font-display text-xl uppercase text-[#1B365D]">
                  Нема барања за понуда
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Испратените листи на материјали и прикачените фотографии ќе се појават овде.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {quotes.map((quote) => (
                  <div
                    key={quote.id}
                    data-testid={`admin-quote-${quote.id}`}
                    className="rounded-xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-display text-xl font-bold text-[#1B365D] tabular-nums">
                            #{quote.reference}
                          </span>
                          {quote.has_photo && (
                            <span className="px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[11px] font-semibold text-[#2563EB]">
                              Со фотографија
                            </span>
                          )}
                          <span className="text-xs text-slate-500 tabular-nums">
                            {quote.created_at}
                          </span>
                        </div>
                        <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-1 text-xs">
                          <div>
                            <span className="text-slate-500">Клиент: </span>
                            <span className="font-semibold text-slate-900">
                              {quote.customer_name}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">Телефон: </span>
                            <a
                              href={safeTelHref(quote.phone)}
                              className="font-semibold text-[#2563EB] hover:underline"
                            >
                              {quote.phone}
                            </a>
                          </div>
                          {quote.delivery_place && (
                            <div>
                              <span className="text-slate-500">Место: </span>
                              <span className="text-slate-800">{quote.delivery_place}</span>
                            </div>
                          )}
                          {quote.email && (
                            <div>
                              <span className="text-slate-500">Е-пошта: </span>
                              <span className="text-slate-800">{quote.email}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <label
                          htmlFor={`quote-status-${quote.id}`}
                          className="sr-only"
                        >
                          Статус за понуда #{quote.reference}
                        </label>
                        <select
                          id={`quote-status-${quote.id}`}
                          data-testid={`quote-status-select-${quote.id}`}
                          value={quote.status}
                          onChange={(e) =>
                            handleQuoteStatusChange(
                              quote.id,
                              e.target.value as QuoteStatus
                            )
                          }
                          className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 focus:border-[#2563EB] text-xs font-bold text-[#1B365D] outline-none cursor-pointer"
                        >
                          {QUOTE_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          data-testid={`delete-quote-${quote.id}`}
                          onClick={() => handleDeleteQuote(quote.id)}
                          title="Избриши барање"
                          aria-label={`Избриши барање #${quote.reference}`}
                          className="p-2 rounded-lg bg-red-50 border border-red-200 hover:bg-red-100 text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-2 border-t border-slate-100">
                      {quote.has_photo && quote.photo_url && (
                        <div className="md:col-span-5">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                            Прикачена фотографија од листа
                          </div>
                          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 space-y-2">
                            <button
                              type="button"
                              onClick={() =>
                                setZoomedQuotePhoto({
                                  url: quote.photo_url,
                                  reference: quote.reference,
                                  customerName: quote.customer_name,
                                })
                              }
                              className="group relative block w-full overflow-hidden rounded-md border border-slate-200 bg-white cursor-pointer"
                            >
                              <img
                                src={quote.photo_url}
                                alt={`Листа на материјали #${quote.reference}`}
                                data-testid={`admin-quote-photo-${quote.id}`}
                                className="w-full max-h-64 object-contain bg-slate-100"
                              />
                              <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1B365D]/90 text-white text-[11px] font-semibold shadow-sm">
                                <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Зголеми</span>
                              </span>
                            </button>
                            <a
                              href={quote.photo_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline"
                            >
                              <span>Отвори во нов таб</span>
                              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                            </a>
                          </div>
                        </div>
                      )}

                      <div className={quote.has_photo ? 'md:col-span-7' : 'md:col-span-12'}>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                          Опис / Листа на материјали
                        </div>
                        <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                          {quote.materials_list || (
                            <span className="text-slate-400 italic">
                              (Клиентот прикачил фотографија од напишана листа без дополнителен текст.)
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* ================= PRODUCTS & IMAGES TAB ================= */
          <div className="space-y-4">
            {/* Search + Cascading Category Filters + New Product CTA */}
            <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-xs space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="relative flex-1">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    data-testid="admin-product-search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Пребарај по шифра (пр. 4840), slika_kod, назив или parent_naziv..."
                    className="w-full pl-10 pr-9 py-2.5 rounded-lg bg-slate-50 border border-slate-300 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 text-sm text-slate-900 placeholder:text-slate-400 outline-none"
                  />
                  {searchInput && (
                    <button
                      type="button"
                      onClick={() => setSearchInput('')}
                      aria-label="Исчисти пребарување"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    data-testid="admin-status-filter"
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value as ProductStatusFilter);
                      setProductsPage(1);
                    }}
                    aria-label="Филтер по статус"
                    className="px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-300 text-xs font-semibold text-slate-800 outline-none cursor-pointer"
                  >
                    <option value="all">Сите статуси</option>
                    <option value="active">Само активни</option>
                    <option value="inactive">Само неактивни</option>
                    <option value="image_review">За проверка на слика</option>
                    <option value="flagged">Само означени (data_flag)</option>
                  </select>

                  {(stats?.activeSkus ?? 1) > 0 && (
                    <button
                      type="button"
                      data-testid="admin-deactivate-all-btn"
                      onClick={() => setBulkStatusModal('deactivate_all')}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Деактивирај ги сите</span>
                    </button>
                  )}

                  {stats && stats.activeSkus < Math.max(0, stats.totalSkus - 10) && (
                    <button
                      type="button"
                      data-testid="admin-activate-all-btn"
                      onClick={() => setBulkStatusModal('activate_all')}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 text-xs font-bold cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Активирај ги сите</span>
                    </button>
                  )}

                  <button
                    type="button"
                    data-testid="admin-new-product-btn"
                    onClick={() => setNewModalOpen(true)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                    <span>Нов артикл</span>
                  </button>
                </div>
              </div>

              {/* 3-Level Cascading Category Filters */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select
                  value={catFilter}
                  onChange={(e) => {
                    setCatFilter(e.target.value);
                    setPodFilter('');
                    setPodPodFilter('');
                    setProductsPage(1);
                  }}
                  aria-label="Главна категорија"
                  className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800 outline-none cursor-pointer"
                >
                  <option value="">Сите главни категории</option>
                  {categories.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name} ({formatCount(c.sku_count)})
                    </option>
                  ))}
                </select>

                <select
                  value={podFilter}
                  disabled={!selectedMainCatNode}
                  onChange={(e) => {
                    setPodFilter(e.target.value);
                    setPodPodFilter('');
                    setProductsPage(1);
                  }}
                  aria-label="Поткатегорија"
                  className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 disabled:opacity-50 text-xs font-medium text-slate-800 outline-none cursor-pointer"
                >
                  <option value="">Сите поткатегории</option>
                  {(selectedMainCatNode?.children ?? []).map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name} ({formatCount(s.sku_count)})
                    </option>
                  ))}
                </select>

                <select
                  value={podPodFilter}
                  disabled={!selectedPodCatNode}
                  onChange={(e) => {
                    setPodPodFilter(e.target.value);
                    setProductsPage(1);
                  }}
                  aria-label="Под-поткатегорија"
                  className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 disabled:opacity-50 text-xs font-medium text-slate-800 outline-none cursor-pointer"
                >
                  <option value="">Сите под-поткатегории</option>
                  {(selectedPodCatNode?.children ?? []).map((ss) => (
                    <option key={ss.name} value={ss.name}>
                      {ss.name} ({formatCount(ss.sku_count)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {stats && stats.activeSkus < Math.max(0, stats.totalSkus - 10) && (
              <div
                data-testid="admin-deactivated-banner"
                className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900"
              >
                <div className="flex items-start gap-2.5">
                  <EyeOff
                    className="w-4 h-4 text-amber-600 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div>
                    {stats.activeSkus === 0 ? (
                      <>
                        <strong className="font-bold">
                          Сите артикли се деактивирани (0 активни).
                        </strong>{' '}
                        Продавницата моментално не прикажува артикли. Уредете ги и кликнете на{' '}
                        <span className="font-semibold">„Неактивен“ → „Активен“</span>{' '}
                        (или во „Уреди“) за да ги објавувате еден по еден.
                      </>
                    ) : (
                      <>
                        <strong className="font-bold">
                          Режим на постепено објавување:
                        </strong>{' '}
                        активни се{' '}
                        <span className="font-bold tabular-nums">
                          {formatCount(stats.activeSkus)}
                        </span>{' '}
                        од{' '}
                        <span className="font-bold tabular-nums">
                          {formatCount(stats.totalSkus)}
                        </span>{' '}
                        SKU артикли. Само активните артикли се видливи во продавницата.
                      </>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {stats.activeSkus > 0 && statusFilter !== 'active' && (
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFilter('active');
                        setProductsPage(1);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Прикажи активни ({formatCount(stats.activeSkus)})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setBulkStatusModal('activate_all')}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer whitespace-nowrap"
                  >
                    Активирај ги сите
                  </button>
                </div>
              </div>
            )}

            {productToast && (
              <div
                data-testid="admin-product-toast"
                className={`p-3.5 rounded-xl border text-xs font-semibold ${
                  productToast.type === 'err'
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                {productToast.msg}
              </div>
            )}

            <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
              <span>
                Пронајдени{' '}
                <strong className="text-[#1B365D]">
                  {formatCount(productsTotal)}
                </strong>{' '}
                SKU редови · Страница {productsPage} од {productsTotalPages}
              </span>
              {(searchInput || catFilter || statusFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setDebouncedSearch('');
                    setCatFilter('');
                    setPodFilter('');
                    setPodPodFilter('');
                    setStatusFilter('all');
                    setProductsPage(1);
                  }}
                  className="text-[#2563EB] hover:underline font-semibold cursor-pointer"
                >
                  Исчисти филтри
                </button>
              )}
            </div>

            {/* Products Table */}
            <div className="rounded-xl bg-white border border-slate-200 overflow-x-auto shadow-xs">
              {productsLoading ? (
                <div className="py-16 flex items-center justify-center text-slate-500">
                  <Loader2 className="w-5 h-5 animate-spin mr-2 text-[#2563EB]" />
                  <span>Се пребарува каталогот...</span>
                </div>
              ) : products.length === 0 ? (
                <div className="py-14 text-center text-sm text-slate-500">
                  Нема пронајдени артикли за зададените филтри.
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 uppercase text-[10.5px]">
                      <th className="py-3 px-3">Слика</th>
                      <th className="py-3 px-3">Шифра / Артикл / Варијанта</th>
                      <th className="py-3 px-3">Категорија</th>
                      <th className="py-3 px-3">Цена (МКД)</th>
                      <th className="py-3 px-3">Статус</th>
                      <th className="py-3 px-3 text-right">Акции</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {products.map((product) => {
                      const draftVal =
                        priceDrafts[product.id] ?? String(product.prodcenad);
                      const isDirty = Number(draftVal) !== Number(product.prodcenad);
                      const isSaving = savingPriceId === product.id;
                      const isSaved = savedPriceId === product.id;
                      const isUploading = uploadingId === product.id;

                      return (
                        <tr
                          key={product.id}
                          data-testid={`admin-product-row-${product.sifra}`}
                          className="hover:bg-slate-50/80"
                        >
                          {/* Thumbnail + WebP Upload */}
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2.5">
                              <div className="w-12 h-12 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 shrink-0">
                                <ProductImage
                                  slikaKod={product.slika_kod}
                                  fallbackSlikaKod={product.fallback_slika_kod}
                                  imgV={product.img_v}
                                  customImageAt={product.custom_image_at}
                                  fallbackCustomImageAt={product.fallback_custom_image_at}
                                  sifra={product.sifra}
                                  alt={product.naziv_mk}
                                  kategorija={product.kategorija}
                                  cacheBust={imageCacheBust[product.slika_kod]}
                                  compact
                                  className="w-full h-full"
                                />
                              </div>

                              <label
                                data-testid={`upload-image-label-${product.sifra}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-blue-50 border border-blue-200 hover:bg-blue-100 text-[11px] font-semibold text-[#1B365D] cursor-pointer whitespace-nowrap"
                              >
                                {isUploading ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2563EB]" />
                                ) : (
                                  <ImagePlus className="w-3.5 h-3.5 text-[#2563EB]" />
                                )}
                                <span>{isUploading ? '...' : 'Слика'}</span>
                                <input
                                  type="file"
                                  data-testid={`upload-image-input-${product.sifra}`}
                                  accept="image/jpeg,image/png,image/webp"
                                  className="hidden"
                                  disabled={isUploading}
                                  onChange={(e) => {
                                    const f = e.target.files?.[0] ?? null;
                                    handleUploadImage(product, f);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                            </div>
                          </td>

                          {/* Шифра + Name + Variant Metadata */}
                          <td className="py-3 px-3 max-w-xs">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-bold text-[#2563EB] tabular-nums">
                                Шифра: {product.sifra}
                              </span>
                              {product.slika_kod !== product.sifra && (
                                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                  img: {product.slika_kod}
                                </span>
                              )}
                            </div>
                            <div className="font-semibold text-slate-900 text-sm leading-snug mt-0.5">
                              {product.naziv_mk}
                            </div>
                            {(product.parent_sku || product.varijanta_vrednost) && (
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px]">
                                {product.parent_sku && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono">
                                    Parent: {product.parent_sku}
                                  </span>
                                )}
                                {product.varijanta_vrednost && (
                                  <span className="px-1.5 py-0.5 rounded bg-blue-50 text-[#2563EB] font-semibold">
                                    {product.varijanta_vrednost}
                                  </span>
                                )}
                                {(product.broj_varijanti ?? 1) > 1 && (
                                  <span className="text-slate-500">
                                    ({product.broj_varijanti} варијанти)
                                  </span>
                                )}
                              </div>
                            )}
                            {product.image_status === 'missing' && (
                              <div
                                data-testid={`img-warn-${product.sifra}`}
                                className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-50 border border-red-200 text-[10px] font-semibold text-red-700"
                              >
                                <AlertTriangle className="w-3 h-3 shrink-0 text-red-600" />
                                <span>Нема слика — прикачи</span>
                              </div>
                            )}
                            {product.image_status === 'uncertain' && !product.custom_image_at && (
                              <div
                                data-testid={`img-warn-${product.sifra}`}
                                className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-orange-50 border border-orange-200 text-[10px] font-semibold text-orange-800"
                              >
                                <AlertTriangle className="w-3 h-3 shrink-0 text-orange-600" />
                                <span>Несигурна слика — провери</span>
                              </div>
                            )}
                            {product.image_status === 'universal' && !product.custom_image_at && (
                              <div
                                data-testid={`img-warn-${product.sifra}`}
                                className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-semibold text-amber-800"
                              >
                                <AlertTriangle className="w-3 h-3 shrink-0 text-amber-600" />
                                <span>Универзална слика — замени со реална</span>
                              </div>
                            )}
                            {product.data_flag && (
                              <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] text-amber-800">
                                <AlertTriangle className="w-3 h-3 shrink-0 text-amber-600" />
                                <span>{product.data_flag}</span>
                              </div>
                            )}
                          </td>

                          {/* Category path */}
                          <td className="py-3 px-3 max-w-[230px]">
                            <div className="font-semibold text-slate-800">
                              {product.kategorija}
                            </div>
                            <div className="text-[11px] text-slate-600">
                              {product.podkategorija}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {product.pod_podkategorija}
                            </div>
                          </td>

                          {/* Inline Price Editor */}
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={0}
                                step="any"
                                data-testid={`price-input-${product.sifra}`}
                                value={draftVal}
                                onChange={(e) =>
                                  setPriceDrafts((prev) => ({
                                    ...prev,
                                    [product.id]: e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    handleSaveInlinePrice(product);
                                  }
                                }}
                                aria-label={`Цена за ${product.naziv_mk}`}
                                className="w-24 px-2.5 py-1.5 rounded-md bg-slate-50 border border-slate-300 focus:border-[#2563EB] text-sm font-bold text-slate-900 tabular-nums outline-none"
                              />
                              <button
                                type="button"
                                data-testid={`save-price-${product.sifra}`}
                                onClick={() => handleSaveInlinePrice(product)}
                                disabled={isSaving}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                                  isSaved
                                    ? 'bg-emerald-600 text-white'
                                    : isDirty
                                      ? 'bg-[#2563EB] text-white'
                                      : 'bg-slate-100 border border-slate-200 text-slate-700 hover:border-[#2563EB]'
                                }`}
                              >
                                {isSaving ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : isSaved ? (
                                  <Check className="w-3.5 h-3.5" />
                                ) : (
                                  <Save className="w-3.5 h-3.5" />
                                )}
                                <span>{isSaved ? 'OK' : 'Зачувај'}</span>
                              </button>
                            </div>
                          </td>

                          {/* Active Toggle */}
                          <td className="py-3 px-3">
                            <button
                              type="button"
                              data-testid={`toggle-active-${product.sifra}`}
                              onClick={() => handleToggleActive(product)}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer ${
                                product.aktiven === 1
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                  : 'bg-red-50 border-red-200 text-red-700'
                              }`}
                            >
                              {product.aktiven === 1 ? 'Активен' : 'Неактивен'}
                            </button>
                          </td>

                          {/* Edit + Delete Actions */}
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                data-testid={`edit-product-${product.sifra}`}
                                onClick={() => setEditingProduct(product)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-100 hover:bg-blue-50 border border-slate-200 hover:border-[#2563EB] text-xs font-semibold text-slate-800 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5 text-[#2563EB]" />
                                <span>Уреди</span>
                              </button>

                              <button
                                type="button"
                                data-testid={`delete-product-${product.sifra}`}
                                onClick={() => setDeletingProduct(product)}
                                title="Избриши артикл"
                                aria-label={`Избриши ${product.naziv_mk}`}
                                className="p-1.5 rounded-md bg-red-50 hover:bg-red-100 border border-red-200 text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {/* Pagination */}
            {productsTotalPages > 1 && (
              <div className="flex items-center justify-between pt-2">
                <span className="text-xs text-slate-600 tabular-nums">
                  Страница {productsPage} од {productsTotalPages}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={productsPage <= 1}
                    onClick={() => setProductsPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-[#2563EB] disabled:opacity-40 text-xs font-semibold text-slate-800 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Претходна</span>
                  </button>
                  <button
                    type="button"
                    disabled={productsPage >= productsTotalPages}
                    onClick={() =>
                      setProductsPage((p) => Math.min(productsTotalPages, p + 1))
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-[#2563EB] disabled:opacity-40 text-xs font-semibold text-slate-800 cursor-pointer"
                  >
                    <span>Следна</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Zoomed Quote Photo Modal */}
      {zoomedQuotePhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Фотографија од листа #${zoomedQuotePhoto.reference}`}
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setZoomedQuotePhoto(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[#1B365D] text-white flex items-center justify-between gap-4">
              <div>
                <div className="font-display text-lg font-bold">
                  Листа на материјали · #{zoomedQuotePhoto.reference}
                </div>
                <div className="text-xs text-blue-200">
                  Клиент: {zoomedQuotePhoto.customerName}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={zoomedQuotePhoto.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold text-white"
                >
                  <span>Отвори оригинал</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={() => setZoomedQuotePhoto(null)}
                  aria-label="Затвори преглед"
                  className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-slate-100 p-4 flex items-center justify-center">
              <img
                src={zoomedQuotePhoto.url}
                alt={`Листа на материјали #${zoomedQuotePhoto.reference}`}
                className="max-w-full max-h-[75vh] object-contain rounded-lg shadow-sm"
              />
            </div>
          </div>
        </div>
      )}

      {/* New Product Modal */}
      {newModalOpen && (
        <ProductFormModal
          title="Додај нов артикл"
          categories={categories}
          onClose={() => setNewModalOpen(false)}
          onSubmit={async (values, imageFile) => {
            // Compress before inserting into D1 so unreadable files fail before creating a row
            const webpBlob = imageFile
              ? await compressImageToWebp(imageFile, 800, 0.82)
              : null;

            const res = await createAdminProduct(token, values);

            if (webpBlob && res.product?.slika_kod) {
              try {
                await uploadAdminProductImage(token, res.product.slika_kod, webpBlob);
                setImageCacheBust((prev) => ({
                  ...prev,
                  [res.product.slika_kod]: Date.now(),
                }));
              } catch (uploadErr) {
                // Close modal so retrying cannot create duplicate SKUs
                setNewModalOpen(false);
                const msg = handleApiError(
                  uploadErr,
                  'Сликата не можеше да се прикачи.'
                );
                flashProductToast(
                  `Артиклот ${res.product.sifra} е креиран, но сликата не се прикачи (${msg}). Прикачете ја преку копчето „Слика“.`,
                  'err'
                );
                loadProducts();
                loadStats();
                return;
              }
            }

            setNewModalOpen(false);
            flashProductToast(
              webpBlob
                ? `Додаден нов артикл со слика: ${res.product.naziv_mk} (Шифра: ${res.product.sifra}).`
                : `Додаден нов артикл: ${res.product.naziv_mk} (Шифра: ${res.product.sifra}).`
            );
            loadProducts();
            loadStats();
          }}
        />
      )}

      {/* Edit Product Modal */}
      {editingProduct && (
        <ProductFormModal
          title={`Уреди артикл · Шифра ${editingProduct.sifra}`}
          categories={categories}
          initial={editingProduct}
          onClose={() => setEditingProduct(null)}
          onSubmit={async (values, imageFile) => {
            const webpBlob = imageFile
              ? await compressImageToWebp(imageFile, 800, 0.82)
              : null;

            const res = await updateAdminProduct(token, editingProduct.id, {
              sifra: values.sifra,
              naziv_mk: values.naziv_mk,
              parent_naziv: values.parent_naziv || values.naziv_mk,
              prodcenad: values.prodcenad,
              kategorija: values.kategorija,
              podkategorija: values.podkategorija,
              pod_podkategorija: values.pod_podkategorija,
              varijanta_tip: values.varijanta_tip,
              varijanta_vrednost: values.varijanta_vrednost,
              opis_mk: values.opis_mk,
              aktiven: values.activate_all_variants ? 1 : values.aktiven,
              activate_all_variants: Boolean(values.activate_all_variants),
            });

            let updatedProduct = res.product;
            if (webpBlob && updatedProduct?.slika_kod) {
              const uploaded = await uploadAdminProductImage(
                token,
                updatedProduct.slika_kod,
                webpBlob
              );
              const versionTs = uploaded.updatedAt || String(Date.now());
              const versionNum = Number(versionTs) || Date.now();
              updatedProduct = {
                ...updatedProduct,
                img_v: versionNum,
                custom_image_at: versionTs,
                image_status: 'verified',
              };
              setImageCacheBust((prev) => ({
                ...prev,
                [updatedProduct.slika_kod]: Date.now(),
              }));
            }

            setProducts((prev) =>
              prev.map((p) => (p.id === editingProduct.id ? updatedProduct : p))
            );
            setPriceDrafts((prev) => ({
              ...prev,
              [editingProduct.id]: String(updatedProduct.prodcenad),
            }));
            setEditingProduct(null);
            if (values.activate_all_variants) {
              flashProductToast(
                `Артиклот ${updatedProduct.sifra} и сите негови димензии се активирани и ажурирани.`
              );
              loadProducts();
            } else {
              flashProductToast(`Артиклот ${updatedProduct.sifra} е ажуриран.`);
            }
            loadStats();
          }}
        />
      )}

      {/* Confirm Delete Product Modal */}
      {deletingProduct && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="confirm-delete-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingBusy) {
              setDeletingProduct(null);
            }
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-base font-bold text-[#1B365D]">
                  Потврди бришење на артикл
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Дали сте сигурни дека сакате трајно да го избришете{' '}
                  <strong>{deletingProduct.naziv_mk}</strong> (Шифра:{' '}
                  <code className="font-mono text-[#2563EB]">
                    {deletingProduct.sifra}
                  </code>
                  )? Ќе се избрише и неговата прикачена слика (ако постои).
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => setDeletingProduct(null)}
                className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Откажи
              </button>
              <button
                type="button"
                data-testid="confirm-delete-product-btn"
                disabled={deletingBusy}
                onClick={handleConfirmDeleteProduct}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
              >
                {deletingBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Избриши трајно</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Bulk Deactivate / Activate All Products Modal */}
      {bulkStatusModal && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="confirm-bulk-status-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !bulkStatusBusy) {
              setBulkStatusModal(null);
            }
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <span
                className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                  bulkStatusModal === 'deactivate_all'
                    ? 'bg-rose-100 text-rose-600'
                    : 'bg-emerald-100 text-emerald-600'
                }`}
              >
                {bulkStatusModal === 'deactivate_all' ? (
                  <EyeOff className="w-5 h-5" />
                ) : (
                  <Eye className="w-5 h-5" />
                )}
              </span>
              <div>
                <h3 className="text-base font-bold text-[#1B365D]">
                  {bulkStatusModal === 'deactivate_all'
                    ? 'Деактивирај ги сите артикли?'
                    : 'Активирај ги сите артикли?'}
                </h3>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                  {bulkStatusModal === 'deactivate_all' ? (
                    <>
                      Сите{' '}
                      <strong className="tabular-nums">
                        {formatCount(stats?.activeSkus ?? 0)}
                      </strong>{' '}
                      активни артикли веднаш ќе бидат скриени од онлајн продавницата.
                      Ниту еден податок, цена или слика нема да се избрише — ќе можете
                      да ги уредувате и да ги активирате еден по еден.
                    </>
                  ) : (
                    <>
                      Сите артикли од каталогот повторно ќе станат{' '}
                      <strong>Активни</strong> и веднаш видливи за купувачите во онлајн
                      продавницата (сметководствените услуги остануваат скриени).
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={bulkStatusBusy}
                onClick={() => setBulkStatusModal(null)}
                className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Откажи
              </button>
              <button
                type="button"
                data-testid="confirm-bulk-status-btn"
                disabled={bulkStatusBusy}
                onClick={handleConfirmBulkStatus}
                className={`px-4 py-2 rounded-lg disabled:opacity-50 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${
                  bulkStatusModal === 'deactivate_all'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {bulkStatusBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {bulkStatusModal === 'deactivate_all'
                    ? 'Да, деактивирај ги сите'
                    : 'Да, активирај ги сите'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface ProductFormModalProps {
  title: string;
  categories: MainCategoryNode[];
  initial?: Product;
  onClose: () => void;
  onSubmit: (
    values: {
      sifra: string;
      naziv_mk: string;
      parent_naziv?: string;
      prodcenad: number;
      kategorija: string;
      podkategorija: string;
      pod_podkategorija: string;
      aktiven: number;
      parent_sku?: string;
      varijanta_tip?: string;
      varijanta_vrednost?: string;
      opis_mk?: string;
      activate_all_variants?: boolean;
    },
    imageFile?: File | null
  ) => Promise<void>;
}

function ProductFormModal({
  title,
  categories,
  initial,
  onClose,
  onSubmit,
}: ProductFormModalProps) {
  const defaultMain = initial?.kategorija || categories[0]?.name || 'Наши производи';
  const [sifra, setSifra] = useState(initial?.sifra || '');
  const [nazivMk, setNazivMk] = useState(initial?.naziv_mk || '');
  const [parentNaziv, setParentNaziv] = useState(initial?.parent_naziv || '');
  const [prodcenad, setProdcenad] = useState(String(initial?.prodcenad ?? 0));
  const [kategorija, setKategorija] = useState(defaultMain);

  const mainObj = useMemo(
    () => categories.find((c) => c.name === kategorija) ?? categories[0],
    [categories, kategorija]
  );

  const [podkategorija, setPodkategorija] = useState(
    initial?.podkategorija || mainObj?.children[0]?.name || ''
  );

  const subObj = useMemo(
    () =>
      mainObj?.children.find((s) => s.name === podkategorija) ??
      mainObj?.children[0],
    [mainObj, podkategorija]
  );

  const [podPodkategorija, setPodPodkategorija] = useState(
    initial?.pod_podkategorija || subObj?.children[0]?.name || ''
  );
  const [parentSku, setParentSku] = useState(initial?.parent_sku || '');
  const [isVariantMode, setIsVariantMode] = useState(
    Boolean(initial?.varijanta_vrednost)
  );
  const [varijantaTip, setVarijantaTip] = useState(
    initial?.varijanta_tip || 'Димензија / Големина'
  );
  const [varijantaVrednost, setVarijantaVrednost] = useState(
    initial?.varijanta_vrednost || ''
  );
  const [opisMk, setOpisMk] = useState(initial?.opis_mk || '');
  const [aktiven, setAktiven] = useState<number>(initial?.aktiven ?? 1);
  const [activateAllVariants, setActivateAllVariants] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [saving, onClose]);

  const handleMainChange = (nextMain: string) => {
    setKategorija(nextMain);
    const nextMainNode = categories.find((c) => c.name === nextMain);
    const firstSub = nextMainNode?.children[0];
    setPodkategorija(firstSub?.name || '');
    setPodPodkategorija(firstSub?.children[0]?.name || '');
  };

  const handleSubChange = (nextSub: string) => {
    setPodkategorija(nextSub);
    const nextSubNode = mainObj?.children.find((s) => s.name === nextSub);
    setPodPodkategorija(nextSubNode?.children[0]?.name || '');
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await onSubmit(
        {
          sifra: sifra.trim(),
          naziv_mk: nazivMk.trim(),
          parent_naziv: initial ? parentNaziv.trim() || nazivMk.trim() : undefined,
          prodcenad: Number(prodcenad),
          kategorija,
          podkategorija,
          pod_podkategorija: podPodkategorija,
          aktiven: activateAllVariants ? 1 : aktiven,
          activate_all_variants: Boolean(
            initial && (initial.broj_varijanti ?? 1) > 1 && activateAllVariants
          ),
          parent_sku: !initial && isVariantMode ? parentSku.trim() || undefined : undefined,
          varijanta_tip:
            isVariantMode || initial?.varijanta_tip ? varijantaTip.trim() : '',
          varijanta_vrednost:
            isVariantMode || initial?.varijanta_vrednost
              ? varijantaVrednost.trim()
              : '',
          opis_mk: opisMk.trim(),
        },
        imageFile
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Грешка при зачувување.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="product-form-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl">
        <div className="px-6 py-4 bg-[#1B365D] text-white flex items-center justify-between">
          <h2 className="font-display text-xl font-bold uppercase tracking-wide">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Затвори"
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                Шифра *
              </label>
              <input
                type="text"
                data-testid="modal-sifra-input"
                required
                value={sifra}
                onChange={(e) => setSifra(e.target.value)}
                placeholder="пр. TEST-999"
                className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 focus:border-[#2563EB] text-sm text-slate-900 outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                Цена (МКД) *
              </label>
              <input
                type="number"
                data-testid="modal-price-input"
                min={0}
                step="any"
                required
                value={prodcenad}
                onChange={(e) => setProdcenad(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 focus:border-[#2563EB] text-sm text-slate-900 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Назив (Македонски) *
            </label>
            <input
              type="text"
              data-testid="modal-name-input"
              required
              value={nazivMk}
              onChange={(e) => setNazivMk(e.target.value)}
              placeholder="пр. БЕТОНСКА ЧЕШМА (СИВА)"
              className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 focus:border-[#2563EB] text-sm text-slate-900 outline-none"
            />
          </div>

          {initial && (
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                Основен назив (parent_naziv)
              </label>
              <input
                type="text"
                value={parentNaziv}
                onChange={(e) => setParentNaziv(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 focus:border-[#2563EB] text-sm text-slate-900 outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Главна категорија *
            </label>
            <select
              data-testid="modal-kategorija-select"
              value={kategorija}
              onChange={(e) => handleMainChange(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900 outline-none"
            >
              {categories.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Поткатегорија *
            </label>
            <select
              data-testid="modal-podkategorija-select"
              value={podkategorija}
              onChange={(e) => handleSubChange(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900 outline-none"
            >
              {(mainObj?.children ?? []).map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Под-поткатегорија *
            </label>
            <select
              data-testid="modal-podpodkategorija-select"
              value={podPodkategorija}
              onChange={(e) => setPodPodkategorija(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900 outline-none"
            >
              {(subObj?.children ?? []).map((ss) => (
                <option key={ss.name} value={ss.name}>
                  {ss.name}
                </option>
              ))}
            </select>
          </div>

          {/* Optional Dimension Variant Fields */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-3">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#1B365D] cursor-pointer">
              <input
                type="checkbox"
                checked={isVariantMode}
                onChange={(e) => setIsVariantMode(e.target.checked)}
                className="accent-[#2563EB]"
              />
              <span>
                {initial
                  ? 'Варијанта / димензија'
                  : 'Додај како димензија на постоечки артикл (parent_sku)'}
              </span>
            </label>

            {isVariantMode && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {!initial && (
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Parent SKU
                    </label>
                    <input
                      type="text"
                      value={parentSku}
                      onChange={(e) => setParentSku(e.target.value)}
                      placeholder="пр. P-2498"
                      className="w-full px-2.5 py-1.5 rounded-md bg-white border border-slate-300 text-xs text-slate-900 outline-none"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Тип на варијанта
                  </label>
                  <input
                    type="text"
                    value={varijantaTip}
                    onChange={(e) => setVarijantaTip(e.target.value)}
                    placeholder="Димензија / Големина"
                    className="w-full px-2.5 py-1.5 rounded-md bg-white border border-slate-300 text-xs text-slate-900 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Вредност
                  </label>
                  <input
                    type="text"
                    value={varijantaVrednost}
                    onChange={(e) => setVarijantaVrednost(e.target.value)}
                    placeholder="пр. 2.6M"
                    className="w-full px-2.5 py-1.5 rounded-md bg-white border border-slate-300 text-xs text-slate-900 outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="modal-opis-input"
                className="block text-[11px] font-bold uppercase tracking-wider text-slate-600"
              >
                Опис (МК)
              </label>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {opisMk.trim().length} знаци
              </span>
            </div>
            <textarea
              id="modal-opis-input"
              data-testid="modal-opis-input"
              rows={3}
              value={opisMk}
              onChange={(e) => setOpisMk(e.target.value)}
              placeholder={
                initial
                  ? 'Краток и природен опис на производот (1–2 реченици на македонски)...'
                  : 'Краток опис на производот (опционално — ако остане празно, автоматски ќе се генерира).'
              }
              className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 focus:border-[#2563EB] text-sm text-slate-900 placeholder:text-slate-400 outline-none resize-y"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              {initial
                ? 'Замени слика на артикл (опционално — автоматски WebP 800×800)'
                : 'Слика на артикл (опционално — автоматски WebP 800×800)'}
            </label>
            <input
              type="file"
              data-testid="modal-image-input"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
              className="w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-md file:border-0 file:bg-blue-50 file:text-[#2563EB] file:font-semibold hover:file:bg-blue-100 cursor-pointer"
            />
          </div>

          <div className="space-y-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                data-testid="modal-active-checkbox"
                checked={aktiven === 1}
                onChange={(e) => {
                  const next = e.target.checked ? 1 : 0;
                  setAktiven(next);
                  if (next === 0) setActivateAllVariants(false);
                }}
                className="accent-[#2563EB]"
              />
              <span>Активен артикл (видлив во продавницата)</span>
            </label>

            {initial && (initial.broj_varijanti ?? 1) > 1 && (
              <label className="flex items-center gap-2 text-xs font-semibold text-[#1B365D] cursor-pointer pl-0.5">
                <input
                  type="checkbox"
                  data-testid="modal-activate-all-variants"
                  checked={activateAllVariants}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setActivateAllVariants(next);
                    if (next) setAktiven(1);
                  }}
                  className="accent-[#2563EB]"
                />
                <span>
                  Активирај ги сите димензии на овој артикл ({initial.broj_varijanti} варијанти)
                </span>
              </label>
            )}
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Откажи
            </button>
            <button
              type="submit"
              data-testid="modal-save-product-btn"
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              {saving ? 'Зачувување...' : 'Зачувај'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
