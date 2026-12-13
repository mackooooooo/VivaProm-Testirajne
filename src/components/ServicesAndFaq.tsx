import { useState } from 'react';
import {
  Building2,
  Calculator,
  ChevronDown,
  PhoneCall,
  Truck,
} from 'lucide-react';
import { BUSINESS_CONFIG } from '../config/business';
import { SectionEyebrow, SquareDot } from './SectionUI';

interface ServiceItem {
  id: string;
  icon: 'Truck' | 'Calculator' | 'Building2' | 'PhoneCall';
  title: string;
  description: string;
}

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

const SERVICES: ServiceItem[] = [
  {
    id: 'transport',
    icon: 'Truck',
    title: 'Испорака со камион',
    description:
      'Директна достава на бетонски производи, градежни материјали и поголеми нарачки на вашата локација.',
  },
  {
    id: 'quotes',
    icon: 'Calculator',
    title: 'Понуди истиот ден',
    description:
      'Испратете листа на материјали или шифри и добијте прецизна пресметка со количини и фабрички цени.',
  },
  {
    id: 'b2b',
    icon: 'Building2',
    title: 'Соработка со фирми',
    description:
      'Фактурно плаќање, палетни цени и редовно снабдување за градежни компании, земјоделци и мајстори.',
  },
  {
    id: 'online-order',
    icon: 'PhoneCall',
    title: 'Брза онлајн нарачка',
    description:
      'Нарачајте директно преку веб-продавницата со точни шифри и добијте инстантна потврда на вашата е-пошта.',
  },
];

const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'delivery-areas',
    question: 'Во кои места вршите испорака на нарачки?',
    answer:
      'Доставуваме со сопствен транспорт во Јосифово, Валандово, Гевгелија, Струмица, Дојран, Демир Капија и околните населени места. За поголеми количини организираме превоз низ цела Македонија.',
  },
  {
    id: 'own-products',
    question: 'Дали бетонските столбови, чешми и блокови се ваше производство?',
    answer:
      'Да, сите артикли во одделот „Наши производи“ се произведуваат во нашиот погон во Јосифово, што гарантира контрола на квалитетот и директна фабричка цена.',
  },
  {
    id: 'how-to-order',
    question: 'Како можам да нарачам артикли од каталогот?',
    answer:
      'Додајте ги потребните артикли во кошничката и испратете онлајн нарачка директно на веб-страницата. Секој артикл има единствена шифра и веднаш добивате потврда на вашата е-пошта.',
  },
  {
    id: 'invoice',
    question: 'Дали издавате фактура за правни лица (фирми)?',
    answer:
      'Да, издаваме фактури за фирми и нудиме можност за плаќање при испорака или на фактура, со претходен договор со нашиот тим.',
  },
];

function ServiceIcon({ name }: { name: ServiceItem['icon'] }) {
  const cls = 'w-6 h-6 text-[#F26522]';
  switch (name) {
    case 'Truck':
      return <Truck className={cls} aria-hidden="true" />;
    case 'Calculator':
      return <Calculator className={cls} aria-hidden="true" />;
    case 'Building2':
      return <Building2 className={cls} aria-hidden="true" />;
    case 'PhoneCall':
    default:
      return <PhoneCall className={cls} aria-hidden="true" />;
  }
}

export function ServicesAndFaq() {
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQ_ITEMS[0].id);

  const toggleFaq = (id: string) => {
    setOpenFaqId((current) => (current === id ? null : id));
  };

  return (
    <section
      id="uslugi"
      aria-labelledby="services-heading"
      className="scroll-mt-20 py-18 lg:py-24 bg-[#0A0908] border-b border-[#262320]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Services Header */}
        <div className="mb-10">
          <SectionEyebrow label="УСЛУГИ" />
          <h2
            id="services-heading"
            className="mt-3 font-display text-4xl sm:text-5xl font-bold uppercase tracking-tight leading-none text-white"
          >
            ПОВЕЌЕ ОД ПРОДАВНИЦА
            <SquareDot color="orange" />
          </h2>
        </div>

        {/* 4-Column Service Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {SERVICES.map((service) => (
            <div
              key={service.id}
              className="rounded-xl bg-[#141210] border border-[#262320] hover:border-[#F26522]/60 transition-colors p-6 flex flex-col"
            >
              <div className="w-12 h-12 rounded-lg bg-[#1B1815] border border-[#262320] flex items-center justify-center mb-5">
                <ServiceIcon name={service.icon} />
              </div>
              <h3 className="font-display text-xl font-bold uppercase tracking-wide text-white leading-snug">
                {service.title}
              </h3>
              <p className="mt-3 text-sm text-[#9B958F] leading-relaxed">
                {service.description}
              </p>
            </div>
          ))}
        </div>

        {/* FAQ Split Section */}
        <div className="mt-20 pt-16 border-t border-[#262320] grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Left Column */}
          <div className="lg:col-span-5">
            <SectionEyebrow label="НАЈЧЕСТИ ПРАШАЊА" />
            <h2 className="mt-3 font-display text-3xl sm:text-4xl lg:text-[42px] font-bold uppercase tracking-tight leading-[1.02] text-white text-balance">
              СÈ ШТО ТРЕБА ДА ЗНАЕТЕ ПРЕД НАРАЧКА
              <SquareDot color="orange" />
            </h2>
            <p className="mt-4 text-sm sm:text-base text-[#9B958F] leading-relaxed">
              Имате дополнително прашање? Јавете се на{' '}
              <a
                href={BUSINESS_CONFIG.primaryPhoneHref}
                className="text-[#F26522] hover:text-[#FF7A38] font-semibold tabular-nums"
              >
                {BUSINESS_CONFIG.primaryPhone}
              </a>{' '}
              или пишете ни подолу.
            </p>
          </div>

          {/* Right Column: Interactive Accordion */}
          <div className="lg:col-span-7 space-y-3">
            {FAQ_ITEMS.map((item) => {
              const isOpen = openFaqId === item.id;
              const panelId = `faq-panel-${item.id}`;
              return (
                <div
                  key={item.id}
                  className={`rounded-xl bg-[#141210] border transition-colors ${
                    isOpen ? 'border-[#F26522]/65' : 'border-[#262320] hover:border-[#3A3530]'
                  }`}
                >
                  <h3>
                    <button
                      type="button"
                      onClick={() => toggleFaq(item.id)}
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      className="w-full px-5 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-4 text-left cursor-pointer"
                    >
                      <span className="text-sm sm:text-base font-semibold text-white">
                        {item.question}
                      </span>
                      <ChevronDown
                        className={`w-5 h-5 text-[#F26522] shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  </h3>

                  {isOpen && (
                    <div
                      id={panelId}
                      className="px-5 sm:px-6 pb-5 pt-0 text-sm text-[#C8C2BC] leading-relaxed border-t border-[#262320]/70"
                    >
                      <p className="pt-4">{item.answer}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
