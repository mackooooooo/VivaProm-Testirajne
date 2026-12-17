import type {
  CategoriesResponse,
  GroupedProduct,
  MainCategoryNode,
  ProductVariant,
  ProductsResponse,
  SearchSuggestionItem,
  SearchSuggestionsResponse,
  SortOption,
} from '../types/store';

const MAIN_CATEGORY_ORDER = [
  'Наши производи',
  'Алати и машини',
  'Градина и двор',
  'Водовод, канализација и црева',
  'Шрафовска стока и оков',
  'Електроматеријали и осветлување',
  'Бои, лепаци и молерски прибор',
  'Градежни материјали, метали и подови',
  'Бања, санитарија и греење',
  'ХТЗ опрема и скали',
  'Домаќинство и организација',
];

const CYR_TO_LAT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ѓ: 'gj', е: 'e', ж: 'z', з: 'z',
  ѕ: 'dz', и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj', м: 'm', н: 'n', њ: 'nj',
  о: 'o', п: 'p', р: 'r', с: 's', т: 't', ќ: 'kj', у: 'u', ф: 'f', х: 'h',
  ц: 'c', ч: 'c', џ: 'dz', ш: 's', ђ: 'dj', ћ: 'c', й: 'j', щ: 'st', ъ: 'a',
  ь: '', ю: 'ju', я: 'ja', č: 'c', ć: 'c', š: 's', ž: 'z', đ: 'dj',
};

function toSimpleLatin(input: string): string {
  const lower = String(input || '').toLowerCase();
  let out = '';
  for (let i = 0; i < lower.length; i++) {
    const ch = lower[i];
    out += CYR_TO_LAT[ch] ?? ch;
  }
  return out
    .replace(/sh/g, 's')
    .replace(/ch/g, 'c')
    .replace(/zh/g, 'z')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeLatinStem(latin: string): string {
  if (!latin || latin.length < 5 || /\d/.test(latin)) return latin;
  if (latin.length >= 7 && (latin.endsWith('ovi') || latin.endsWith('evi'))) {
    return latin.slice(0, -3);
  }
  if (latin.length >= 6 && (latin.endsWith('ija') || latin.endsWith('iia'))) {
    return latin.slice(0, -2);
  }
  if (latin.length >= 6 && latin.endsWith('ii')) {
    return latin.slice(0, -1);
  }
  if (
    latin.length >= 5 &&
    (latin.endsWith('a') ||
      latin.endsWith('i') ||
      latin.endsWith('o') ||
      latin.endsWith('e'))
  ) {
    return latin.slice(0, -1);
  }
  return latin;
}

interface SearchToken {
  raw: string;
  latin: string;
  stem: string;
}

function extractSearchTokens(query: string): SearchToken[] {
  return String(query || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6)
    .map((tok) => {
      const raw = tok.toLowerCase();
      const latin = toSimpleLatin(tok);
      const stem = normalizeLatinStem(latin);
      return { raw, latin, stem };
    });
}

const mkCollator = new Intl.Collator('mk', { numeric: true, sensitivity: 'base' });

function sortVariantsNaturally(list: ProductVariant[]): ProductVariant[] {
  return [...list].sort((a, b) => {
    const va = a.varijanta_vrednost || '';
    const vb = b.varijanta_vrednost || '';
    if (va && vb) {
      const cmp = mkCollator.compare(va, vb);
      if (cmp !== 0) return cmp;
    }
    if (a.prodcenad !== b.prodcenad) return a.prodcenad - b.prodcenad;
    return a.id - b.id;
  });
}

type RawVariantTuple = [number, string, string, string, string, number];
type RawGroupTuple = [string, string, string, number, number, number, RawVariantTuple[]];

interface RawCatalogFile {
  v: number;
  k: string[];
  p: string[];
  pp: string[];
  items: RawGroupTuple[];
}

interface ProductOverrideRow {
  id: number;
  deleted: number;
  parent_sku: string;
  parent_naziv: string;
  varijanta_tip: string;
  varijanta_vrednost: string;
  sifra: string;
  slika_kod: string;
  naziv_mk: string;
  prodcenad: number;
  kategorija: string;
  podkategorija: string;
  pod_podkategorija: string;
  aktiven: number;
  opis_mk: string;
  updated_at: string;
}

interface CatalogOverlayResponse {
  ok: boolean;
  defaultActive: boolean;
  overrides: ProductOverrideRow[];
  images: Record<string, string>;
}

interface IndexedEntry {
  group: GroupedProduct;
  kIdx: number;
  firstId: number;
  parentNazivLower: string;
  podPodLower: string;
  searchRaw: string;
  searchLatin: string;
  sifrasLower: string[];
}

interface LoadedCatalog {
  entries: IndexedEntry[];
  byParentSku: Map<string, IndexedEntry>;
  bySifra: Map<string, IndexedEntry>;
  hasOverrides: boolean;
  loadedAt: number;
}

let rawCatalogPromise: Promise<RawCatalogFile> | null = null;
let loadedCatalogPromise: Promise<LoadedCatalog> | null = null;
let overlayBypassNonce = 0;

export function invalidateCatalogCache(): void {
  loadedCatalogPromise = null;
  overlayBypassNonce = Date.now();
}

function getRawCatalog(): Promise<RawCatalogFile> {
  if (!rawCatalogPromise) {
    rawCatalogPromise = fetch('/data/catalog.json', { cache: 'default' })
      .then((res) => {
        if (!res.ok) throw new Error(`Catalog asset error (${res.status})`);
        return res.json() as Promise<RawCatalogFile>;
      })
      .catch((err) => {
        rawCatalogPromise = null;
        throw err;
      });
  }
  return rawCatalogPromise;
}

const LAST_GOOD_OVERLAY_KEY = 'vivaprom_last_good_overlay_v1';

function readCachedOverlay(): CatalogOverlayResponse | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(LAST_GOOD_OVERLAY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CatalogOverlayResponse>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      ok: true,
      defaultActive: parsed.defaultActive !== false,
      overrides: Array.isArray(parsed.overrides) ? parsed.overrides : [],
      images: parsed.images && typeof parsed.images === 'object' ? parsed.images : {},
    };
  } catch {
    return null;
  }
}

