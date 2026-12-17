import type {
  AdminProductsResponse,
  ImageReviewFilter,
  ImageReviewItem,
  ImageReviewResponse,
  ImageReviewStatus,
  Product,
} from '../types/store';

type RawAdminRowTuple = [
  number, // 0: id
  string, // 1: parent_sku
  string, // 2: parent_naziv ("" if same as naziv_mk)
  string, // 3: sifra
  string, // 4: slika_kod ("" if same as sifra)
  string, // 5: naziv_mk
  number, // 6: prodcenad
  number, // 7: kIdx
  number, // 8: pIdx
  number, // 9: ppIdx
  number, // 10: aktiven (0 | 1)
  number, // 11: flagIdx
  number, // 12: imgStatusIdx
  string, // 13: varijanta_tip
  string, // 14: varijanta_vrednost
  string, // 15: opis_mk
];

interface RawAdminCatalogFile {
  v: number;
  k: string[];
  p: string[];
  pp: string[];
  st: ImageReviewStatus[];
  fl: string[];
  rows: RawAdminRowTuple[];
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

interface CatalogOverlayPayload {
  ok: boolean;
  defaultActive: boolean;
  overrides: ProductOverrideRow[];
  images: Record<string, string>;
  imageStatuses: Record<string, string>;
  degraded?: boolean;
}

interface IndexedAdminRow {
  product: Product;
  sifraLower: string;
  slikaKodLower: string;
  searchRaw: string;
  searchLatin: string;
}

interface LoadedAdminCatalog {
  rows: IndexedAdminRow[];
  defaultActive: boolean;
  degradedOverlay: boolean;
  loadedAt: number;
}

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

function extractSearchTokens(query: string): Array<{ raw: string; latin: string }> {
  return String(query || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6)
    .map((tok) => ({
      raw: tok.toLowerCase(),
      latin: toSimpleLatin(tok),
    }));
}

function normalizeImageStatus(val: string | undefined): ImageReviewStatus {
  if (
    val === 'verified' ||
    val === 'uncertain' ||
    val === 'universal' ||
    val === 'missing'
  ) {
    return val;
  }
  return 'uncertain';
}

const STATUS_SORT_ORDER: Record<ImageReviewStatus, number> = {
  missing: 0,
  uncertain: 1,
  universal: 2,
  verified: 3,
};

let rawAdminCatalogPromise: Promise<RawAdminCatalogFile> | null = null;
let loadedAdminCatalogPromise: Promise<LoadedAdminCatalog> | null = null;
let adminOverlayNonce = Date.now();

export function invalidateAdminCatalogCache(): void {
  loadedAdminCatalogPromise = null;
  adminOverlayNonce = Date.now();
}

function getRawAdminCatalog(): Promise<RawAdminCatalogFile> {
  if (!rawAdminCatalogPromise) {
    rawAdminCatalogPromise = fetch('/data/admin-catalog.json', { cache: 'default' })
      .then((res) => {
        if (!res.ok) throw new Error(`Admin catalog asset error (${res.status})`);
        return res.json() as Promise<RawAdminCatalogFile>;
      })
      .catch((err) => {
        rawAdminCatalogPromise = null;
        throw err;
      });
  }
  return rawAdminCatalogPromise;
}

const LAST_GOOD_ADMIN_OVERLAY_KEY = 'vivaprom_last_good_overlay_v1';

function readCachedAdminOverlay(): CatalogOverlayPayload | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(LAST_GOOD_ADMIN_OVERLAY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CatalogOverlayPayload>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      ok: true,
      defaultActive: parsed.defaultActive !== false,
      overrides: Array.isArray(parsed.overrides) ? parsed.overrides : [],
      images: parsed.images && typeof parsed.images === 'object' ? parsed.images : {},
      imageStatuses:
        parsed.imageStatuses && typeof parsed.imageStatuses === 'object'
          ? parsed.imageStatuses
          : {},
      degraded: true,
    };
  } catch {
    return null;
  }
}

