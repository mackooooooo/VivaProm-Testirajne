import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Hammer,
  ImagePlus,
  Loader2,
  Lock,
  LogOut,
  Package,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  adminLogin,
  createAdminProduct,
  deleteAdminOrder,
  fetchAdminOrders,
  fetchAdminProducts,
  fetchCategories,
  updateAdminOrderStatus,
  updateAdminProduct,
  uploadAdminProductImage,
} from '../services/api';
import type {
  MainCategoryNode,
  OrderRecord,
  OrderStatus,
  Product,
} from '../types/store';
import {
  compressImageToWebp,
  formatCount,
  formatMkdAmount,
} from '../utils/storeLogic';
import { ProductImage } from './ProductImage';

const ADMIN_TOKEN_KEY = 'vivaprom_admin_token_v1';
const ORDER_STATUSES: OrderStatus[] = [
  'Ново',
  'Во обработка',
  'Испратено',
  'Завршено',
];

interface AdminDashboardProps {
  onNavigateStore: () => void;
}

export function AdminDashboard({ onNavigateStore }: AdminDashboardProps) {
  const [token, setToken] = useState<string>(() => {
    try {
      return window.localStorage.getItem(ADMIN_TOKEN_KEY) || '';
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [activeTab, setActiveTab] = useState<'orders' | 'products'>('orders');
  const [categories, setCategories] = useState<MainCategoryNode[]>([]);

  // Orders state
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('');
  const [orderFeedback, setOrderFeedback] = useState<string | null>(null);

  // Products state
  const [products, setProducts] = useState<Product[]>([]);
  const [productsTotal, setProductsTotal] = useState(0);
  const [productsPage, setProductsPage] = useState(1);
  const [productsTotalPages, setProductsTotalPages] = useState(1);
  const [productsLoading, setProductsLoading] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Inline price editing & upload feedback
  const [priceDrafts, setPriceDrafts] = useState<Record<number, string>>({});
  const [savingPriceId, setSavingPriceId] = useState<number | null>(null);
  const [savedPriceId, setSavedPriceId] = useState<number | null>(null);
  const [uploadingId, setUploadingId] = useState<number | null>(null);
  const [imageCacheBust, setImageCacheBust] = useState<Record<string, number>>({});
  const [productToast, setProductToast] = useState<string | null>(null);

  // Add / Edit Product Modal
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  const handleLogout = useCallback(() => {
    setToken('');
    try {
      window.localStorage.removeItem(ADMIN_TOKEN_KEY);
    } catch {
      // ignore
    }
  }, []);

  const flashProductToast = (msg: string) => {
    setProductToast(msg);
    window.setTimeout(() => setProductToast(null), 3500);
  };

  const flashOrderFeedback = (msg: string) => {
    setOrderFeedback(msg);
    window.setTimeout(() => setOrderFeedback(null), 3500);
  };

  // Load categories for dropdowns
  useEffect(() => {
    fetchCategories()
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

  const loadOrders = useCallback(async () => {
    if (!token) return;
    setOrdersLoading(true);
    try {
      const data = await fetchAdminOrders(token, orderStatusFilter || undefined);
      setOrders(data.orders);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('сесија') || msg.includes('најава') || msg.includes('401')) {
        handleLogout();
      }
    } finally {
      setOrdersLoading(false);
    }
  }, [token, orderStatusFilter, handleLogout]);

  const loadProducts = useCallback(async () => {
    if (!token) return;
    setProductsLoading(true);
    try {
      const data = await fetchAdminProducts(token, {
        q: debouncedSearch,
        kategorija: catFilter,
        flagged: flaggedOnly,
        status: statusFilter,
        page: productsPage,
        limit: 25,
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
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('сесија') || msg.includes('најава') || msg.includes('401')) {
        handleLogout();
      }
    } finally {
      setProductsLoading(false);
    }
  }, [
    token,
    debouncedSearch,
    catFilter,
    flaggedOnly,
    statusFilter,
    productsPage,
    handleLogout,
  ]);

  useEffect(() => {
    if (!token) return;
    if (activeTab === 'orders') {
      loadOrders();
    } else {
      loadProducts();
    }
  }, [token, activeTab, loadOrders, loadProducts]);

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
      setLoginError(err instanceof Error ? err.message : 'Неуспешна најава.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleOrderStatusChange = async (orderId: number, status: OrderStatus) => {
    try {
      await updateAdminOrderStatus(token, orderId, status);
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status } : o))
      );
      flashOrderFeedback(`Нарачка #${orderId} ажурирана во „${status}“.`);
    } catch (err) {
      flashOrderFeedback(
        err instanceof Error ? err.message : 'Грешка при промена на статус.'
      );
    }
  };

  const handleDeleteOrder = async (orderId: number) => {
    try {
      await deleteAdminOrder(token, orderId);
      setOrders((prev) => prev.filter((o) => o.id !== orderId));
      flashOrderFeedback(`Нарачка #${orderId} е избришана.`);
    } catch (err) {
      flashOrderFeedback(
        err instanceof Error ? err.message : 'Грешка при бришење на нарачка.'
      );
    }
  };

  const handleSaveInlinePrice = async (product: Product) => {
    const raw = priceDrafts[product.id] ?? String(product.prodcenad);
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) {
      flashProductToast('Внесете валидна цена (ненегативен број).');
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
      flashProductToast(
        err instanceof Error ? err.message : 'Грешка при зачувување на цената.'
      );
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
        `Артикл ${product.sifra} е ${nextAktiven === 1 ? 'активиран' : 'деактивиран'}.`
      );
    } catch (err) {
      flashProductToast(
        err instanceof Error ? err.message : 'Грешка при промена на статус.'
      );
    }
  };

  const handleUploadImage = async (product: Product, file: File | null) => {
    if (!file) return;
    setUploadingId(product.id);
    try {
      const webpBlob = await compressImageToWebp(file, 800, 0.82);
      await uploadAdminProductImage(token, product.slika_kod, webpBlob);
      setImageCacheBust((prev) => ({
        ...prev,
        [product.slika_kod]: Date.now(),
      }));
      flashProductToast(
        `Сликата за Шифра ${product.sifra} (${product.slika_kod}.webp) е прикачена!`
      );
    } catch (err) {
      flashProductToast(
        err instanceof Error ? err.message : 'Грешка при прикачување на сликата.'
      );
    } finally {
      setUploadingId(null);
    }
  };

  // --- Login Gate ---
  if (!token) {
    return (
      <div className="min-h-screen bg-[#0A0908] text-[#F5F3F0] flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-[#141210] border border-[#262320] p-7 sm:p-8 shadow-2xl">
          <div className="flex items-center gap-3 mb-6">
            <span className="w-10 h-10 rounded-lg bg-[#F26522] flex items-center justify-center shrink-0">
              <Hammer className="w-5 h-5 text-[#0A0908] stroke-[2.4]" aria-hidden="true" />
            </span>
            <div>
              <h1 className="font-display text-2xl font-bold uppercase tracking-wide text-white leading-none">
                ВИВА ПРОМ АДМИН
              </h1>
              <p className="text-xs text-[#9B958F] mt-1">
                Нарачки, артикли, цени и слики
              </p>
            </div>
          </div>

          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold uppercase tracking-wider text-[#9B958F] mb-1.5"
              >
                Администраторска лозинка
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 text-[#9B958F] absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="admin-password"
                  data-testid="admin-password-input"
                  type="password"
                  autoFocus
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Внесете лозинка..."
                  className="w-full pl-10 pr-4 py-3 rounded-md bg-[#0A0908] border border-[#262320] focus:border-[#F26522] text-sm text-white outline-none"
                />
              </div>
            </div>

            {loginError && (
              <div className="p-3 rounded-md bg-[#241614] border border-[#522D28] text-xs text-[#F59E8B]">
                {loginError}
              </div>
            )}

            <button
              type="submit"
              data-testid="admin-login-btn"
              disabled={loggingIn || !password}
              className="w-full py-3 rounded-md bg-[#F26522] hover:bg-[#FF7A38] disabled:opacity-50 text-[#0A0908] font-display text-base font-bold uppercase tracking-wider cursor-pointer transition-colors"
            >
              {loggingIn ? 'Најавување...' : 'Најави се'}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-[#262320] text-center">
            <button
              type="button"
              onClick={onNavigateStore}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9B958F] hover:text-[#F26522] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Назад кон продавницата</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0A0908] text-[#F5F3F0] flex flex-col">
      {/* Admin Topbar */}
      <header className="sticky top-0 z-30 bg-[#110F0D]/95 backdrop-blur-md border-b border-[#262320]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-lg bg-[#F26522] flex items-center justify-center shrink-0">
              <Hammer className="w-4 h-4 text-[#0A0908] stroke-[2.4]" aria-hidden="true" />
            </span>
            <div>
              <div className="font-display text-lg font-bold uppercase tracking-wide text-white leading-none">
                ВИВА ПРОМ · АДМИН
              </div>
              <div className="text-[11px] text-[#9B958F] mt-0.5">
                Управување со нарачки и каталог
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onNavigateStore}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#141210] border border-[#262320] hover:border-[#F26522] text-xs font-semibold text-[#D5CFC9] hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#F26522]" aria-hidden="true" />
              <span className="hidden sm:inline">Кон продавница</span>
            </button>

            <button
              type="button"
              data-testid="admin-logout-btn"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#1B1815] border border-[#2F2B27] hover:border-[#F59E8B] text-xs font-semibold text-[#F59E8B] cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Одјави се</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 border-t border-[#262320] flex items-center gap-2 py-2">
          <button
            type="button"
            data-testid="admin-tab-orders"
            onClick={() => setActiveTab('orders')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
              activeTab === 'orders'
                ? 'bg-[#F26522] text-[#0A0908]'
                : 'text-[#C8C2BC] hover:bg-[#1B1815] hover:text-white'
            }`}
          >
            <ShoppingBag className="w-4 h-4" aria-hidden="true" />
            <span>Нарачки</span>
          </button>

          <button
            type="button"
            data-testid="admin-tab-products"
            onClick={() => setActiveTab('products')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
              activeTab === 'products'
                ? 'bg-[#F26522] text-[#0A0908]'
                : 'text-[#C8C2BC] hover:bg-[#1B1815] hover:text-white'
            }`}
          >
            <Package className="w-4 h-4" aria-hidden="true" />
            <span>Артикли и Слики</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {activeTab === 'orders' ? (
          /* ================= ORDERS TAB ================= */
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {['', ...ORDER_STATUSES].map((st) => (
                  <button
                    key={st || 'all'}
                    type="button"
                    onClick={() => setOrderStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
                      orderStatusFilter === st
                        ? 'bg-[#F26522] border-[#F26522] text-[#0A0908]'
                        : 'bg-[#141210] border-[#262320] text-[#C8C2BC] hover:border-[#F26522]/60'
                    }`}
                  >
                    {st || 'Сите нарачки'}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={loadOrders}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#141210] border border-[#262320] hover:border-[#F26522] text-xs font-semibold text-white cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-[#F26522] ${ordersLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Освежи</span>
              </button>
            </div>

            {orderFeedback && (
              <div className="p-3 rounded-lg bg-[#162218] border border-[#2C5E36] text-xs font-medium text-[#A3D9AD]">
                {orderFeedback}
              </div>
            )}

            {ordersLoading ? (
              <div className="py-16 flex items-center justify-center text-[#9B958F]">
                <Loader2 className="w-5 h-5 animate-spin mr-2 text-[#F26522]" />
                <span>Се вчитуваат нарачките...</span>
              </div>
            ) : orders.length === 0 ? (
              <div className="rounded-xl bg-[#141210] border border-[#262320] p-12 text-center">
                <ShoppingBag className="w-8 h-8 text-[#6E6862] mx-auto mb-3" />
                <p className="font-display text-xl uppercase text-white">
                  Нема евидентирани нарачки
                </p>
                <p className="text-xs text-[#9B958F] mt-1">
                  Новите онлајн нарачки од продавницата ќе се појават овде автоматски.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {orders.map((order) => (
                  <div
                    key={order.id}
                    data-testid={`admin-order-${order.id}`}
                    className="rounded-xl bg-[#141210] border border-[#262320] p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-display text-xl font-bold text-[#F26522] tabular-nums">
                            Нарачка #{order.id}
                          </span>
                          <span className="text-xs text-[#9B958F] tabular-nums">
                            {order.created_at}
                          </span>
                        </div>
                        <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-1 text-xs">
                          <div>
                            <span className="text-[#9B958F]">Купувач: </span>
                            <span className="font-semibold text-white">
                              {order.customer_name}
                            </span>
                          </div>
                          <div>
                            <span className="text-[#9B958F]">Телефон: </span>
                            <a
                              href={`tel:${order.phone}`}
                              className="font-semibold text-[#F26522] hover:underline"
                            >
                              {order.phone}
                            </a>
                          </div>
                          <div>
                            <span className="text-[#9B958F]">Адреса: </span>
                            <span className="text-[#D5CFC9]">{order.address}</span>
                          </div>
                        </div>
                        {order.note && (
                          <div className="mt-1.5 text-xs text-[#C8C2BC]">
                            <span className="text-[#9B958F]">Забелешка: </span>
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
                          className="px-3 py-2 rounded-md bg-[#0A0908] border border-[#F26522]/60 text-xs font-bold text-white outline-none cursor-pointer"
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
                          className="p-2 rounded-md bg-[#1B1815] border border-[#262320] hover:border-[#F59E8B] text-[#9B958F] hover:text-[#F59E8B] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {/* Itemized Шифра breakdown */}
                    <div className="rounded-lg bg-[#0A0908] border border-[#262320] overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#262320] text-[#9B958F] uppercase text-[10.5px]">
                            <th className="py-2.5 px-3">Шифра</th>
                            <th className="py-2.5 px-3">Артикл</th>
                            <th className="py-2.5 px-3 text-right">Кол.</th>
                            <th className="py-2.5 px-3 text-right">Ед. цена</th>
                            <th className="py-2.5 px-3 text-right">Износ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1D1A17]">
                          {order.items.map((item, idx) => (
                            <tr key={`${item.sifra}-${idx}`}>
                              <td className="py-2 px-3 font-mono font-semibold text-[#F26522] whitespace-nowrap">
                                Шифра: {item.sifra}
                              </td>
                              <td className="py-2 px-3 text-white font-medium">
                                {item.naziv_mk}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums text-[#D5CFC9]">
                                {item.qty}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums text-[#9B958F]">
                                {formatMkdAmount(item.prodcenad)}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums font-semibold text-white">
                                {formatMkdAmount(item.qty * item.prodcenad)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="border-t border-[#262320] bg-[#141210]">
                            <td
                              colSpan={4}
                              className="py-2.5 px-3 text-right font-semibold uppercase text-[#9B958F]"
                            >
                              Вкупно за нарачка:
                            </td>
                            <td className="py-2.5 px-3 text-right font-display text-base font-bold text-[#F26522] tabular-nums">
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
        ) : (
          /* ================= PRODUCTS & IMAGES TAB ================= */
          <div className="space-y-5">
            {/* Toolbar */}
            <div className="rounded-xl bg-[#141210] border border-[#262320] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5 flex-1">
                <div className="relative flex-1 min-w-[220px]">
                  <Search
                    className="w-4 h-4 text-[#9B958F] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    data-testid="admin-product-search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Пребарај по шифра (пр. 4840) или назив..."
                    className="w-full pl-9 pr-8 py-2 rounded-md bg-[#0A0908] border border-[#262320] focus:border-[#F26522] text-sm text-white outline-none"
                  />
                  {searchInput && (
                    <button
                      type="button"
                      onClick={() => setSearchInput('')}
                      aria-label="Исчисти"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9B958F] hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <select
                  value={catFilter}
                  onChange={(e) => {
                    setCatFilter(e.target.value);
                    setProductsPage(1);
                  }}
                  aria-label="Филтер по категорија"
                  className="px-3 py-2 rounded-md bg-[#0A0908] border border-[#262320] text-xs text-white outline-none cursor-pointer"
                >
                  <option value="">Сите категории</option>
                  {categories.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name} ({formatCount(c.count)})
                    </option>
                  ))}
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as 'all' | 'active' | 'inactive');
                    setProductsPage(1);
                  }}
                  aria-label="Филтер по активност"
                  className="px-3 py-2 rounded-md bg-[#0A0908] border border-[#262320] text-xs text-white outline-none cursor-pointer"
                >
                  <option value="all">Сите статуси</option>
                  <option value="active">Само активни</option>
                  <option value="inactive">Само неактивни</option>
                </select>

                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-md bg-[#0A0908] border border-[#262320] text-xs text-[#D5CFC9] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={flaggedOnly}
                    onChange={(e) => {
                      setFlaggedOnly(e.target.checked);
                      setProductsPage(1);
                    }}
                    className="accent-[#F26522]"
                  />
                  <span>Само означени (data_flag)</span>
                </label>
              </div>

              <button
                type="button"
                data-testid="admin-new-product-btn"
                onClick={() => setNewModalOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] font-display text-sm font-bold uppercase tracking-wider cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                <span>+ Нов артикл</span>
              </button>
            </div>

            {productToast && (
              <div
                data-testid="admin-product-toast"
                className="p-3 rounded-lg bg-[#162218] border border-[#2C5E36] text-xs font-medium text-[#A3D9AD]"
              >
                {productToast}
              </div>
            )}

            <div className="text-xs text-[#9B958F] tabular-nums">
              Пронајдени <span className="text-white font-semibold">{formatCount(productsTotal)}</span> артикли · Страница {productsPage} од {productsTotalPages}
            </div>

            {/* Products Table */}
            <div className="rounded-xl bg-[#141210] border border-[#262320] overflow-x-auto">
              {productsLoading ? (
                <div className="py-16 flex items-center justify-center text-[#9B958F]">
                  <Loader2 className="w-5 h-5 animate-spin mr-2 text-[#F26522]" />
                  <span>Се пребарува каталогот...</span>
                </div>
              ) : products.length === 0 ? (
                <div className="py-14 text-center text-sm text-[#9B958F]">
                  Нема пронајдени артикли за зададените филтри.
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#262320] bg-[#100E0C] text-[#9B958F] uppercase text-[10.5px]">
                      <th className="py-3 px-3">Слика</th>
                      <th className="py-3 px-3">Шифра / Артикл</th>
                      <th className="py-3 px-3">Категорија</th>
                      <th className="py-3 px-3">Цена (МКД)</th>
                      <th className="py-3 px-3">Статус</th>
                      <th className="py-3 px-3 text-right">Акции</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#201D1A]">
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
                          className="hover:bg-[#181512]/70"
                        >
                          {/* Image + WebP Uploader */}
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2.5">
                              <div className="w-12 h-12 rounded-md overflow-hidden border border-[#262320] shrink-0">
                                <ProductImage
                                  slikaKod={product.slika_kod}
                                  sifra={product.sifra}
                                  alt={product.naziv_mk}
                                  kategorija={product.kategorija}
                                  cacheBust={imageCacheBust[product.slika_kod]}
                                  compact
                                  className="w-full h-full"
                                />
                              </div>

                              <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#1B1815] border border-[#2F2B27] hover:border-[#F26522] text-[11px] font-semibold text-[#D5CFC9] hover:text-white cursor-pointer whitespace-nowrap">
                                {isUploading ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F26522]" />
                                ) : (
                                  <ImagePlus className="w-3.5 h-3.5 text-[#F26522]" />
                                )}
                                <span>{isUploading ? '...' : 'Слика'}</span>
                                <input
                                  type="file"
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

                          {/* Шифра + Name */}
                          <td className="py-3 px-3 max-w-xs">
                            <div className="font-mono font-bold text-[#F26522] tabular-nums">
                              Шифра: {product.sifra}
                            </div>
                            <div className="font-semibold text-white text-sm leading-snug mt-0.5">
                              {product.naziv_mk}
                            </div>
                            {product.data_flag && (
                              <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#2B1F11] border border-[#6E491D] text-[10px] text-[#F5B971]">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                <span>{product.data_flag}</span>
                              </div>
                            )}
                          </td>

                          {/* Category path */}
                          <td className="py-3 px-3 max-w-[240px]">
                            <div className="font-semibold text-[#D5CFC9]">
                              {product.kategorija}
                            </div>
                            <div className="text-[11px] text-[#9B958F]">
                              {product.podkategorija}
                            </div>
                            <div className="text-[11px] text-[#7A746E]">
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
                                className="w-24 px-2.5 py-1.5 rounded bg-[#0A0908] border border-[#262320] focus:border-[#F26522] text-sm font-bold text-white tabular-nums outline-none"
                              />
                              <button
                                type="button"
                                data-testid={`save-price-${product.sifra}`}
                                onClick={() => handleSaveInlinePrice(product)}
                                disabled={isSaving}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-bold transition-colors cursor-pointer ${
                                  isSaved
                                    ? 'bg-[#2C5E36] text-[#A3D9AD]'
                                    : isDirty
                                      ? 'bg-[#F26522] text-[#0A0908]'
                                      : 'bg-[#1B1815] border border-[#2F2B27] text-[#C8C2BC] hover:border-[#F26522]'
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
                              onClick={() => handleToggleActive(product)}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer ${
                                product.aktiven === 1
                                  ? 'bg-[#162619] border-[#2C5E36] text-[#6EE787]'
                                  : 'bg-[#241614] border-[#522D28] text-[#F59E8B]'
                              }`}
                            >
                              {product.aktiven === 1 ? 'Активен' : 'Неактивен'}
                            </button>
                          </td>

                          {/* Full Edit Button */}
                          <td className="py-3 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => setEditingProduct(product)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#1B1815] border border-[#262320] hover:border-[#F26522] text-xs text-[#D5CFC9] hover:text-white cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5 text-[#F26522]" />
                              <span>Уреди</span>
                            </button>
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
                <span className="text-xs text-[#9B958F] tabular-nums">
                  Страница {productsPage} од {productsTotalPages}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={productsPage <= 1}
                    onClick={() => setProductsPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#141210] border border-[#262320] disabled:opacity-40 text-xs font-semibold text-white cursor-pointer"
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
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#141210] border border-[#262320] disabled:opacity-40 text-xs font-semibold text-white cursor-pointer"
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

      {/* New Product Modal */}
      {newModalOpen && (
        <ProductFormModal
          title="Додај нов артикл"
          categories={categories}
          onClose={() => setNewModalOpen(false)}
          onSubmit={async (values) => {
            await createAdminProduct(token, values);
            setNewModalOpen(false);
            flashProductToast(`Додаден нов артикл (Шифра: ${values.sifra}).`);
            loadProducts();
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
          onSubmit={async (values) => {
            const res = await updateAdminProduct(token, editingProduct.id, values);
            setProducts((prev) =>
              prev.map((p) => (p.id === editingProduct.id ? res.product : p))
            );
            setPriceDrafts((prev) => ({
              ...prev,
              [editingProduct.id]: String(res.product.prodcenad),
            }));
            setEditingProduct(null);
            flashProductToast(`Артиклот ${res.product.sifra} е ажуриран.`);
          }}
        />
      )}
    </div>
  );
}

interface ProductFormModalProps {
  title: string;
  categories: MainCategoryNode[];
  initial?: Product;
  onClose: () => void;
  onSubmit: (values: {
    sifra: string;
    naziv_mk: string;
    prodcenad: number;
    kategorija: string;
    podkategorija: string;
    pod_podkategorija: string;
    aktiven: number;
  }) => Promise<void>;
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
    () => mainObj?.children.find((s) => s.name === podkategorija) ?? mainObj?.children[0],
    [mainObj, podkategorija]
  );

  const [podPodkategorija, setPodPodkategorija] = useState(
    initial?.pod_podkategorija || subObj?.children[0]?.name || ''
  );
  const [aktiven, setAktiven] = useState<number>(initial?.aktiven ?? 1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      await onSubmit({
        sifra: sifra.trim(),
        naziv_mk: nazivMk.trim(),
        prodcenad: Number(prodcenad) || 0,
        kategorija,
        podkategorija,
        pod_podkategorija: podPodkategorija,
        aktiven,
      });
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-xl bg-[#141210] border border-[#262320] shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#262320] flex items-center justify-between">
          <h2 className="font-display text-xl font-bold uppercase text-white">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-md bg-[#1B1815] border border-[#262320] flex items-center justify-center text-[#C8C2BC] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#9B958F] mb-1">
                Шифра *
              </label>
              <input
                type="text"
                required
                value={sifra}
                onChange={(e) => setSifra(e.target.value)}
                placeholder="пр. 4840"
                className="w-full px-3 py-2 rounded-md bg-[#0A0908] border border-[#262320] focus:border-[#F26522] text-sm text-white outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#9B958F] mb-1">
                Цена (МКД) *
              </label>
              <input
                type="number"
                min={0}
                step="any"
                required
                value={prodcenad}
                onChange={(e) => setProdcenad(e.target.value)}
                className="w-full px-3 py-2 rounded-md bg-[#0A0908] border border-[#262320] focus:border-[#F26522] text-sm text-white outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#9B958F] mb-1">
              Назив (Македонски) *
            </label>
            <input
              type="text"
              required
              value={nazivMk}
              onChange={(e) => setNazivMk(e.target.value)}
              placeholder="пр. БЕТОНСКА ЧЕШМА (СИВА)"
              className="w-full px-3 py-2 rounded-md bg-[#0A0908] border border-[#262320] focus:border-[#F26522] text-sm text-white outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#9B958F] mb-1">
              Главна категорија *
            </label>
            <select
              value={kategorija}
              onChange={(e) => handleMainChange(e.target.value)}
              className="w-full px-3 py-2 rounded-md bg-[#0A0908] border border-[#262320] text-sm text-white outline-none"
            >
              {categories.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#9B958F] mb-1">
              Поткатегорија *
            </label>
            <select
              value={podkategorija}
              onChange={(e) => handleSubChange(e.target.value)}
              className="w-full px-3 py-2 rounded-md bg-[#0A0908] border border-[#262320] text-sm text-white outline-none"
            >
              {(mainObj?.children ?? []).map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#9B958F] mb-1">
              Под-поткатегорија *
            </label>
            <select
              value={podPodkategorija}
              onChange={(e) => setPodPodkategorija(e.target.value)}
              className="w-full px-3 py-2 rounded-md bg-[#0A0908] border border-[#262320] text-sm text-white outline-none"
            >
              {(subObj?.children ?? []).map((ss) => (
                <option key={ss.name} value={ss.name}>
                  {ss.name}
                </option>
              ))}
            </select>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[#D5CFC9] cursor-pointer">
            <input
              type="checkbox"
              checked={aktiven === 1}
              onChange={(e) => setAktiven(e.target.checked ? 1 : 0)}
              className="accent-[#F26522]"
            />
            <span>Активен артикл (видлив во продавницата)</span>
          </label>

          {error && (
            <div className="p-3 rounded bg-[#241614] border border-[#522D28] text-xs text-[#F59E8B]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md bg-[#1B1815] border border-[#262320] text-xs font-semibold text-[#C8C2BC] cursor-pointer"
            >
              Откажи
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-md bg-[#F26522] hover:bg-[#FF7A38] disabled:opacity-50 text-[#0A0908] font-display text-sm font-bold uppercase tracking-wider cursor-pointer"
            >
              {saving ? 'Зачувување...' : 'Зачувај'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
