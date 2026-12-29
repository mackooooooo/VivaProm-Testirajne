import { useEffect, useState } from 'react';
import {
  Check,
  FileText,
  Loader2,
  Minus,
  Plus,
  ShoppingCart,
  Star,
  Truck,
  X,
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { fetchProductByParentSku } from '../services/api';
import {
  variantToProduct,
  type GroupedProduct,
  type Product,
} from '../types/store';
import { formatMkdAmount, formatProductPrice } from '../utils/storeLogic';
import { ProductImage } from './ProductImage';

interface ProductDetailModalProps {
  group: GroupedProduct | null;
  initialSifra?: string;
  onClose: () => void;
  onQuickOrder: (product: Product, quantity: number) => void;
  onRequestProductQuote?: (product: Product, quantity: number) => void;
}

const DEFAULT_DOC_TITLE =
  'ВИВА ПРОМ — Градежни материјали, Бетонски блокови & Алати | Јосифово, Валандово';
const DEFAULT_META_DESCRIPTION =
  'ВИВА ПРОМ ДООЕЛ Јосифово, Валандово — сопствено производство на бетонски блокови, бекатон и градежни елементи, цемент, арматура, моторни машини, алати и железарија.';
const DEFAULT_OG_TITLE =
  'ВИВА ПРОМ — Градежништво & Дом | Јосифово, Валандово';
const DEFAULT_OG_DESCRIPTION =
  'Производител на бетонски блокови и елементи и снабдувач со градежни материјали, моторни машини, алати и железарија од 2008.';

function setMetaContent(selector: string, content: string) {
  if (typeof document === 'undefined') return;
  const el = document.querySelector<HTMLMetaElement>(selector);
  if (el) {
    el.setAttribute('content', content);
  }
}

export function ProductDetailModal({
  group,
  initialSifra,
  onClose,
  onQuickOrder,
  onRequestProductQuote,
}: ProductDetailModalProps) {
  const { addItem } = useCart();
  const [hydratedGroup, setHydratedGroup] = useState<GroupedProduct | null>(null);
  const [loadingDescription, setLoadingDescription] = useState<boolean>(false);
  const [selectedSifra, setSelectedSifra] = useState<string>('');
  const [quantity, setQuantity] = useState<number>(1);

  // Sync initial selection when opening a product
  useEffect(() => {
    if (!group) {
      setHydratedGroup(null);
      setLoadingDescription(false);
      return;
    }

    setSelectedSifra(
      initialSifra || group.default_sifra || group.variants[0]?.sifra || ''
    );
    setQuantity(1);

    // If the passed group already has `opis_mk` hydrated (e.g. direct /produkt/:parent_sku load), use it directly.
    const alreadyHydrated = group.variants.some(
      (v) => typeof v.opis_mk === 'string' && v.opis_mk.trim().length > 0
    );
    if (alreadyHydrated) {
      setHydratedGroup(group);
      setLoadingDescription(false);
      return;
    }

    setHydratedGroup(group);
    setLoadingDescription(true);

    const controller = new AbortController();
    fetchProductByParentSku(group.parent_sku, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted && res.product) {
          setHydratedGroup(res.product);
        }
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          console.error('Failed to fetch full product details:', err);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingDescription(false);
        }
      });

    return () => controller.abort();
  }, [group, initialSifra]);

  // Close on Escape
  useEffect(() => {
    if (!group) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [group, onClose]);

  const effectiveGroup = hydratedGroup ?? group;
  const activeVariant = effectiveGroup
    ? effectiveGroup.variants.find((v) => v.sifra === selectedSifra) ??
      effectiveGroup.variants[0]
    : undefined;
  const activeDescription = (
    activeVariant?.opis_mk ||
    effectiveGroup?.opis_mk ||
    ''
  ).trim();

  // Dynamic SEO meta tags for the opened product / `/produkt/:parent_sku`
  useEffect(() => {
    if (!effectiveGroup || !activeVariant) return;

    const productTitle = `${activeVariant.naziv_mk} (Шифра: ${activeVariant.sifra}) — ВИВА ПРОМ`;
    document.title = productTitle;
    setMetaContent('meta[property="og:title"]', productTitle);

    if (activeDescription) {
      setMetaContent('meta[name="description"]', activeDescription);
      setMetaContent('meta[property="og:description"]', activeDescription);
    }

    return () => {
      document.title = DEFAULT_DOC_TITLE;
      setMetaContent('meta[name="description"]', DEFAULT_META_DESCRIPTION);
      setMetaContent('meta[property="og:title"]', DEFAULT_OG_TITLE);
      setMetaContent('meta[property="og:description"]', DEFAULT_OG_DESCRIPTION);
    };
  }, [effectiveGroup, activeVariant, activeDescription]);

  if (!effectiveGroup || !activeVariant) return null;

  const activeProduct = variantToProduct(effectiveGroup, activeVariant);
  const isOwn = effectiveGroup.kategorija === 'Наши производи';
  const hasVariants = effectiveGroup.variants.length > 1;
  const safeQty = Math.max(1, quantity);
  const totalMkd = (Number(activeVariant.prodcenad) || 0) * safeQty;

  const handleQtyInput = (raw: string) => {
    const parsed = parseInt(raw.replace(/[^\d]/g, ''), 10);
    if (Number.isNaN(parsed)) {
      setQuantity(1);
      return;
    }
    setQuantity(Math.max(1, Math.min(9999, parsed)));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-modal-title"
      data-testid="product-detail-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-xl bg-[#141210] border border-[#262320] shadow-2xl">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#262320]">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#9B958F] min-w-0">
            <span className="truncate">{effectiveGroup.kategorija}</span>
            <span aria-hidden="true">›</span>
            <span className="truncate">{effectiveGroup.podkategorija}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono font-semibold text-[#F26522] tabular-nums shrink-0">
              Шифра: {activeVariant.sifra}
            </span>
          </div>
          <button
            type="button"
            data-testid="pdp-close-btn"
            onClick={onClose}
            aria-label="Затвори детали за производ"
            className="w-8 h-8 rounded-md bg-[#1B1815] border border-[#262320] hover:border-[#F26522] flex items-center justify-center text-[#C8C2BC] hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
            <div className="sm:col-span-5 aspect-square rounded-lg overflow-hidden border border-[#262320] bg-[#0F0D0B]">
              <ProductImage
                slikaKod={activeVariant.slika_kod}
                fallbackSlikaKod={
                  effectiveGroup.primary_slika_kod || effectiveGroup.default_slika_kod
                }
                imgV={activeVariant.img_v}
                fallbackImgV={effectiveGroup.primary_img_v}
                customImageAt={activeVariant.custom_image_at}
                fallbackCustomImageAt={effectiveGroup.primary_custom_image_at}
                imageStatus={activeVariant.image_status}
                sifra={activeVariant.sifra}
                alt={activeVariant.naziv_mk}
                kategorija={effectiveGroup.kategorija}
                className="w-full h-full"
              />
            </div>

            <div className="sm:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                {isOwn && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-[#F26522]/15 border border-[#F26522]/50 text-xs font-bold uppercase tracking-wider text-[#F26522]">
                    <Star className="w-3 h-3 fill-[#F26522]" aria-hidden="true" />
                    <span>Наши производи</span>
                  </span>
                )}
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#82C992]">
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Достапно за нарачка</span>
                </span>
              </div>

              <h2
                id="pdp-modal-title"
                className="font-display text-2xl sm:text-3xl font-bold uppercase tracking-tight text-white leading-tight"
              >
                {effectiveGroup.parent_naziv}
              </h2>

              {hasVariants && (
                <div className="text-xs text-[#C8C2BC]">
                  Избрана варијанта:{' '}
                  <span className="font-semibold text-white">
                    {activeVariant.naziv_mk}
                  </span>
                </div>
              )}

              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#0A0908] border border-[#262320] text-xs font-mono text-[#D5CFC9] tabular-nums">
                <span className="text-[#9B958F]">Шифра:</span>
                <span
                  data-testid="pdp-active-sifra"
                  className="font-bold text-white"
                >
                  {activeVariant.sifra}
                </span>
              </div>

              <div className="text-xs text-[#9B958F] space-y-1 pt-1">
                <div>
                  Оддел:{' '}
                  <span className="text-[#D5CFC9]">{effectiveGroup.kategorija}</span>
                </div>
                <div>
                  Поткатегорија:{' '}
                  <span className="text-[#D5CFC9]">
                    {effectiveGroup.podkategorija}
                  </span>
                </div>
                <div>
                  Група:{' '}
                  <span className="text-[#D5CFC9]">
                    {effectiveGroup.pod_podkategorija}
                  </span>
                </div>
              </div>

              <div className="pt-2">
                <div
                  data-testid="pdp-active-price"
                  className="font-display text-3xl font-bold text-[#F26522] tabular-nums"
                >
                  {formatProductPrice(activeVariant.prodcenad)}
                </div>
                {activeVariant.prodcenad > 0 && (
                  <div className="text-xs text-[#9B958F] mt-0.5">
                    Малопродажна цена со ДДВ
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* All Selectable Dimension Variants */}
          {hasVariants && (
            <div className="pt-4 border-t border-[#262320]">
              <div className="text-xs font-bold uppercase tracking-[0.14em] text-[#9B958F] mb-3">
                {effectiveGroup.varijanta_tip || 'Избери димензија / варијанта'} (
                {effectiveGroup.variants.length}):
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                {effectiveGroup.variants.map((variant) => {
                  const isSelected = variant.sifra === activeVariant.sifra;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      data-testid={`pdp-variant-${variant.sifra}`}
                      onClick={() => setSelectedSifra(variant.sifra)}
                      className={`p-3 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#F26522]/15 border-[#F26522] text-white'
                          : 'bg-[#0F0D0B] border-[#262320] hover:border-[#F26522]/60 text-[#D5CFC9]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate">
                          {variant.varijanta_vrednost || variant.naziv_mk}
                        </div>
                        <div className="text-[11px] font-mono text-[#9B958F]">
                          Шифра: {variant.sifra}
                        </div>
                      </div>
                      <span className="font-display text-base font-bold text-[#F26522] tabular-nums shrink-0">
                        {formatProductPrice(variant.prodcenad)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Product Description (Click-Only Detail View) */}
          {(loadingDescription || activeDescription) && (
            <div
              data-testid="pdp-product-description"
              className="rounded-lg bg-[#0F0D0B] border border-[#262320] p-4 space-y-1.5"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#F26522]">
                <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Опис на производот</span>
              </div>
              {loadingDescription && !activeDescription ? (
                <div className="flex items-center gap-2 text-xs text-[#9B958F] py-1">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F26522]" />
                  <span>Се вчитува опис...</span>
                </div>
              ) : (
                <p
                  data-testid="pdp-description-text"
                  className="text-sm text-[#D5CFC9] leading-relaxed"
                >
                  {activeDescription}
                </p>
              )}
            </div>
          )}

          {/* Quantity Picker */}
          <div className="pt-4 border-t border-[#262320]">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <label
                htmlFor="pdp-qty-input"
                className="text-xs font-semibold uppercase tracking-[0.14em] text-[#9B958F]"
              >
                Избери количина
              </label>
              <div className="flex items-center gap-1.5">
                {[1, 5, 10, 25].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setQuantity(preset)}
                    className="px-2.5 py-1 rounded bg-[#1B1815] border border-[#262320] hover:border-[#F26522] text-xs text-[#F5F3F0] cursor-pointer tabular-nums"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="inline-flex items-center rounded-md bg-[#0A0908] border border-[#262320]">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Намали количина"
                  className="w-10 h-11 flex items-center justify-center text-[#C8C2BC] hover:text-[#F26522] cursor-pointer"
                >
                  <Minus className="w-4 h-4" aria-hidden="true" />
                </button>
                <input
                  id="pdp-qty-input"
                  type="number"
                  min={1}
                  max={9999}
                  value={quantity}
                  onChange={(e) => handleQtyInput(e.target.value)}
                  className="w-20 h-11 bg-transparent text-center text-base font-bold text-white tabular-nums outline-none"
                />
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(9999, q + 1))}
                  aria-label="Зголеми количина"
                  className="w-10 h-11 flex items-center justify-center text-[#C8C2BC] hover:text-[#F26522] cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="text-right">
                <div className="text-xs text-[#9B958F]">
                  Вкупно за избраната количина
                </div>
                <div className="font-display text-2xl font-bold text-white tabular-nums">
                  {activeVariant.prodcenad > 0
                    ? formatMkdAmount(totalMkd)
                    : 'По договор'}
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-[#9B958F]">
            <Truck className="w-4 h-4 text-[#F26522] shrink-0" aria-hidden="true" />
            <span>
              Испорака со наш транспорт или директно подигнување од магацин во Јосифово.
            </span>
          </div>

          {/* Action Buttons */}
          {activeVariant.prodcenad > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  addItem(activeProduct, safeQty);
                  onClose();
                }}
                className="w-full py-3.5 px-5 rounded-md bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] font-display text-sm font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <ShoppingCart className="w-4 h-4 stroke-[2.4]" aria-hidden="true" />
                <span>Додај во кошничка</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onQuickOrder(activeProduct, safeQty);
                }}
                className="w-full py-3.5 px-5 rounded-md bg-[#1B1815] hover:bg-[#24201C] border border-[#2F2B27] hover:border-[#F26522] text-white font-display text-sm font-semibold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>Брза нарачка веднаш</span>
              </button>
            </div>
          ) : (
            <div className="pt-1 space-y-2">
              <p className="text-xs text-[#9B958F]">
                Овој артикл е со цена по договор. Испратете ни барање и ќе ви одговориме со точна цена истиот ден.
              </p>
              <button
                type="button"
                data-testid="pdp-request-quote-btn"
                onClick={() => {
                  onClose();
                  onRequestProductQuote?.(activeProduct, safeQty);
                }}
                className="w-full py-3.5 px-5 rounded-md bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] font-display text-sm font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <FileText className="w-4 h-4 stroke-[2.4]" aria-hidden="true" />
                <span>Побарај понуда за овој артикл</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
