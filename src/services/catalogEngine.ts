import type {
  CategoriesResponse,
  GroupedProduct,
  ProductVariant,
  ProductsResponse,
  SearchSuggestionItem,
  SearchSuggestionsResponse,
  SortOption,
} from '../types/store';
import {
  loadPublicCatalogShards,
  type CatalogMetaResponse,
} from './catalogStore';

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

function categoryOrderIndex(name: string): number {
  const idx = MAIN_CATEGORY_ORDER.indexOf(name);
  return idx === -1 ? MAIN_CATEGORY_ORDER.length : idx;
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
  meta: CatalogMetaResponse;
  entries: IndexedEntry[];
  byParentSku: Map<string, IndexedEntry>;
  bySifra: Map<string, IndexedEntry>;
  loadedAt: number;
}

let loadedCatalogPromise: Promise<LoadedCatalog> | null = null;

export function invalidateCatalogCache(): void {
  loadedCatalogPromise = null;
}

function indexGroup(g: GroupedProduct): IndexedEntry {
  const normalizedVariants: ProductVariant[] = (g.variants || []).map((v) => {
    const iv = Number(v.img_v) || 0;
    const customAt = v.custom_image_at || (iv > 0 ? String(iv) : undefined);
    return customAt ? { ...v, img_v: iv || Number(customAt) || 0, custom_image_at: customAt } : v;
  });

  const pIv = Number(g.primary_img_v) || 0;
  const pCustomAt =
    g.primary_custom_image_at || (pIv > 0 ? String(pIv) : undefined);

  const normalizedGroup: GroupedProduct = {
    ...g,
    ...(pCustomAt
      ? {
          primary_img_v: pIv || Number(pCustomAt) || 0,
          primary_custom_image_at: pCustomAt,
        }
      : {}),
    variants: normalizedVariants,
  };

  const sifrasLower: string[] = [];
  const parts: string[] = [
    normalizedGroup.parent_sku,
    normalizedGroup.parent_naziv,
    normalizedGroup.kategorija,
    normalizedGroup.podkategorija,
    normalizedGroup.pod_podkategorija,
  ];
  let firstId = normalizedVariants[0]?.id ?? 0;
  for (const v of normalizedVariants) {
    if (v.id < firstId) firstId = v.id;
    sifrasLower.push(v.sifra.toLowerCase());
    parts.push(v.sifra);
    if (v.slika_kod !== v.sifra) parts.push(v.slika_kod);
    if (v.naziv_mk !== normalizedGroup.parent_naziv) parts.push(v.naziv_mk);
    if (v.varijanta_vrednost) parts.push(v.varijanta_vrednost);
  }
  const searchRaw = parts.join(' ').toLowerCase();
  const searchLatin = toSimpleLatin(searchRaw);

  return {
    group: normalizedGroup,
    kIdx: categoryOrderIndex(normalizedGroup.kategorija),
    firstId,
    parentNazivLower: normalizedGroup.parent_naziv.toLowerCase(),
    podPodLower: normalizedGroup.pod_podkategorija.toLowerCase(),
    searchRaw,
    searchLatin,
    sifrasLower,
  };
}

async function getLoadedCatalog(): Promise<LoadedCatalog> {
  if (loadedCatalogPromise) return loadedCatalogPromise;

  loadedCatalogPromise = loadPublicCatalogShards()
    .then(({ meta, groups }) => {
      const entries: IndexedEntry[] = new Array(groups.length);
      const byParentSku = new Map<string, IndexedEntry>();
      const bySifra = new Map<string, IndexedEntry>();

      for (let i = 0; i < groups.length; i++) {
        const entry = indexGroup(groups[i]);
        entries[i] = entry;
        byParentSku.set(entry.group.parent_sku, entry);
        for (const v of entry.group.variants) {
          if (!bySifra.has(v.sifra)) bySifra.set(v.sifra, entry);
        }
      }

      entries.sort((a, b) => a.kIdx - b.kIdx || a.firstId - b.firstId);

      return {
        meta,
        entries,
        byParentSku,
        bySifra,
        loadedAt: Date.now(),
      };
    })
    .catch((err) => {
      // Never cache a failed load — let Retry button cleanly re-attempt!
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
      const customAt =
        g.primary_custom_image_at ||
        g.variants[0]?.custom_image_at ||
        (g.primary_img_v && g.primary_img_v > 0
          ? String(g.primary_img_v)
          : undefined);
      return {
        parent_sku: g.parent_sku,
        parent_naziv: g.parent_naziv,
        ima_varijanti: g.ima_varijanti,
        broj_varijanti: g.broj_varijanti,
        default_sifra: g.default_sifra,
        default_slika_kod: g.primary_slika_kod || g.default_slika_kod,
        ...(g.variants[0]?.image_status
          ? { image_status: g.variants[0].image_status }
          : {}),
        ...(customAt ? { custom_image_at: customAt } : {}),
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
  return {
    total_parent_articles: catalog.meta.activeArticles,
    total_skus: catalog.meta.activeSkus,
    total_products: catalog.meta.activeArticles,
    categories: catalog.meta.categories ?? [],
  };
}

export async function queryCatalogProductByParentSku(
  parentSku: string,
  signal?: AbortSignal
): Promise<{ ok: true; product: GroupedProduct }> {
  // 1. Direct single-shard API endpoint (0 D1 reads, instant even before full catalog hydration!)
  try {
    const res = await fetch(
      `/api/products/${encodeURIComponent(parentSku)}`,
      { signal, cache: 'no-store' }
    );
    if (res.ok) {
      const data = (await res.json()) as { ok: true; product: GroupedProduct };
      if (data?.ok && data.product) return data;
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
  }

  // 2. Fallback to already-hydrated browser shards
  const catalog = await getLoadedCatalog();
  const entry = catalog.byParentSku.get(parentSku) ?? catalog.bySifra.get(parentSku);
  if (!entry) {
    throw new Error('Артиклот не е пронајден.');
  }

  return {
    ok: true,
    product: entry.group,
  };
}