function writeCachedOverlay(data: CatalogOverlayResponse): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(LAST_GOOD_OVERLAY_KEY, JSON.stringify(data));
  } catch {
    // ignore quota/private-mode storage errors
  }
}

async function fetchOverlay(): Promise<CatalogOverlayResponse> {
  try {
    const qs = overlayBypassNonce ? `?t=${overlayBypassNonce}` : '';
    const res = await fetch(`/api/catalog-overlay${qs}`, {
      cache: overlayBypassNonce ? 'no-store' : 'default',
    });
    if (!res.ok) {
      return readCachedOverlay() ?? { ok: true, defaultActive: true, overrides: [], images: {} };
    }
    const data = (await res.json()) as Partial<CatalogOverlayResponse> & { degraded?: boolean };
    const normalized: CatalogOverlayResponse = {
      ok: true,
      defaultActive: data?.defaultActive !== false,
      overrides: Array.isArray(data?.overrides) ? data.overrides : [],
      images: data?.images && typeof data.images === 'object' ? data.images : {},
    };
    if (data?.degraded) {
      const prev = readCachedOverlay();
      if (prev) {
        return {
          ok: true,
          defaultActive: normalized.overrides.length > 0 ? normalized.defaultActive : prev.defaultActive,
          overrides: normalized.overrides.length > 0 ? normalized.overrides : prev.overrides,
          images: { ...prev.images, ...normalized.images },
        };
      }
      return normalized;
    }
    writeCachedOverlay(normalized);
    return normalized;
  } catch {
    return readCachedOverlay() ?? { ok: true, defaultActive: true, overrides: [], images: {} };
  }
}

function categoryOrderIndex(name: string): number {
  const idx = MAIN_CATEGORY_ORDER.indexOf(name);
  return idx === -1 ? MAIN_CATEGORY_ORDER.length : idx;
}

