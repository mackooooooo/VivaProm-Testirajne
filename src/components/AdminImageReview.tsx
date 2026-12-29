import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ImageOff,
  ImagePlus,
  Layers,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  AdminAuthError,
  fetchAdminImageReview,
  updateAdminImageStatus,
  uploadAdminProductImage,
} from '../services/api';
import type {
  ImageReviewCounts,
  ImageReviewFilter,
  ImageReviewItem,
  ImageReviewStatus,
  MainCategoryNode,
} from '../types/store';
import {
  compressImageToWebp,
  formatCount,
  formatMkdAmount,
} from '../utils/storeLogic';
import { ProductImage } from './ProductImage';

interface AdminImageReviewProps {
  token: string;
  categories: MainCategoryNode[];
  onAuthError: (reason: string) => void;
  onStatsChanged: () => void;
}

const FILTER_OPTIONS: {
  id: ImageReviewFilter;
  label: string;
  activeClass: string;
  badgeClass: string;
}[] = [
  {
    id: 'all_unverified',
    label: 'Сите несигурни',
    activeClass: 'bg-[#1B365D] border-[#1B365D] text-white',
    badgeClass: 'bg-amber-400 text-[#1B365D]',
  },
  {
    id: 'missing',
    label: 'Нема слика',
    activeClass: 'bg-red-600 border-red-600 text-white',
    badgeClass: 'bg-red-100 text-red-700',
  },
  {
    id: 'uncertain',
    label: 'Несигурна слика',
    activeClass: 'bg-orange-600 border-orange-600 text-white',
    badgeClass: 'bg-orange-100 text-orange-800',
  },
  {
    id: 'universal',
    label: 'Универзална слика',
    activeClass: 'bg-amber-600 border-amber-600 text-white',
    badgeClass: 'bg-amber-100 text-amber-800',
  },
  {
    id: 'verified',
    label: 'Потврдени ✓',
    activeClass: 'bg-emerald-600 border-emerald-600 text-white',
    badgeClass: 'bg-emerald-100 text-emerald-800',
  },
];

function getStatusBadgeMeta(status: string): {
  label: string;
  className: string;
} {
  if (status === 'missing') {
    return {
      label: 'Нема слика',
      className: 'bg-red-600 text-white border-red-700',
    };
  }
  if (status === 'uncertain') {
    return {
      label: 'Несигурна слика',
      className: 'bg-orange-500 text-white border-orange-600',
    };
  }
  if (status === 'universal') {
    return {
      label: 'Универзална слика',
      className: 'bg-amber-500 text-slate-950 border-amber-600',
    };
  }
  return {
    label: 'Потврдена ✓',
    className: 'bg-emerald-600 text-white border-emerald-700',
  };
}

function adjustCounts(
  prev: ImageReviewCounts | null,
  fromStatus: string,
  toStatus: ImageReviewStatus
): ImageReviewCounts | null {
  if (!prev || fromStatus === toStatus) return prev;
  const next = { ...prev };
  const dec = (st: string) => {
    if (st === 'missing') next.missing = Math.max(0, next.missing - 1);
    else if (st === 'uncertain') next.uncertain = Math.max(0, next.uncertain - 1);
    else if (st === 'universal') next.universal = Math.max(0, next.universal - 1);
    else if (st === 'verified') next.verified = Math.max(0, next.verified - 1);
  };
  const inc = (st: ImageReviewStatus) => {
    if (st === 'missing') next.missing += 1;
    else if (st === 'uncertain') next.uncertain += 1;
    else if (st === 'universal') next.universal += 1;
    else if (st === 'verified') next.verified += 1;
  };
  dec(fromStatus);
  inc(toStatus);
  next.totalUnverified = next.missing + next.uncertain + next.universal;
  return next;
}

