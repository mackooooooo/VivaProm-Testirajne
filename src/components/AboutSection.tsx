import { Compass, Hammer, ShieldCheck, Truck } from 'lucide-react';
import { SectionEyebrow, SquareDot } from './SectionUI';

interface AboutValue {
  id: string;
  icon: 'ShieldCheck' | 'Truck' | 'Compass' | 'Hammer';
  title: string;
  description: string;
}

const ABOUT_VALUES: AboutValue[] = [
  {
    id: 'own-production',
    icon: 'Hammer',
    title: 'Сопствено производство',
    description:
      'Директно од нашиот погон во Јосифово — бетонски столбови, галантерија, бекатон, блокови и стопи.',
  },
  {
    id: 'delivery',
    icon: 'Truck',
    title: 'Сопствен транспорт',
    description:
      'Брза и сигурна достава со камион низ Валандово, Гевгелија, Струмица, Дојран и околината.',
  },
  {
    id: 'quality',
    icon: 'ShieldCheck',
    title: 'Докажан квалитет',
    description:
      'Над 14.997 проверени артикли од реномирани брендови и сертифицирани материјали.',
  },
  {
    id: 'advice',
    icon: 'Compass',
    title: 'Стручна поддршка',
    description:
      'Точни совети за количини, избор на алати, водовод, електроматеријали и градежни решенија.',
  },
];

function ValueIcon({ name }: { name: AboutValue['icon'] }) {
  const cls = 'w-5 h-5 text-[#F26522]';
  switch (name) {
    case 'ShieldCheck':
      return <ShieldCheck className={cls} aria-hidden="true" />;
    case 'Truck':
      return <Truck className={cls} aria-hidden="true" />;
    case 'Compass':
      return <Compass className={cls} aria-hidden="true" />;
    case 'Hammer':
    default:
      return <Hammer className={cls} aria-hidden="true" />;
  }
}

export function AboutSection() {
  return (
    <section
      id="za-nas"
      aria-labelledby="about-heading"
      className="scroll-mt-20 py-18 lg:py-24 bg-[#0D0B0A] border-b border-[#262320]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          {/* Left Column: Story */}
          <div className="lg:col-span-6">
            <SectionEyebrow label="ЗА ВИВА ПРОМ" />
            <h2
              id="about-heading"
              className="mt-3 font-display text-4xl sm:text-5xl font-bold uppercase tracking-tight leading-[0.98] text-white text-balance"
            >
              ПАРТНЕР НА ГРАДИТЕЛИТЕ ОД 2008
              <SquareDot color="orange" />
            </h2>

            <p className="mt-6 text-sm sm:text-base text-[#C8C2BC] leading-relaxed">
              Започнавме како семеен бизнис во Јосифово со еден камион и јасна цел — на
              мајсторите и домаќинствата од Валандовско и околината да им понудиме чесна
              цена, постојан квалитет и сигурна испорака.
            </p>
            <p className="mt-4 text-sm sm:text-base text-[#9B958F] leading-relaxed">
              Денес ВИВА ПРОМ е препознатлив производител на вибропресувани бетонски
              блокови, бекатон плочки и градежни елементи, како и целосен регионален центар
              за градежни материјали, моторни машини, електрични и рачни алати, железарија
              и секојдневни потреби за домот.
            </p>
          </div>

          {/* Right Column: 2x2 Bordered Value Grid */}
          <div className="lg:col-span-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {ABOUT_VALUES.map((val) => (
                <div
                  key={val.id}
                  className="rounded-xl bg-[#141210] border border-[#262320] hover:border-[#F26522]/60 transition-colors p-6"
                >
                  <div className="w-10 h-10 rounded-lg bg-[#1B1815] border border-[#262320] flex items-center justify-center mb-4">
                    <ValueIcon name={val.icon} />
                  </div>
                  <h3 className="font-display text-lg font-bold uppercase tracking-wide text-white">
                    {val.title}
                  </h3>
                  <p className="mt-2 text-xs sm:text-sm text-[#9B958F] leading-relaxed">
                    {val.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