function buildIndexedEntry(
  parentSku: string,
  parentNaziv: string,
  varijantaTip: string,
  kategorija: string,
  podkategorija: string,
  podPodkategorija: string,
  rawVariants: ProductVariant[],
  imagesMap: Record<string, string>
): IndexedEntry {
  let primaryVar = rawVariants[0];
  for (let i = 1; i < rawVariants.length; i++) {
    if (rawVariants[i].id < primaryVar.id) {
      primaryVar = rawVariants[i];
    }
  }

  const enriched = rawVariants.map((v) => {
    const customAt = imagesMap[v.slika_kod] || v.custom_image_at;
    return customAt ? { ...v, custom_image_at: customAt } : v;
  });

  const sorted = sortVariantsNaturally(enriched);
  const posPrices = sorted.map((v) => v.prodcenad).filter((p) => p > 0);
  const allPrices = sorted.map((v) => v.prodcenad);
  const minPrice =
    posPrices.length > 0
      ? Math.min(...posPrices)
      : allPrices.length > 0
        ? Math.min(...allPrices)
        : 0;
  const maxPrice = allPrices.length > 0 ? Math.max(...allPrices) : 0;

  const primaryCustomAt =
    imagesMap[primaryVar.slika_kod] ||
    imagesMap[sorted[0].slika_kod] ||
    primaryVar.custom_image_at ||
    sorted[0].custom_image_at;

  const group: GroupedProduct = {
    parent_sku: parentSku,
    parent_naziv: parentNaziv,
    ima_varijanti: sorted.length > 1 ? 1 : 0,
    broj_varijanti: sorted.length,
    varijanta_tip: varijantaTip,
    min_price: minPrice,
    max_price: maxPrice,
    default_sifra: sorted[0].sifra,
    default_slika_kod: sorted[0].slika_kod,
    primary_slika_kod: primaryVar.slika_kod,
    ...(primaryCustomAt ? { primary_custom_image_at: primaryCustomAt } : {}),
    kategorija,
    podkategorija,
    pod_podkategorija: podPodkategorija,
    ...(sorted[0].opis_mk ? { opis_mk: sorted[0].opis_mk } : {}),
    variants: sorted,
  };

  const sifrasLower: string[] = [];
  const parts: string[] = [
    parentSku,
    parentNaziv,
    kategorija,
    podkategorija,
    podPodkategorija,
  ];
  for (const v of sorted) {
    sifrasLower.push(v.sifra.toLowerCase());
    parts.push(v.sifra);
    if (v.slika_kod !== v.sifra) parts.push(v.slika_kod);
    if (v.naziv_mk !== parentNaziv) parts.push(v.naziv_mk);
    if (v.varijanta_vrednost) parts.push(v.varijanta_vrednost);
  }
  const searchRaw = parts.join(' ').toLowerCase();
  const searchLatin = toSimpleLatin(searchRaw);

  return {
    group,
    kIdx: categoryOrderIndex(kategorija),
    firstId: primaryVar.id,
    parentNazivLower: parentNaziv.toLowerCase(),
    podPodLower: podPodkategorija.toLowerCase(),
    searchRaw,
    searchLatin,
    sifrasLower,
  };
}

