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
    'https://maps.google.com/maps?q=Viva+Prom+Josifovo+North+Macedonia&t=&z=16&ie=UTF8&iwloc=&output=embed',
  mapsExternalUrl:
    'https://www.google.com/maps/search/?api=1&query=Viva+Prom+Josifovo+North+Macedonia',

  /**
   * ВАЖНО (IMPORTANT): Заменете ја оваа адреса со активната Gmail адреса на
   * бизнисот каде што сакате да пристигнуваат сите онлајн нарачки и барања за понуда.
   * Replace with the business's live Gmail address for incoming orders & quotes.
   */
  orderEmail: 'vivaprom.naracki@gmail.com',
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
  heroWarehouse: '/src/assets/images/hero_warehouse_yard_1796698680950.jpg',
  catNashiProizvodi: '/src/assets/images/cat_nashi_proizvodi.jpg',
  catZelezarija: '/src/assets/images/cat_zelezarija.jpg',
  catDomIGradina: '/src/assets/images/cat_dom_i_gradina.jpg',
  catConcreteBlocks: '/src/assets/images/cat_concrete_blocks_1796698681226.jpg',
  catCementMortar: '/src/assets/images/cat_cement_mortar_1796698683284.jpg',
  catSteelRebar: '/src/assets/images/cat_steel_rebar_1796698682764.jpg',
  catMachinesTools: '/src/assets/images/cat_machines_tools_1796698684761.jpg',
  promoConcreteMixer: '/src/assets/images/promo_concrete_mixer_1796698684826.jpg',
} as const;

export const MAIN_CATEGORY_IMAGES: Record<string, string> = {
  'Наши производи': MEDIA_ASSETS.catNashiProizvodi,
  'Железарија': MEDIA_ASSETS.catZelezarija,
  'Дом и Градина': MEDIA_ASSETS.catDomIGradina,
};
