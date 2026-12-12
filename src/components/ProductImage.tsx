import { useEffect, useState } from 'react';
import { getProductImageUrl } from '../services/api';

interface ProductImageProps {
  slikaKod: string;
  sifra: string;
  alt: string;
  kategorija?: string;
  className?: string;
  cacheBust?: number;
  compact?: boolean;
}

export function ProductImage({
  slikaKod,
  sifra,
  alt,
  kategorija,
  className = '',
  cacheBust,
  compact = false,
}: ProductImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [slikaKod, cacheBust]);

  const src = getProductImageUrl(slikaKod, cacheBust);

  if (failed) {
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
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={`object-contain bg-[#12100E] ${className}`}
    />
  );
}