async function getLoadedCatalog(): Promise<LoadedCatalog> {
  if (loadedCatalogPromise) return loadedCatalogPromise;

  loadedCatalogPromise = Promise.all([getRawCatalog(), fetchOverlay()])
    .then(([raw, overlay]) => {
      const overrideById = new Map<number, ProductOverrideRow>();
      for (const ov of overlay.overrides) {
        overrideById.set(Number(ov.id), ov);
      }
      const imagesMap = overlay.images;
      const handledOverrideIds = new Set<number>();

      // Mutable map of parent_sku -> metadata + variants list
      const groupBuckets = new Map<
        string,
        {
          parent_sku: string;
          parent_naziv: string;
          varijanta_tip: string;
          kategorija: string;
          podkategorija: string;
          pod_podkategorija: string;
          variants: ProductVariant[];
        }
      >();

      for (const [ps, pn, vt, kIdx, pIdx, ppIdx, rawVars] of raw.items) {
        const baseKat = raw.k[kIdx] ?? '';
        const basePod = raw.p[pIdx] ?? '';
        const basePodPod = raw.pp[ppIdx] ?? '';

        for (const [id, sifra, sk, vv, nm, pr] of rawVars) {
          const ov = overrideById.get(id);
          if (ov) {
            handledOverrideIds.add(id);
            if (Number(ov.deleted) === 1 || Number(ov.aktiven) !== 1) {
              continue;
            }
            const targetPs = ov.parent_sku || ps;
            let bucket = groupBuckets.get(targetPs);
            if (!bucket) {
              bucket = {
                parent_sku: targetPs,
                parent_naziv: ov.parent_naziv || pn,
                varijanta_tip: ov.varijanta_tip || vt,
                kategorija: ov.kategorija || baseKat,
                podkategorija: ov.podkategorija || basePod,
                pod_podkategorija: ov.pod_podkategorija || basePodPod,
                variants: [],
              };
              groupBuckets.set(targetPs, bucket);
            } else {
              bucket.parent_naziv = ov.parent_naziv || bucket.parent_naziv;
              bucket.kategorija = ov.kategorija || bucket.kategorija;
              bucket.podkategorija = ov.podkategorija || bucket.podkategorija;
              bucket.pod_podkategorija =
                ov.pod_podkategorija || bucket.pod_podkategorija;
            }
            const ovSlika = ov.slika_kod || sk || sifra;
            bucket.variants.push({
              id,
              sifra: ov.sifra || sifra,
              slika_kod: ovSlika,
              image_filename: `${ovSlika}.webp`,
              varijanta_vrednost: ov.varijanta_vrednost || '',
              naziv_mk: ov.naziv_mk || nm || pn,
              prodcenad: Number(ov.prodcenad) || 0,
              ...(ov.opis_mk ? { opis_mk: ov.opis_mk } : {}),
            });
            continue;
          }

          // When bulk-deactivated (`defaultActive === false`), only products explicitly
          // activated in `product_overrides` (aktiven = 1) remain visible on the storefront.
          if (!overlay.defaultActive) {
            continue;
          }

          let bucket = groupBuckets.get(ps);
          if (!bucket) {
            bucket = {
              parent_sku: ps,
              parent_naziv: pn,
              varijanta_tip: vt,
              kategorija: baseKat,
              podkategorija: basePod,
              pod_podkategorija: basePodPod,
              variants: [],
            };
            groupBuckets.set(ps, bucket);
          }
          const slika = sk || sifra;
          bucket.variants.push({
            id,
            sifra,
            slika_kod: slika,
            image_filename: `${slika}.webp`,
            varijanta_vrednost: vv,
            naziv_mk: nm || pn,
            prodcenad: Number(pr) || 0,
          });
        }
      }

      // Append brand-new products created via /admin that weren't in the static snapshot
      for (const ov of overlay.overrides) {
        const id = Number(ov.id);
        if (handledOverrideIds.has(id)) continue;
        if (Number(ov.deleted) === 1 || Number(ov.aktiven) !== 1) continue;
        if (!ov.parent_sku || !ov.sifra) continue;

        let bucket = groupBuckets.get(ov.parent_sku);
        if (!bucket) {
          bucket = {
            parent_sku: ov.parent_sku,
            parent_naziv: ov.parent_naziv || ov.naziv_mk,
            varijanta_tip: ov.varijanta_tip || '',
            kategorija: ov.kategorija,
            podkategorija: ov.podkategorija,
            pod_podkategorija: ov.pod_podkategorija,
            variants: [],
          };
          groupBuckets.set(ov.parent_sku, bucket);
        }
        const ovSlika = ov.slika_kod || ov.sifra;
        bucket.variants.push({
          id,
          sifra: ov.sifra,
          slika_kod: ovSlika,
          image_filename: `${ovSlika}.webp`,
          varijanta_vrednost: ov.varijanta_vrednost || '',
          naziv_mk: ov.naziv_mk,
          prodcenad: Number(ov.prodcenad) || 0,
          ...(ov.opis_mk ? { opis_mk: ov.opis_mk } : {}),
        });
      }

      const entries: IndexedEntry[] = [];
      const byParentSku = new Map<string, IndexedEntry>();
      const bySifra = new Map<string, IndexedEntry>();

      for (const b of groupBuckets.values()) {
        if (b.variants.length === 0) continue;
        const entry = buildIndexedEntry(
          b.parent_sku,
          b.parent_naziv,
          b.varijanta_tip,
          b.kategorija,
          b.podkategorija,
          b.pod_podkategorija,
          b.variants,
          imagesMap
        );
        entries.push(entry);
        byParentSku.set(entry.group.parent_sku, entry);
        for (const v of entry.group.variants) {
          if (!bySifra.has(v.sifra)) bySifra.set(v.sifra, entry);
        }
      }

      entries.sort((a, b) => a.kIdx - b.kIdx || a.firstId - b.firstId);

      return {
        entries,
        byParentSku,
        bySifra,
        hasOverrides: overlay.overrides.length > 0,
        loadedAt: Date.now(),
      };
    })
    .catch((err) => {
      loadedCatalogPromise = null;
      throw err;
    });

  return loadedCatalogPromise;
}

