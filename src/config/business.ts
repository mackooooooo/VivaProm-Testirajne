import heroWarehouseImg from '../assets/images/hero_warehouse_yard_1796698680950.jpg';

export const BUSINESS_CONFIG = {
  brandName: 'ВИВА ПРОМ',
  legalName: 'ВИВА ПРОМ ДООЕЛ с. Јосифово, Валандово',
  tagline: 'ГРАДЕЖНИШТВО & ДОМ',
  foundedYear: 2008,
  primaryPhone: '+389 77 791 000',
  primaryPhoneHref: 'tel:+38977791000',
  secondaryPhone: '034 386 830',
  secondaryPhoneHref: 'tel:+38934386830',
  whatsappNumber: '38977791000',
  address: 'Сава Ковачевиќ 1/1 (Јане Сандански), Јосифово 2460',
  shortAddress: 'ул. Сава Ковачевиќ 1/1 · R1105',
  cityCountry: 'Јосифово, Македонија',
  mapsQuery: 'Viva Prom, Josifovo, North Macedonia',
  mapsEmbedUrl:
    'https://maps.google.com/maps?q=41.3339,22.4738&t=&z=15&ie=UTF8&iwloc=&output=embed',
  mapsExternalUrl:
    'https://www.google.com/maps/search/?api=1&query=Viva+Prom+Josifovo+North+Macedonia',

  /**
   * ВАЖНО (IMPORTANT): Заменете ја оваа адреса со активната Gmail адреса на
   * бизнисот каде што сакате да пристигнуваат сите онлајн нарачки и барања за понуда.
   * Replace with the business's live Gmail address for incoming orders & quotes.
   */
  orderEmail: 'vivapromnaracki@gmail.com',
  displayEmail: 'info@vivaprom.mk',

  eurToMkdRate: 61.5,

  hours: [
    { days: 'Пон – Пет', time: '07:00 – 17:00', closed: false },
    { days: 'Сабота', time: '07:00 – 13:00', closed: false },
    { days: 'Недела', time: 'Затворено', closed: true },
  ],

  deliveryRegions: [
    'Јосифово',
    'Валандово',
    'Гевгелија',
    'Струмица',
    'Дојран',
    'Демир Капија',
  ],
} as const;

export const MEDIA_ASSETS = {
  heroWarehouse: heroWarehouseImg,
  catNashiProizvodi: '/categories/nashi-proizvodi.jpg',
  catZelezarija: '/categories/alati.jpg',
  catDomIGradina: '/categories/gradina.jpg',
  catConcreteBlocks: '/src/assets/images/cat_concrete_blocks_1796698681226.jpg',
  catCementMortar: '/src/assets/images/cat_cement_mortar_1796698683284.jpg',
  catSteelRebar: '/src/assets/images/cat_steel_rebar_1796698682764.jpg',
  catMachinesTools: '/src/assets/images/cat_machines_tools_1796698684761.jpg',
  promoConcreteMixer: '/src/assets/images/promo_concrete_mixer_1796698684826.jpg',
} as const;

export interface HardwareCategoryMeta {
  name: string;
  slug: string;
  image: string;
  shortDesc: string;
}

export const OWN_PRODUCTION_CATEGORY_NAME = 'Наши производи';

export const HARDWARE_CATEGORIES_META: readonly HardwareCategoryMeta[] = [
  {
    name: 'Алати и машини',
    slug: 'alati',
    image: '/categories/alati.jpg',
    shortDesc: 'Електрични, акумулаторски и рачни алати, пили, бургии, брусилки и прибор',
  },
  {
    name: 'Градина и двор',
    slug: 'gradina',
    image: '/categories/gradina.jpg',
    shortDesc: 'Тримери, косилки, градинарски макази, наводнување, мрежи и фолии',
  },
  {
    name: 'Водовод, канализација и црева',
    slug: 'vodovod',
    image: '/categories/vodovod.jpg',
    shortDesc: 'Црева, ПВЦ и ППР цевки, фитинг и спојки, месингани вентили и пумпи',
  },
  {
    name: 'Шрафовска стока и оков',
    slug: 'srafovi',
    image: '/categories/srafovi.jpg',
    shortDesc: 'Шрафови, завртки, навртки, типли, шајки, брави, рачки, шарки и ланци',
  },
  {
    name: 'Електроматеријали и осветлување',
    slug: 'elektrika',
    image: '/categories/elektrika.jpg',
    shortDesc: 'Модуларни рамки, штекери, прекидачи, кабли, осигурачи и ЛЕД осветлување',
  },
  {
    name: 'Бои, лепаци и молерски прибор',
    slug: 'boi',
    image: '/categories/boi.jpg',
    shortDesc: 'Бои, лакови, спрејови, силикони, пурпени, четки, ваљаци и траки',
  },
  {
    name: 'Градежни материјали, метали и подови',
    slug: 'gradezni',
    image: '/categories/gradezni.jpg',
    shortDesc: 'Цемент, малтер, изолација, арматура, профили, дрво, плочки и ламинат',
  },
  {
    name: 'Бања, санитарија и греење',
    slug: 'sanitarija',
    image: '/categories/sanitarija.jpg',
    shortDesc: 'Батерии, славини, туш сетови, санитарија, бојлери, сифони и греење',
  },
  {
    name: 'ХТЗ опрема и скали',
    slug: 'htz',
    image: '/categories/htz.jpg',
    shortDesc: 'Работни чевли, ракавици, шлемови, заштитна облека и алуминиумски скали',
  },
  {
    name: 'Домаќинство и организација',
    slug: 'domakinstvo',
    image: '/categories/domakinstvo.jpg',
    shortDesc: 'Кутии и организатори за алат, кофи, метли и секојдневна опрема за дом',
  },
] as const;

export const MAIN_CATEGORY_IMAGES: Record<string, string> = {
  [OWN_PRODUCTION_CATEGORY_NAME]: '/categories/nashi-proizvodi.jpg',
  ...Object.fromEntries(HARDWARE_CATEGORIES_META.map((c) => [c.name, c.image])),
};

export const CATEGORY_BY_SLUG: Record<string, string> = {
  'nashi-proizvodi': OWN_PRODUCTION_CATEGORY_NAME,
  ...Object.fromEntries(HARDWARE_CATEGORIES_META.map((c) => [c.slug, c.name])),
};

export const SLUG_BY_CATEGORY: Record<string, string> = {
  [OWN_PRODUCTION_CATEGORY_NAME]: 'nashi-proizvodi',
  ...Object.fromEntries(HARDWARE_CATEGORIES_META.map((c) => [c.name, c.slug])),
};