async function fetchLiveAdminOverlay(): Promise<CatalogOverlayPayload> {
  try {
    const res = await fetch(`/api/catalog-overlay?t=${adminOverlayNonce}`, {
      cache: 'no-store',
    });
    if (!res.ok) {
      return (
        readCachedAdminOverlay() ?? {
          ok: true,
          defaultActive: true,
          overrides: [],
          images: {},
          imageStatuses: {},
          degraded: true,
        }
      );
    }
    const data = (await res.json()) as Partial<CatalogOverlayPayload>;
    const normalized: CatalogOverlayPayload = {
      ok: true,
      defaultActive: data?.defaultActive !== false,
      overrides: Array.isArray(data?.overrides) ? data.overrides : [],
      images: data?.images && typeof data.images === 'object' ? data.images : {},
      imageStatuses:
        data?.imageStatuses && typeof data.imageStatuses === 'object'
          ? data.imageStatuses
          : {},
      degraded: Boolean(data?.degraded),
    };

    if (normalized.degraded) {
      const prev = readCachedAdminOverlay();
      if (prev) {
        return {
          ok: true,
          defaultActive:
            normalized.overrides.length > 0
              ? normalized.defaultActive
              : prev.defaultActive,
          overrides:
            normalized.overrides.length > 0 ? normalized.overrides : prev.overrides,
          images: { ...prev.images, ...normalized.images },
          imageStatuses: { ...prev.imageStatuses, ...normalized.imageStatuses },
          degraded: true,
        };
      }
      return normalized;
    }

    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(
          LAST_GOOD_ADMIN_OVERLAY_KEY,
          JSON.stringify(normalized)
        );
      }
    } catch {
      // ignore storage errors
    }

    return normalized;
  } catch {
    return (
      readCachedAdminOverlay() ?? {
        ok: true,
        defaultActive: true,
        overrides: [],
        images: {},
        imageStatuses: {},
        degraded: true,
      }
    );
  }
}

