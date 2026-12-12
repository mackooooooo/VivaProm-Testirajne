import { useEffect, useState } from 'react';
import { ArrowRight, Clock, MapPin } from 'lucide-react';
import { BUSINESS_CONFIG, MEDIA_ASSETS } from '../config/business';
import {
  formatCount,
  getBusinessOpenStatus,
  type BusinessOpenStatus,
} from '../utils/storeLogic';
import { SquareDot } from './SectionUI';

interface HeroSectionProps {
  totalProducts: number;
  onRequestQuote: () => void;
  onExploreStore: () => void;
}

export function HeroSection({
  totalProducts,
  onRequestQuote,
  onExploreStore,
}: HeroSectionProps) {
  const [openStatus, setOpenStatus] = useState<BusinessOpenStatus>(() =>
    getBusinessOpenStatus()
  );
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setOpenStatus(getBusinessOpenStatus());
    }, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const stats = [
    { value: '18+', label: 'ГОДИНИ ИСКУСТВО' },
    { value: totalProducts > 0 ? formatCount(totalProducts) : '14.997', label: 'АРТИКЛИ ВО КАТАЛОГ' },
    { value: '50', label: 'СОПСТВЕНИ БЕТОНСКИ ПРОИЗВОДИ' },
    { value: '24h', label: 'ИСПОРАКА' },
  ];

  return (
    <section
      aria-label="ВИВА ПРОМ Почетна"
      className="relative overflow-hidden border-b border-[#262320] bg-[#0A0908]"
    >
      {/* Background Warehouse Visual + Dark Left-to-Right Contrast Scrim */}
      <div className="absolute inset-0 pointer-events-none select-none">
        {!imgFailed ? (
          <img
            src={MEDIA_ASSETS.heroWarehouse}
            alt="Магацин за градежни материјали и бетонски блокови ВИВА ПРОМ во Јосифово"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-center opacity-55"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#1C1612] via-[#0F0D0B] to-[#0A0908]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#0A0908] via-[#0A0908]/88 to-[#0A0908]/55" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A0908] via-transparent to-[#0A0908]/45" />
      </div>

      {/* Main 2-Column Hero Content */}
      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-12 lg:pt-20 lg:pb-18">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-end">
          {/* Left Column */}
          <div className="lg:col-span-7 xl:col-span-8">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg sm:rounded-full bg-[#141210]/90 border border-[#262320] text-[10px] sm:text-xs font-semibold tracking-[0.12em] sm:tracking-[0.14em] uppercase text-[#C8C2BC] leading-snug mb-6">
              <span className="text-[#F26522]" aria-hidden="true">
                •
              </span>
              <span>ГРАДЕЖНИ МАТЕРИЈАЛИ, ЖЕЛЕЗАРИЈА &amp; БЕТОНСКО ПРОИЗВОДСТВО · ЈОСИФОВО</span>
            </div>

            <h1 className="font-display font-bold uppercase tracking-tight leading-[0.94] text-[clamp(3rem,6.8vw,5.75rem)] mb-6 text-balance">
              <span className="block text-white">ИЗГРАДЕНО</span>
              <span className="block text-[#F26522]">
                ДА ТРАЕ
                <SquareDot color="orange" />
              </span>
            </h1>

            <p className="text-base sm:text-lg text-[#C8C2BC] leading-relaxed max-w-2xl mb-8">
              Вива Пром е вашиот доверлив производител на бетонски столбови, блокови,
              бекатон и галантерија и снабдувач со железарија, алати, градежни материјали
              и сè за домот и градината — квалитет и партнерство од{' '}
              {BUSINESS_CONFIG.foundedYear}.
            </p>

            <div className="flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={onExploreStore}
                className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-md bg-[#F26522] hover:bg-[#FF7A38] text-[#0A0908] font-display text-sm sm:text-base font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>РАЗГЛЕДАЈ ПРОДАВНИЦА</span>
                <ArrowRight className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onRequestQuote}
                className="inline-flex items-center justify-center px-6 py-3.5 rounded-md bg-[#141210]/90 hover:bg-[#1B1815] border border-[#2F2B27] hover:border-[#F26522] text-white font-display text-sm sm:text-base font-semibold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap"
              >
                ПОБАРАЈТЕ ПОНУДА
              </button>
            </div>
          </div>

          {/* Right Column: Translucent Glass Location & Live Skopje Hours Card */}
          <div className="lg:col-span-5 xl:col-span-4">
            <div className="bg-[#141210]/85 backdrop-blur-md border border-[#262320] rounded-xl p-6 sm:p-7">
              <div className="flex items-center justify-between gap-3 mb-4">
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#F26522]">
                  <MapPin className="w-4 h-4 text-[#F26522]" aria-hidden="true" />
                  <span>ПОСЕТЕТЕ НÈ</span>
                </div>

                <span
                  data-testid="live-open-status"
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded border ${
                    openStatus.isOpen
                      ? 'bg-[#162619] border-[#2C5E36] text-[#6EE787]'
                      : 'bg-[#241614] border-[#522D28] text-[#F59E8B]'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{openStatus.label}</span>
                </span>
              </div>

              <h2 className="font-display text-2xl sm:text-3xl font-bold uppercase tracking-wide text-white">
                Јосифово, Валандово
              </h2>
              <p className="text-sm text-[#9B958F] mt-1">{BUSINESS_CONFIG.shortAddress}</p>

              <div className="my-5 border-t border-[#262320]" />

              <div className="space-y-2.5 text-sm">
                {BUSINESS_CONFIG.hours.map((row) => (
                  <div
                    key={row.days}
                    className="flex items-center justify-between gap-4 tabular-nums"
                  >
                    <span className="text-[#9B958F]">{row.days}</span>
                    <span
                      className={
                        row.closed
                          ? 'text-[#9B958F] font-medium'
                          : 'text-[#F5F3F0] font-semibold'
                      }
                    >
                      {row.time}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-5 pt-4 border-t border-[#262320] flex items-center justify-between gap-3 text-xs text-[#9B958F]">
                <span>{openStatus.detail}</span>
                <span className="tabular-nums text-[#C8C2BC] shrink-0">
                  Локално: {openStatus.localTimeText}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Full-Width 4-Column Stats Bar */}
      <div className="relative z-10 border-t border-[#262320] bg-[#0A0908]/90">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#262320]">
            {stats.map((stat, idx) => (
              <div
                key={stat.label}
                className={`py-6 sm:py-7 px-4 sm:px-6 flex flex-col justify-center ${
                  idx % 2 === 1 ? 'border-l border-[#262320] lg:border-l-0' : ''
                }`}
              >
                <div className="font-display text-3xl sm:text-4xl font-bold text-[#F26522] tabular-nums leading-none">
                  {stat.value}
                </div>
                <div className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.14em] text-[#9B958F] mt-2">
                  {stat.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
