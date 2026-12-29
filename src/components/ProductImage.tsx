import { useEffect, useMemo, useState } from 'react';
import { getProductImageUrl } from '../services/api';

interface ProductImageProps {
  slikaKod: string;
  fallbackSlikaKod?: string;
  imgV?: number;
  fallbackImgV?: number;
  customImageAt?: string;
  fallbackCustomImageAt?: string;
  imageStatus?: string;
  sifra: string;
  alt: string;
  kategorija?: string;
  className?: string;
  cacheBust?: number;
  compact?: boolean;
}

export function ProductImage({
  slikaKod,
  fallbackSlikaKod,
  imgV,
  fallbackImgV,
  customImageAt,
  fallbackCustomImageAt,
  imageStatus,
  sifra,
  alt,
  kategorija,
  className = '',
  cacheBust,
  compact = false,
}: ProductImageProps) {
  const effectiveCustomVersion = cacheBust
    ? String(cacheBust)
    : imgV && imgV > 0
      ? String(imgV)
      : customImageAt || '';

  const effectiveFallbackVersion =
    fallbackImgV && fallbackImgV > 0
      ? String(fallbackImgV)
      : fallbackCustomImageAt || '';

  const hasOwnerUploadedImage = Boolean(
    effectiveCustomVersion || effectiveFallbackVersion
  );

  const candidates = useMemo(() => {
    const urls: string[] = [];
    const seen = new Set<string>();
    const add = (url: string) => {
      if (url && !seen.has(url)) {
        seen.add(url);
        urls.push(url);
      }
    };

    if (slikaKod && effectiveCustomVersion) {
      const safeKod = encodeURIComponent(slikaKod);
      // 1. Owner/admin-uploaded image on this exact SKU takes absolute priority
      add(`/api/images/${safeKod}.webp?v=${encodeURIComponent(effectiveCustomVersion)}`);
    }

    // 2. Owner/admin-uploaded image on the parent primary SKU
    if (fallbackSlikaKod && fallbackSlikaKod !== slikaKod && effectiveFallbackVersion) {
      const safeFallback = encodeURIComponent(fallbackSlikaKod);
      add(
        `/api/images/${safeFallback}.webp?v=${encodeURIComponent(effectiveFallbackVersion)}`
      );
    }

    // CRITICAL: If the owner explicitly uploaded a custom image from their computer,
    // NEVER fall back to the old scraped CDN image on vivaprom-images.pages.dev!
    if (hasOwnerUploadedImage) {
      return urls;
    }

    // If the product's image was explicitly removed / marked 'missing', do NOT load old scraped CDN images.
    if (imageStatus === 'missing') {
      return urls;
    }

    // 3. Static CDN images (skip guaranteed-404 CDN lookup for own-production concrete items
    //    unless an admin has uploaded a custom photo; for multi-variant hardware items, try the
    //    parent primary SKU first since every hardware parent has a verified CDN image)
    if (kategorija !== 'Наши производи') {
      if (fallbackSlikaKod && fallbackSlikaKod !== slikaKod) {
        add(getProductImageUrl(fallbackSlikaKod, cacheBust));
      }
      if (slikaKod) {
        add(getProductImageUrl(slikaKod, cacheBust));
      }
    }

    return urls;
  }, [
    slikaKod,
    fallbackSlikaKod,
    effectiveCustomVersion,
    effectiveFallbackVersion,
    imageStatus,
    cacheBust,
    kategorija,
    hasOwnerUploadedImage,
  ]);

  const [attemptIdx, setAttemptIdx] = useState(0);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    setAttemptIdx(0);
    setRetryCount(0);
  }, [slikaKod, fallbackSlikaKod, effectiveCustomVersion, effectiveFallbackVersion, imageStatus, cacheBust]);

  const baseSrc = candidates[attemptIdx];
  const activeSrc =
    baseSrc && retryCount > 0
      ? `${baseSrc}${baseSrc.includes('?') ? '&' : '?'}r=${retryCount}`
      : baseSrc;

  const handleImgError = () => {
    // For owner-uploaded custom images, retry transiently up to 2 times before showing
    // the clean SVG placeholder — NEVER revert to the old scraped CDN image.
    if (hasOwnerUploadedImage && retryCount < 2) {
      const nextRetry = retryCount + 1;
      window.setTimeout(() => {
        setRetryCount(nextRetry);
      }, nextRetry * 650);
      return;
    }
    setRetryCount(0);
    setAttemptIdx((prev) => prev + 1);
  };

  if (!activeSrc) {
    const isOwn = kategorija === 'Наши производи';
    return (
      <div
        role="img"
        aria-label={alt}
        className={`relative flex flex-col items-center justify-center bg-gradient-to-br from-[#181512] via-[#12100E] to-[#0D0B0A] text-[#6E6862] select-none overflow-hidden ${className}`}
      >
        <svg
          viewBox="0 0 120 120"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className={compact ? 'w-7 h-7 opacity-75' : 'w-14 h-14 opacity-70'}
        >
          <rect
            x="16"
            y="24"
            width="88"
            height="72"
            rx="8"
            stroke={isOwn ? '#F26522' : '#3A3530'}
            strokeWidth="2.5"
            strokeDasharray="6 4"
          />
          <path
            d="M60 39L82 51V75L60 87L38 75V51L60 39Z"
            stroke={isOwn ? '#F26522' : '#8A837C'}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <path
            d="M38 51L60 63L82 51"
            stroke={isOwn ? '#F26522' : '#8A837C'}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M60 63V87"
            stroke={isOwn ? '#F26522' : '#8A837C'}
            strokeWidth="2.2"
          />
        </svg>
        {!compact && (
          <div className="mt-2 px-2.5 py-0.5 rounded bg-[#0A0908]/80 border border-[#262320] text-[10px] font-mono tracking-wider text-[#9B958F]">
            ШИФРА {sifra}
          </div>
        )}
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      loading={compact ? 'eager' : 'lazy'}
      decoding="async"
      onError={handleImgError}
      className={`object-contain bg-white ${compact ? 'p-1' : 'p-2.5'} ${className}`}
    />
  );
}