async function getLoadedAdminCatalog(): Promise<LoadedAdminCatalog> {
  if (loadedAdminCatalogPromise) return loadedAdminCatalogPromise;

  loadedAdminCatalogPromise = Promise.all([
    getRawAdminCatalog(),
    fetchLiveAdminOverlay(),
  ])
    .then(([raw, overlay]) => {
      const overrideById = new Map<number, ProductOverrideRow>();
      for (const ov of overlay.overrides) {
        overrideById.set(Number(ov.id), ov);
      }

      const handledIds = new Set<number>();
      const products: Product[] = [];

      for (const tuple of raw.rows) {
        const [
          id,
          parentSku,
          parentNazivRaw,
          sifra,
          slikaKodRaw,
          nazivMk,
          prodcenad,
          kIdx,
          pIdx,
          ppIdx,
          baseAktiven,
          flagIdx,
          statusIdx,
          varijantaTip,
          varijantaVrednost,
          opisMk,
        ] = tuple;

        const ov = overrideById.get(id);
        if (ov) {
          handledIds.add(id);
          if (Number(ov.deleted) === 1) continue;

          const effSifra = ov.sifra || sifra;
          const effSlika = ov.slika_kod || slikaKodRaw || effSifra;
          const effNaziv = ov.naziv_mk || nazivMk;
          const effParentNaziv = ov.parent_naziv || parentNazivRaw || effNaziv;
          const effParentSku = ov.parent_sku || parentSku;

          products.push({
            id,
            parent_sku: effParentSku,
            parent_naziv: effParentNaziv,
            ima_varijanti: 0,
            broj_varijanti: 1,
            varijanta_tip: ov.varijanta_tip ?? varijantaTip,
            varijanta_vrednost: ov.varijanta_vrednost ?? varijantaVrednost,
            sifra: effSifra,
            slika_kod: effSlika,
            image_filename: `${effSlika}.webp`,
            naziv_mk: effNaziv,
            naz_mat_original: '',
            prodcenad: Number(ov.prodcenad) || 0,
            kategorija: ov.kategorija || raw.k[kIdx] || '',
            podkategorija: ov.podkategorija || raw.p[pIdx] || '',
            pod_podkategorija: ov.pod_podkategorija || raw.pp[ppIdx] || '',
            data_flag: raw.fl[flagIdx] || '',
            aktiven: Number(ov.aktiven) === 1 ? 1 : 0,
            opis_mk: ov.opis_mk !== undefined ? ov.opis_mk : opisMk,
            image_status: raw.st[statusIdx] || 'uncertain',
          });
          continue;
        }

        const effSlika = slikaKodRaw || sifra;
        const effParentNaziv = parentNazivRaw || nazivMk;
        const effAktiven = overlay.defaultActive ? baseAktiven : 0;

        products.push({
          id,
          parent_sku: parentSku,
          parent_naziv: effParentNaziv,
          ima_varijanti: 0,
          broj_varijanti: 1,
          varijanta_tip: varijantaTip,
          varijanta_vrednost: varijantaVrednost,
          sifra,
          slika_kod: effSlika,
          image_filename: `${effSlika}.webp`,
          naziv_mk: nazivMk,
          naz_mat_original: '',
          prodcenad: Number(prodcenad) || 0,
          kategorija: raw.k[kIdx] || '',
          podkategorija: raw.p[pIdx] || '',
          pod_podkategorija: raw.pp[ppIdx] || '',
          data_flag: raw.fl[flagIdx] || '',
          aktiven: effAktiven,
          opis_mk: opisMk,
          image_status: raw.st[statusIdx] || 'uncertain',
        });
      }

      // Append newly created products from overrides that are not in the static snapshot
      for (const ov of overlay.overrides) {
        const id = Number(ov.id);
        if (handledIds.has(id) || Number(ov.deleted) === 1) continue;
        if (!ov.sifra || !ov.parent_sku) continue;
        const effSlika = ov.slika_kod || ov.sifra;
        products.push({
          id,
          parent_sku: ov.parent_sku,
          parent_naziv: ov.parent_naziv || ov.naziv_mk,
          ima_varijanti: 0,
          broj_varijanti: 1,
          varijanta_tip: ov.varijanta_tip || '',
          varijanta_vrednost: ov.varijanta_vrednost || '',
          sifra: ov.sifra,
          slika_kod: effSlika,
          image_filename: `${effSlika}.webp`,
          naziv_mk: ov.naziv_mk,
          naz_mat_original: '',
          prodcenad: Number(ov.prodcenad) || 0,
          kategorija: ov.kategorija,
          podkategorija: ov.podkategorija,
          pod_podkategorija: ov.pod_podkategorija,
          data_flag: '',
          aktiven: Number(ov.aktiven) === 1 ? 1 : 0,
          opis_mk: ov.opis_mk || '',
          image_status: (overlay.images[effSlika] ? 'verified' : 'missing') as ImageReviewStatus,
        });
      }

      // Compute sibling metadata (broj_varijanti, fallback_slika_kod, custom_image_at, image_status)
      const parentGroups = new Map<
        string,
        { count: number; minId: number; primarySlikaKod: string; hasCustomImage: boolean }
      >();

      for (const p of products) {
        const customAt = overlay.images[p.slika_kod] || '';
        if (customAt) p.custom_image_at = customAt;

        let pg = parentGroups.get(p.parent_sku);
        if (!pg) {
          pg = {
            count: 1,
            minId: p.id,
            primarySlikaKod: p.slika_kod,
            hasCustomImage: Boolean(customAt),
          };
          parentGroups.set(p.parent_sku, pg);
        } else {
          pg.count += 1;
          if (p.id < pg.minId) {
            pg.minId = p.id;
            pg.primarySlikaKod = p.slika_kod;
          }
          if (customAt) pg.hasCustomImage = true;
        }
      }

      const indexed: IndexedAdminRow[] = new Array(products.length);
      for (let i = 0; i < products.length; i++) {
        const p = products[i];
        const pg = parentGroups.get(p.parent_sku);
        if (pg) {
          p.broj_varijanti = pg.count;
          p.ima_varijanti = pg.count > 1 ? 1 : 0;
          p.fallback_slika_kod = pg.primarySlikaKod;
          const fbCustom = overlay.images[pg.primarySlikaKod] || '';
          if (fbCustom) p.fallback_custom_image_at = fbCustom;
        }

        const explicitStatus = overlay.imageStatuses[p.parent_sku];
        if (explicitStatus) {
          p.image_status = normalizeImageStatus(explicitStatus);
        } else if (pg?.hasCustomImage || p.custom_image_at) {
          p.image_status = 'verified';
        }

        const rawSearch = [
          p.sifra,
          p.slika_kod,
          p.parent_sku,
          p.naziv_mk,
          p.parent_naziv,
          p.varijanta_vrednost || '',
          p.kategorija,
          p.podkategorija,
          p.pod_podkategorija,
        ]
          .join(' ')
          .toLowerCase();

        indexed[i] = {
          product: p,
          sifraLower: p.sifra.toLowerCase(),
          slikaKodLower: p.slika_kod.toLowerCase(),
          searchRaw: rawSearch,
          searchLatin: toSimpleLatin(rawSearch),
        };
      }

      // Default admin ordering: newest id DESC (matches GET /api/admin/products)
      indexed.sort((a, b) => b.product.id - a.product.id);

      return {
        rows: indexed,
        defaultActive: overlay.defaultActive,
        degradedOverlay: Boolean(overlay.degraded),
        loadedAt: Date.now(),
      };
    })
    .catch((err) => {
      loadedAdminCatalogPromise = null;
      throw err;
    });

  return loadedAdminCatalogPromise;
}