export function AdminImageReview({
  token,
  categories,
  onAuthError,
  onStatsChanged,
}: AdminImageReviewProps) {
  const [filter, setFilter] = useState<ImageReviewFilter>('all_unverified');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [podFilter, setPodFilter] = useState('');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<ImageReviewItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [counts, setCounts] = useState<ImageReviewCounts | null>(null);
  const [loading, setLoading] = useState(false);

  const [uploadingSku, setUploadingSku] = useState<string | null>(null);
  const [updatingStatusSku, setUpdatingStatusSku] = useState<string | null>(null);
  const [cacheBustByKod, setCacheBustByKod] = useState<Record<string, number>>({});
  const [previousStatusMap, setPreviousStatusMap] = useState<
    Record<string, ImageReviewStatus>
  >({});
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(
    null
  );
  const [zoomedItem, setZoomedItem] = useState<ImageReviewItem | null>(null);

  useEffect(() => {
    if (!zoomedItem) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomedItem(null);
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [zoomedItem]);

  const flashToast = useCallback((msg: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ type, msg });
    window.setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 4500);
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 220);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const selectedMainCatNode = useMemo(
    () => categories.find((c) => c.name === catFilter) ?? null,
    [categories, catFilter]
  );

  const loadItems = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const data = await fetchAdminImageReview(token, {
        filter,
        q: debouncedSearch,
        kategorija: catFilter,
        podkategorija: podFilter,
        page,
        limit: 24,
      });
      setItems(data.items);
      setTotal(data.total);
      setTotalPages(data.totalPages);
      setCounts(data.counts);
    } catch (err) {
      if (err instanceof AdminAuthError) {
        onAuthError('Вашата сесија истече. Најавете се повторно.');
        return;
      }
      flashToast(
        err instanceof Error
          ? err.message
          : 'Грешка при вчитување на сликите за проверка.',
        'err'
      );
    } finally {
      setLoading(false);
    }
  }, [
    token,
    filter,
    debouncedSearch,
    catFilter,
    podFilter,
    page,
    onAuthError,
    flashToast,
  ]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const handleUploadReplacement = async (
    item: ImageReviewItem,
    file: File | null
  ) => {
    if (!file) return;
    setUploadingSku(item.parent_sku);
    try {
      const webpBlob = await compressImageToWebp(file, 800, 0.82);
      const uploaded = await uploadAdminProductImage(
        token,
        item.slika_kod,
        webpBlob
      );
      const nowTs = Date.now();
      const versionTs = uploaded.updatedAt || String(nowTs);
      const oldStatus = item.image_status;

      setCacheBustByKod((prev) => ({
        ...prev,
        [item.slika_kod]: nowTs,
      }));
      if (oldStatus !== 'verified') {
        setPreviousStatusMap((prev) => ({
          ...prev,
          [item.parent_sku]: oldStatus as ImageReviewStatus,
        }));
      }
      setItems((prev) =>
        prev.map((row) =>
          row.parent_sku === item.parent_sku
            ? {
                ...row,
                custom_image_at: versionTs,
                image_status: 'verified',
              }
            : row
        )
      );
      setZoomedItem((prev) =>
        prev && prev.parent_sku === item.parent_sku
          ? {
              ...prev,
              custom_image_at: versionTs,
              image_status: 'verified',
            }
          : prev
      );
      setCounts((prev) => adjustCounts(prev, oldStatus, 'verified'));
      onStatsChanged();
      flashToast(
        `Сликата за Шифра ${item.sifra} е успешно заменета и потврдена!`
      );
    } catch (err) {
      if (err instanceof AdminAuthError) {
        onAuthError('Вашата сесија истече. Најавете се повторно.');
        return;
      }
      flashToast(
        err instanceof Error
          ? err.message
          : 'Грешка при прикачување на новата слика.',
        'err'
      );
    } finally {
      setUploadingSku(null);
    }
  };

  const handleStatusChange = async (
    item: ImageReviewItem,
    nextStatus: ImageReviewStatus
  ) => {
    setUpdatingStatusSku(item.parent_sku);
    try {
      await updateAdminImageStatus(token, item.parent_sku, nextStatus);
      const oldStatus = item.image_status;
      if (nextStatus === 'verified' && oldStatus !== 'verified') {
        setPreviousStatusMap((prev) => ({
          ...prev,
          [item.parent_sku]: oldStatus as ImageReviewStatus,
        }));
      }
      setItems((prev) =>
        prev.map((row) =>
          row.parent_sku === item.parent_sku
            ? { ...row, image_status: nextStatus }
            : row
        )
      );
      setZoomedItem((prev) =>
        prev && prev.parent_sku === item.parent_sku
          ? { ...prev, image_status: nextStatus }
          : prev
      );
      setCounts((prev) => adjustCounts(prev, oldStatus, nextStatus));
      onStatsChanged();
      flashToast(
        nextStatus === 'verified'
          ? `Сликата за Шифра ${item.sifra} е потврдена како точна.`
          : `Артиклот ${item.sifra} е вратен за проверка на слика.`
      );
    } catch (err) {
      if (err instanceof AdminAuthError) {
        onAuthError('Вашата сесија истече. Најавете се повторно.');
        return;
      }
      flashToast(
        err instanceof Error
          ? err.message
          : 'Грешка при промена на статусот на сликата.',
        'err'
      );
    } finally {
      setUpdatingStatusSku(null);
    }
  };

  const getCountForFilter = (id: ImageReviewFilter): number => {
    if (!counts) return 0;
    if (id === 'all_unverified') return counts.totalUnverified;
    if (id === 'missing') return counts.missing;
    if (id === 'uncertain') return counts.uncertain;
    if (id === 'universal') return counts.universal;
    return counts.verified;
  };

  return (
    <div data-testid="admin-image-review-page" className="space-y-4">
      {/* Header & Explanation Banner */}
      <div className="rounded-xl bg-white border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" />
              <h2 className="font-display text-xl font-bold text-[#1B365D] uppercase tracking-wide">
                Проверка на несигурни слики
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 max-w-3xl">
              Тука се групирани сите производи за кои не сме 100% сигурни дека
              сликата одговара на точниот артикл (нема слика, несигурна слика од
              интернет или универзална слика за категорија). Кликнете{' '}
              <strong className="text-[#1B365D]">„Смени слика“</strong> за да
              прикачите точна фотографија или{' '}
              <strong className="text-emerald-700">„Точна е ✓“</strong> ако
              постоечката слика е исправна.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              loadItems();
              onStatsChanged();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 cursor-pointer shrink-0"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#2563EB] ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Освежи</span>
          </button>
        </div>

        {/* Status Sub-Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {FILTER_OPTIONS.map((opt) => {
            const isActive = filter === opt.id;
            const cnt = getCountForFilter(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`image-review-filter-${opt.id}`}
                onClick={() => {
                  setFilter(opt.id);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  isActive
                    ? opt.activeClass
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-[#2563EB]'
                }`}
              >
                <span>{opt.label}</span>
                <span
                  data-testid={`image-review-count-${opt.id}`}
                  className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                    isActive ? 'bg-white/20 text-white' : opt.badgeClass
                  }`}
                >
                  {counts ? formatCount(cnt) : '…'}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search + Category / Subcategory Filters */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-1">
          <div className="relative md:col-span-5">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              data-testid="image-review-search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Пребарај по шифра, назив или parent_sku..."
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

          <div className="md:col-span-4">
            <select
              data-testid="image-review-cat-filter"
              value={catFilter}
              onChange={(e) => {
                setCatFilter(e.target.value);
                setPodFilter('');
                setPage(1);
              }}
              aria-label="Главна категорија"
              className="w-full px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-300 text-xs font-medium text-slate-800 outline-none cursor-pointer"
            >
              <option value="">Сите главни категории</option>
              {categories.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({formatCount(c.article_count)})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              data-testid="image-review-pod-filter"
              value={podFilter}
              disabled={!selectedMainCatNode}
              onChange={(e) => {
                setPodFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Поткатегорија"
              className="w-full px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-300 disabled:opacity-50 text-xs font-medium text-slate-800 outline-none cursor-pointer"
            >
              <option value="">Сите поткатегории</option>
              {(selectedMainCatNode?.children ?? []).map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name} ({formatCount(s.article_count)})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Feedback Toast */}
      {toast && (
        <div
          data-testid="image-review-toast"
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            toast.type === 'err'
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {toast.type === 'err' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Results Info Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
        <span>
          Прикажани{' '}
          <strong className="text-[#1B365D]">{formatCount(total)}</strong>{' '}
          производи · Страница {page} од {totalPages}
        </span>

        {(searchInput || catFilter || podFilter) && (
          <button
            type="button"
            onClick={() => {
              setSearchInput('');
              setDebouncedSearch('');
              setCatFilter('');
              setPodFilter('');
              setPage(1);
            }}
            className="text-[#2563EB] hover:underline font-semibold cursor-pointer"
          >
            Исчисти филтри
          </button>
        )}
      </div>

      {/* Visual Card Grid */}
      {loading ? (
        <div className="rounded-xl bg-white border border-slate-200 py-20 flex items-center justify-center text-slate-500 shadow-xs">
          <Loader2 className="w-5 h-5 animate-spin mr-2 text-[#2563EB]" />
          <span>Се вчитуваат производите за проверка...</span>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl bg-white border border-slate-200 p-14 text-center shadow-xs">
          <ImageOff className="w-9 h-9 text-slate-400 mx-auto mb-3" />
          <p className="font-display text-xl uppercase text-[#1B365D]">
            Нема производи за зададениот филтер
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Обидете се со друг статус, категорија или пребарување.
          </p>
        </div>
      ) : (
        <div
          data-testid="image-review-grid"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4"
        >
          {items.map((item) => {
            const badge = getStatusBadgeMeta(item.image_status);
            const isUploading = uploadingSku === item.parent_sku;
            const isUpdatingStatus = updatingStatusSku === item.parent_sku;
            const isVerified = item.image_status === 'verified';
            const isMissing = item.image_status === 'missing';
            const priceLabel =
              item.max_price > 0
                ? item.min_price !== item.max_price
                  ? `${formatMkdAmount(item.min_price)} – ${formatMkdAmount(item.max_price)}`
                  : formatMkdAmount(item.min_price)
                : 'По договор';

            return (
              <article
                key={item.parent_sku}
                data-testid={`image-review-card-${item.sifra}`}
                className={`rounded-xl bg-white border overflow-hidden shadow-xs flex flex-col transition-all ${
                  isVerified
                    ? 'border-emerald-300 ring-1 ring-emerald-200'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                {/* Large Image Preview */}
                <div className="relative h-52 bg-slate-100 border-b border-slate-200 overflow-hidden group">
                  <ProductImage
                    slikaKod={item.slika_kod}
                    customImageAt={item.custom_image_at}
                    imageStatus={item.image_status}
                    sifra={item.sifra}
                    alt={item.parent_naziv || item.naziv_mk}
                    kategorija={item.kategorija}
                    cacheBust={cacheBustByKod[item.slika_kod]}
                    className="w-full h-full"
                  />

                  {/* Status Badge */}
                  <span
                    data-testid={`image-review-badge-${item.sifra}`}
                    className={`absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full text-[11px] font-bold border shadow-xs ${badge.className}`}
                  >
                    {badge.label}
                  </span>

                  {/* Zoom Button */}
                  <button
                    type="button"
                    onClick={() => setZoomedItem(item)}
                    title="Зголеми слика"
                    aria-label={`Зголеми слика за ${item.parent_naziv || item.naziv_mk}`}
                    className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-[#1B365D]/85 hover:bg-[#1B365D] text-white shadow-sm cursor-pointer transition-colors"
                  >
                    <ZoomIn className="w-4 h-4" aria-hidden="true" />
                  </button>

                  {item.broj_varijanti > 1 && (
                    <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#1B365D]/90 text-white text-[10.5px] font-semibold">
                      <Layers className="w-3 h-3" aria-hidden="true" />
                      <span>{item.broj_varijanti} димензии</span>
                    </span>
                  )}
                </div>

                {/* Product Metadata */}
                <div className="p-3.5 flex-1 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono font-bold text-[#2563EB] truncate">
                      Шифра: {item.sifra}
                    </span>
                    <a
                      href={`/produkt/${encodeURIComponent(item.parent_sku)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Отвори во продавница"
                      className="inline-flex items-center gap-0.5 text-slate-400 hover:text-[#2563EB] shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  </div>

                  <h3
                    title={item.parent_naziv || item.naziv_mk}
                    className="font-semibold text-sm text-slate-900 leading-snug line-clamp-2 min-h-[2.5rem]"
                  >
                    {item.parent_naziv || item.naziv_mk}
                  </h3>

                  <div className="text-[11px] text-slate-500 leading-tight truncate">
                    {item.kategorija} › {item.podkategorija}
                  </div>

                  <div className="text-xs font-bold text-[#1B365D] tabular-nums">
                    {priceLabel}
                  </div>

                  {/* Card Actions */}
                  <div className="mt-auto pt-2.5 border-t border-slate-100 flex items-center gap-2">
                    <label
                      data-testid={`review-upload-label-${item.sifra}`}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        isUploading
                          ? 'bg-blue-400 text-white cursor-wait'
                          : 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-xs'
                      }`}
                    >
                      {isUploading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ImagePlus className="w-3.5 h-3.5" />
                      )}
                      <span>{isUploading ? 'Се прикачува...' : 'Смени слика'}</span>
                      <input
                        type="file"
                        data-testid={`review-upload-input-${item.sifra}`}
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        disabled={isUploading}
                        onChange={(e) => {
                          const f = e.target.files?.[0] ?? null;
                          handleUploadReplacement(item, f);
                          e.target.value = '';
                        }}
                      />
                    </label>

                    {!isVerified && !isMissing && (
                      <button
                        type="button"
                        data-testid={`review-confirm-btn-${item.sifra}`}
                        disabled={isUpdatingStatus || isUploading}
                        onClick={() => handleStatusChange(item, 'verified')}
                        title="Потврди дека постоечката слика е точна"
                        className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg bg-emerald-50 border border-emerald-300 hover:bg-emerald-600 hover:text-white text-emerald-800 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        {isUpdatingStatus ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        )}
                        <span>Точна е</span>
                      </button>
                    )}

                    {isVerified && (
                      <button
                        type="button"
                        data-testid={`review-unverify-btn-${item.sifra}`}
                        disabled={isUpdatingStatus || isUploading}
                        onClick={() =>
                          handleStatusChange(
                            item,
                            previousStatusMap[item.parent_sku] || 'uncertain'
                          )
                        }
                        title="Врати го артиклот во листата за проверка"
                        className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg bg-slate-100 border border-slate-200 hover:bg-amber-50 hover:border-amber-300 hover:text-amber-800 text-slate-600 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {isUpdatingStatus ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="w-3.5 h-3.5" />
                        )}
                        <span>Врати</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between rounded-xl bg-white border border-slate-200 px-4 py-3 shadow-xs text-xs">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:border-[#2563EB] disabled:opacity-40 font-semibold text-slate-800 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Претходна</span>
          </button>

          <span className="font-semibold text-[#1B365D] tabular-nums">
            Страница {page} од {totalPages}
          </span>

          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:border-[#2563EB] disabled:opacity-40 font-semibold text-slate-800 cursor-pointer"
          >
            <span>Следна</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Zoom / Quick-Replace Lightbox Modal */}
      {zoomedItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Зголемена слика за ${zoomedItem.parent_naziv || zoomedItem.naziv_mk}`}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setZoomedItem(null)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#1B365D] px-5 py-3.5 text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-mono text-xs text-blue-200">
                  Шифра: {zoomedItem.sifra} · slika_kod: {zoomedItem.slika_kod}
                </div>
                <div className="font-semibold text-sm truncate">
                  {zoomedItem.parent_naziv || zoomedItem.naziv_mk}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setZoomedItem(null)}
                aria-label="Затвори"
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="relative h-80 sm:h-96 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden">
                <ProductImage
                  slikaKod={zoomedItem.slika_kod}
                  customImageAt={zoomedItem.custom_image_at}
                  imageStatus={zoomedItem.image_status}
                  sifra={zoomedItem.sifra}
                  alt={zoomedItem.parent_naziv || zoomedItem.naziv_mk}
                  kategorija={zoomedItem.kategorija}
                  cacheBust={cacheBustByKod[zoomedItem.slika_kod]}
                  className="w-full h-full"
                />
                <span
                  className={`absolute top-3 left-3 px-2.5 py-1 rounded-full text-xs font-bold border ${
                    getStatusBadgeMeta(zoomedItem.image_status).className
                  }`}
                >
                  {getStatusBadgeMeta(zoomedItem.image_status).label}
                </span>
              </div>

              <div className="text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
                <span>
                  {zoomedItem.kategorija} › {zoomedItem.podkategorija} ›{' '}
                  {zoomedItem.pod_podkategorija}
                </span>
                {zoomedItem.broj_varijanti > 1 && (
                  <span className="font-semibold text-[#1B365D]">
                    Оваа слика важи за сите {zoomedItem.broj_varijanti} димензии
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <label className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold shadow-xs cursor-pointer">
                  {uploadingSku === zoomedItem.parent_sku ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ImagePlus className="w-4 h-4" />
                  )}
                  <span>
                    {uploadingSku === zoomedItem.parent_sku
                      ? 'Се прикачува...'
                      : 'Прикачи нова слика'}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    disabled={uploadingSku === zoomedItem.parent_sku}
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      handleUploadReplacement(zoomedItem, f);
                      e.target.value = '';
                    }}
                  />
                </label>

                {zoomedItem.image_status !== 'verified' &&
                  zoomedItem.image_status !== 'missing' && (
                    <button
                      type="button"
                      disabled={updatingStatusSku === zoomedItem.parent_sku}
                      onClick={() => handleStatusChange(zoomedItem, 'verified')}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-4 h-4 stroke-[2.5]" />
                      <span>Сликата е точна ✓</span>
                    </button>
                  )}

                <button
                  type="button"
                  onClick={() => setZoomedItem(null)}
                  className="px-4 py-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Затвори
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