function matchesSearchTokens(entry: IndexedEntry, tokens: SearchToken[]): boolean {
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const useStem = tok.stem && tok.stem !== tok.latin && tok.stem.length >= 4;
    if (
      !entry.searchRaw.includes(tok.raw) &&
      !entry.searchLatin.includes(tok.latin) &&
      !(useStem && entry.searchLatin.includes(tok.stem))
    ) {
      return false;
    }
  }
  return true;
}

function computeSearchRank(entry: IndexedEntry, qLower: string): number {
  if (
    entry.group.parent_sku.toLowerCase() === qLower ||
    entry.group.default_slika_kod.toLowerCase() === qLower ||
    entry.sifrasLower.includes(qLower)
  ) {
    return 5;
  }
  for (let i = 0; i < entry.sifrasLower.length; i++) {
    if (entry.sifrasLower[i].startsWith(qLower)) return 4;
  }
  if (entry.parentNazivLower.includes(qLower)) return 3;
  if (entry.podPodLower.includes(qLower)) return 2;
  return 1;
}

export async function queryCatalogProducts(params: {
  kategorija?: string;
  podkategorija?: string;
  pod_podkategorija?: string;
  exclude_own?: boolean;
  q?: string;
  sort?: SortOption;
  page?: number;
  limit?: number;
}): Promise<ProductsResponse> {
  const catalog = await getLoadedCatalog();
  const kategorija = params.kategorija?.trim() || '';
  const podkategorija = params.podkategorija?.trim() || '';
  const podPodkategorija = params.pod_podkategorija?.trim() || '';
  const excludeOwn = Boolean(params.exclude_own) && !kategorija;
  const q = (params.q?.trim() || '').slice(0, 120);
  const tokens = q ? extractSearchTokens(q) : [];
  const qLower = q.toLowerCase();
  const sort = params.sort || '';
  const page = Math.max(1, params.page || 1);
  const limit = Math.min(60, Math.max(1, params.limit || 24));

  const matched: IndexedEntry[] = [];
  for (let i = 0; i < catalog.entries.length; i++) {
    const e = catalog.entries[i];
    if (kategorija && e.group.kategorija !== kategorija) continue;
    if (excludeOwn && e.group.kategorija === 'Наши производи') continue;
    if (podkategorija && e.group.podkategorija !== podkategorija) continue;
    if (podPodkategorija && e.group.pod_podkategorija !== podPodkategorija) {
      continue;
    }
    if (tokens.length > 0 && !matchesSearchTokens(e, tokens)) continue;
    matched.push(e);
  }

  if (sort === 'price_asc') {
    matched.sort((a, b) => {
      const aHas = a.group.min_price > 0 ? 0 : 1;
      const bHas = b.group.min_price > 0 ? 0 : 1;
      if (aHas !== bHas) return aHas - bHas;
      if (a.group.min_price !== b.group.min_price) {
        return a.group.min_price - b.group.min_price;
      }
      return a.firstId - b.firstId;
    });
  } else if (sort === 'price_desc') {
    matched.sort(
      (a, b) =>
        b.group.max_price - a.group.max_price || a.firstId - b.firstId
    );
  } else if (sort === 'name_asc') {
    matched.sort(
      (a, b) =>
        mkCollator.compare(a.group.parent_naziv, b.group.parent_naziv) ||
        a.firstId - b.firstId
    );
  } else if (qLower) {
    matched.sort(
      (a, b) =>
        computeSearchRank(b, qLower) - computeSearchRank(a, qLower) ||
        a.firstId - b.firstId
    );
  }

  const total = matched.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * limit;

  const items: GroupedProduct[] = matched
    .slice(offset, offset + limit)
    .map((entry) => {
      if (!qLower) return entry.group;
      const matchedVariant = entry.group.variants.find(
        (v) =>
          v.sifra.toLowerCase() === qLower ||
          v.sifra.toLowerCase().includes(qLower)
      );
      if (!matchedVariant || matchedVariant.sifra === entry.group.default_sifra) {
        return entry.group;
      }
      return {
        ...entry.group,
        default_sifra: matchedVariant.sifra,
        default_slika_kod: matchedVariant.slika_kod,
      };
    });

  return {
    items,
    total,
    page: safePage,
    totalPages,
  };
}