export async function queryAdminProducts(params: {
  q?: string;
  kategorija?: string;
  podkategorija?: string;
  pod_podkategorija?: string;
  status?: 'all' | 'active' | 'inactive' | 'flagged' | 'image_review';
  page?: number;
  limit?: number;
}): Promise<AdminProductsResponse> {
  const catalog = await getLoadedAdminCatalog();
  const q = (params.q?.trim() || '').slice(0, 120);
  const qLower = q.toLowerCase();
  const tokens = q ? extractSearchTokens(q) : [];
  const kategorija = params.kategorija?.trim() || '';
  const podkategorija = params.podkategorija?.trim() || '';
  const podPodkategorija = params.pod_podkategorija?.trim() || '';
  const status = params.status || 'all';
  const page = Math.max(1, params.page || 1);
  const limit = Math.min(100, Math.max(1, params.limit || 30));

  const matched: IndexedAdminRow[] = [];
  for (let i = 0; i < catalog.rows.length; i++) {
    const r = catalog.rows[i];
    const p = r.product;

    if (status === 'active' && p.aktiven !== 1) continue;
    if (status === 'inactive' && p.aktiven !== 0) continue;
    if (status === 'flagged' && !(p.data_flag && p.data_flag.trim())) continue;
    if (
      status === 'image_review' &&
      p.image_status !== 'missing' &&
      p.image_status !== 'uncertain' &&
      p.image_status !== 'universal'
    ) {
      continue;
    }

    if (kategorija && p.kategorija !== kategorija) continue;
    if (podkategorija && p.podkategorija !== podkategorija) continue;
    if (podPodkategorija && p.pod_podkategorija !== podPodkategorija) continue;

    if (tokens.length > 0) {
      let ok = true;
      for (let t = 0; t < tokens.length; t++) {
        const tok = tokens[t];
        if (!r.searchRaw.includes(tok.raw) && !r.searchLatin.includes(tok.latin)) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
    }

    matched.push(r);
  }

  if (qLower) {
    const rank = (r: IndexedAdminRow) => {
      if (r.sifraLower === qLower) return 0;
      if (r.slikaKodLower === qLower) return 1;
      if (r.sifraLower.startsWith(qLower)) return 2;
      return 3;
    };
    matched.sort((a, b) => rank(a) - rank(b) || b.product.id - a.product.id);
  }

  const total = matched.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * limit;

  return {
    ok: true,
    items: matched.slice(offset, offset + limit).map((r) => r.product),
    total,
    page: safePage,
    totalPages,
  };
}

export async function queryAdminProductStats(): Promise<{
  totalArticles: number;
  totalSkus: number;
  activeSkus: number;
  flaggedCount: number;
  imageReviewCount: number;
  missingImagesCount: number;
  uncertainImagesCount: number;
  universalImagesCount: number;
  verifiedImagesCount: number;
  degradedOverlay: boolean;
}> {
  const catalog = await getLoadedAdminCatalog();
  let activeSkus = 0;
  let flaggedCount = 0;

  const parentStatus = new Map<string, ImageReviewStatus>();
  for (let i = 0; i < catalog.rows.length; i++) {
    const p = catalog.rows[i].product;
    if (p.aktiven === 1) activeSkus += 1;
    if (p.data_flag && p.data_flag.trim()) flaggedCount += 1;

    const st = normalizeImageStatus(p.image_status);
    const prev = parentStatus.get(p.parent_sku);
    if (!prev || STATUS_SORT_ORDER[st] < STATUS_SORT_ORDER[prev]) {
      parentStatus.set(p.parent_sku, st);
    }
  }

  let missingImagesCount = 0;
  let uncertainImagesCount = 0;
  let universalImagesCount = 0;
  let verifiedImagesCount = 0;
  for (const st of parentStatus.values()) {
    if (st === 'missing') missingImagesCount += 1;
    else if (st === 'uncertain') uncertainImagesCount += 1;
    else if (st === 'universal') universalImagesCount += 1;
    else verifiedImagesCount += 1;
  }

  return {
    totalArticles: parentStatus.size,
    totalSkus: catalog.rows.length,
    activeSkus,
    flaggedCount,
    imageReviewCount:
      missingImagesCount + uncertainImagesCount + universalImagesCount,
    missingImagesCount,
    uncertainImagesCount,
    universalImagesCount,
    verifiedImagesCount,
    degradedOverlay: catalog.degradedOverlay,
  };
}

export async function queryAdminImageReview(params: {
  filter?: ImageReviewFilter;
  q?: string;
  kategorija?: string;
  podkategorija?: string;
  page?: number;
  limit?: number;
}): Promise<ImageReviewResponse> {
  const catalog = await getLoadedAdminCatalog();
  const filter: ImageReviewFilter = params.filter || 'all_unverified';
  const q = (params.q?.trim() || '').slice(0, 120);
  const tokens = q ? extractSearchTokens(q) : [];
  const kategorija = params.kategorija?.trim() || '';
  const podkategorija = params.podkategorija?.trim() || '';
  const page = Math.max(1, params.page || 1);
  const limit = Math.min(60, Math.max(1, params.limit || 24));

  // Group by parent_sku (primary row = lowest id, matching SQL)
  const grouped = new Map<
    string,
    {
      primary: Product;
      minPosPrice: number;
      minRawPrice: number;
      maxPrice: number;
      count: number;
      status: ImageReviewStatus;
      anyActive: boolean;
      customImageAt: string;
      searchRawParts: string[];
    }
  >();

  for (let i = 0; i < catalog.rows.length; i++) {
    const r = catalog.rows[i];
    const p = r.product;
    const price = Number(p.prodcenad) || 0;
    const st = normalizeImageStatus(p.image_status);

    let g = grouped.get(p.parent_sku);
    if (!g) {
      g = {
        primary: p,
        minPosPrice: price > 0 ? price : Infinity,
        minRawPrice: price,
        maxPrice: price,
        count: 1,
        status: st,
        anyActive: p.aktiven === 1,
        customImageAt: p.custom_image_at || p.fallback_custom_image_at || '',
        searchRawParts: [r.searchRaw],
      };
      grouped.set(p.parent_sku, g);
    } else {
      g.count += 1;
      if (p.id < g.primary.id) g.primary = p;
      if (price > 0 && price < g.minPosPrice) g.minPosPrice = price;
      if (price < g.minRawPrice) g.minRawPrice = price;
      if (price > g.maxPrice) g.maxPrice = price;
      if (STATUS_SORT_ORDER[st] < STATUS_SORT_ORDER[g.status]) g.status = st;
      if (p.aktiven === 1) g.anyActive = true;
      if (!g.customImageAt && p.custom_image_at) g.customImageAt = p.custom_image_at;
      g.searchRawParts.push(r.searchRaw);
    }
  }

  let missing = 0;
  let uncertain = 0;
  let universal = 0;
  let verified = 0;

  const filtered: Array<{
    item: ImageReviewItem;
    statusOrder: number;
    id: number;
  }> = [];

  for (const g of grouped.values()) {
    if (g.status === 'missing') missing += 1;
    else if (g.status === 'uncertain') uncertain += 1;
    else if (g.status === 'universal') universal += 1;
    else verified += 1;

    if (filter === 'all_unverified') {
      if (g.status === 'verified') continue;
    } else if (g.status !== filter) {
      continue;
    }

    if (kategorija && g.primary.kategorija !== kategorija) continue;
    if (podkategorija && g.primary.podkategorija !== podkategorija) continue;

    if (tokens.length > 0) {
      const combinedRaw = g.searchRawParts.join(' ');
      const combinedLat = toSimpleLatin(combinedRaw);
      let ok = true;
      for (let t = 0; t < tokens.length; t++) {
        const tok = tokens[t];
        if (!combinedRaw.includes(tok.raw) && !combinedLat.includes(tok.latin)) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
    }

    filtered.push({
      statusOrder: STATUS_SORT_ORDER[g.status],
      id: g.primary.id,
      item: {
        id: g.primary.id,
        parent_sku: g.primary.parent_sku,
        parent_naziv: g.primary.parent_naziv,
        sifra: g.primary.sifra,
        slika_kod: g.primary.slika_kod,
        image_filename: g.primary.image_filename,
        naziv_mk: g.primary.naziv_mk,
        prodcenad: g.primary.prodcenad,
        min_price: Number.isFinite(g.minPosPrice) ? g.minPosPrice : g.minRawPrice,
        max_price: g.maxPrice,
        broj_varijanti: g.count,
        kategorija: g.primary.kategorija,
        podkategorija: g.primary.podkategorija,
        pod_podkategorija: g.primary.pod_podkategorija,
        image_status: g.status,
        aktiven: g.anyActive ? 1 : 0,
        ...(g.customImageAt ? { custom_image_at: g.customImageAt } : {}),
      },
    });
  }

  filtered.sort((a, b) => a.statusOrder - b.statusOrder || a.id - b.id);

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * limit;

  return {
    ok: true,
    items: filtered.slice(offset, offset + limit).map((x) => x.item),
    total,
    page: safePage,
    totalPages,
    counts: {
      totalArticles: grouped.size,
      totalUnverified: missing + uncertain + universal,
      missing,
      uncertain,
      universal,
      verified,
    },
  };
}