export async function queryCatalogSuggestions(
  q: string,
  limit = 8
): Promise<SearchSuggestionsResponse> {
  const trimmed = q.trim().slice(0, 120);
  if (!trimmed) {
    return { ok: true, query: '', total: 0, items: [] };
  }
  const tokens = extractSearchTokens(trimmed);
  if (tokens.length === 0) {
    return { ok: true, query: trimmed, total: 0, items: [] };
  }

  const catalog = await getLoadedCatalog();
  const qLower = trimmed.toLowerCase();
  const matched: Array<{ entry: IndexedEntry; rank: number }> = [];

  for (let i = 0; i < catalog.entries.length; i++) {
    const e = catalog.entries[i];
    if (!matchesSearchTokens(e, tokens)) continue;
    matched.push({ entry: e, rank: computeSearchRank(e, qLower) });
  }

  matched.sort((a, b) => b.rank - a.rank || a.entry.firstId - b.entry.firstId);

  const items: SearchSuggestionItem[] = matched
    .slice(0, Math.min(24, Math.max(1, limit)))
    .map(({ entry }) => {
      const g = entry.group;
      return {
        parent_sku: g.parent_sku,
        parent_naziv: g.parent_naziv,
        ima_varijanti: g.ima_varijanti,
        broj_varijanti: g.broj_varijanti,
        default_sifra: g.default_sifra,
        default_slika_kod: g.primary_slika_kod || g.default_slika_kod,
        ...(g.primary_custom_image_at
          ? { custom_image_at: g.primary_custom_image_at }
          : {}),
        min_price: g.min_price,
        max_price: g.max_price,
        kategorija: g.kategorija,
        podkategorija: g.podkategorija,
        pod_podkategorija: g.pod_podkategorija,
      };
    });

  return {
    ok: true,
    query: trimmed,
    total: matched.length,
    items,
  };
}

export async function queryAllStaticCategories(): Promise<CategoriesResponse> {
  const res = await fetch('/data/categories.json', { cache: 'default' });
  if (!res.ok) {
    return queryCatalogCategories();
  }
  return (await res.json()) as CategoriesResponse;
}

export async function queryCatalogCategories(): Promise<CategoriesResponse> {
  const catalog = await getLoadedCatalog();
  const mainMap = new Map<
    string,
    {
      article_count: number;
      sku_count: number;
      subs: Map<
        string,
        {
          article_count: number;
          sku_count: number;
          subSubs: Map<string, { article_count: number; sku_count: number }>;
        }
      >;
    }
  >();

  let totalArticles = 0;
  let totalSkus = 0;

  for (const entry of catalog.entries) {
    const g = entry.group;
    const skuCnt = g.variants.length;
    totalArticles += 1;
    totalSkus += skuCnt;

    let mainEntry = mainMap.get(g.kategorija);
    if (!mainEntry) {
      mainEntry = { article_count: 0, sku_count: 0, subs: new Map() };
      mainMap.set(g.kategorija, mainEntry);
    }
    mainEntry.article_count += 1;
    mainEntry.sku_count += skuCnt;

    let subEntry = mainEntry.subs.get(g.podkategorija);
    if (!subEntry) {
      subEntry = { article_count: 0, sku_count: 0, subSubs: new Map() };
      mainEntry.subs.set(g.podkategorija, subEntry);
    }
    subEntry.article_count += 1;
    subEntry.sku_count += skuCnt;

    const ss = subEntry.subSubs.get(g.pod_podkategorija) ?? {
      article_count: 0,
      sku_count: 0,
    };
    ss.article_count += 1;
    ss.sku_count += skuCnt;
    subEntry.subSubs.set(g.pod_podkategorija, ss);
  }

  const categories: MainCategoryNode[] = Array.from(mainMap.entries())
    .sort(
      (a, b) =>
        categoryOrderIndex(a[0]) - categoryOrderIndex(b[0]) ||
        b[1].article_count - a[1].article_count
    )
    .map(([name, mainEntry]) => ({
      name,
      article_count: mainEntry.article_count,
      sku_count: mainEntry.sku_count,
      count: mainEntry.article_count,
      children: Array.from(mainEntry.subs.entries())
        .sort(
          (a, b) =>
            b[1].article_count - a[1].article_count ||
            b[1].sku_count - a[1].sku_count ||
            a[0].localeCompare(b[0], 'mk')
        )
        .map(([subName, subEntry]) => ({
          name: subName,
          article_count: subEntry.article_count,
          sku_count: subEntry.sku_count,
          count: subEntry.article_count,
          children: Array.from(subEntry.subSubs.entries())
            .sort(
              (a, b) =>
                b[1].article_count - a[1].article_count ||
                b[1].sku_count - a[1].sku_count ||
                a[0].localeCompare(b[0], 'mk')
            )
            .map(([ssName, ssCounts]) => ({
              name: ssName,
              article_count: ssCounts.article_count,
              sku_count: ssCounts.sku_count,
              count: ssCounts.article_count,
            })),
        })),
    }));

  return {
    total_parent_articles: totalArticles,
    total_skus: totalSkus,
    total_products: totalArticles,
    categories,
  };
}

function buildFallbackOpisMk(
  naziv: string,
  kategorija: string,
  podkategorija: string,
  podPodkategorija: string,
  varijanta?: string
): string {
  const cleanName = naziv.replace(/\s+/g, ' ').trim();
  const dim = varijanta ? ` (${varijanta})` : '';
  if (kategorija === 'Наши производи') {
    return `${cleanName}${dim} — префабрикуван бетонски производ од сопствено производство на ВИВА ПРОМ, наменет за дворно уредување, оградување или градежни работи.`;
  }
  const catLabel = podPodkategorija || podkategorija || kategorija;
  return `${cleanName}${dim} од категоријата ${catLabel}. Квалитетен артикл наменет за домашна и професионална употреба.`;
}

export async function queryCatalogProductByParentSku(
  parentSku: string,
  signal?: AbortSignal
): Promise<{ ok: true; product: GroupedProduct }> {
  // 1. Try indexed live D1 endpoint first (reads only 1-5 rows by parent_sku index)
  try {
    const res = await fetch(
      `/api/products/${encodeURIComponent(parentSku)}`,
      { signal }
    );
    if (res.ok) {
      const data = (await res.json()) as { ok: true; product: GroupedProduct };
      if (data?.ok && data.product) return data;
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    // Fall through cleanly to zero-D1 static catalog
  }

  // 2. Zero-D1 fallback from cached static catalog
  const catalog = await getLoadedCatalog();
  const entry = catalog.byParentSku.get(parentSku) ?? catalog.bySifra.get(parentSku);
  if (!entry) {
    throw new Error('Артиклот не е пронајден.');
  }

  const g = entry.group;
  const variantsWithDesc: ProductVariant[] = g.variants.map((v) => ({
    ...v,
    opis_mk:
      v.opis_mk ||
      buildFallbackOpisMk(
        v.naziv_mk,
        g.kategorija,
        g.podkategorija,
        g.pod_podkategorija,
        v.varijanta_vrednost
      ),
  }));

  return {
    ok: true,
    product: {
      ...g,
      opis_mk: variantsWithDesc[0]?.opis_mk || g.opis_mk || '',
      variants: variantsWithDesc,
    },
  };
}
