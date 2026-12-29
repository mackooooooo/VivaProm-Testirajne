import type {
  AdminProductsResponse,
  ImageReviewFilter,
  ImageReviewItem,
  ImageReviewResponse,
  ImageReviewStatus,
  Product,
} from '../types/store';
import {
  loadAdminCatalogShards,
  type CatalogMetaResponse,
} from './catalogStore';

interface IndexedAdminRow {
  product: Product;
  sifraLower: string;
  slikaKodLower: string;
  searchRaw: string;
  searchLatin: string;
}

interface LoadedAdminCatalog {
  meta: CatalogMetaResponse;
  rows: IndexedAdminRow[];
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

let loadedAdminCatalogPromise: Promise<LoadedAdminCatalog> | null = null;
let loadedToken = '';

export function invalidateAdminCatalogCache(): void {
  loadedAdminCatalogPromise = null;
}

async function getLoadedAdminCatalog(
  token: string,
  onUnauthorized?: (msg: string) => never
): Promise<LoadedAdminCatalog> {
  if (loadedAdminCatalogPromise && loadedToken === token) {
    return loadedAdminCatalogPromise;
  }
  loadedToken = token;

  loadedAdminCatalogPromise = loadAdminCatalogShards(token, onUnauthorized)
    .then(({ meta, rows }) => {
      // Compute parent-level fallback_slika_kod and fallback_custom_image_at across siblings
      // Always pair fallback_slika_kod and fallback_custom_image_at from the SAME row.
      const parentGroups = new Map<
        string,
        {
          count: number;
          minId: number;
          minSlikaKod: string;
          customSlikaKod: string;
          customImgV: number;
        }
      >();

      for (const p of rows) {
        const ps = p.parent_sku || p.slika_kod;
        const iv = Number(p.img_v) || Number(p.custom_image_at) || 0;
        let pg = parentGroups.get(ps);
        if (!pg) {
          pg = {
            count: 1,
            minId: p.id,
            minSlikaKod: p.slika_kod,
            customSlikaKod: iv > 0 ? p.slika_kod : '',
            customImgV: iv,
          };
          parentGroups.set(ps, pg);
        } else {
          pg.count += 1;
          if (p.id < pg.minId) {
            pg.minId = p.id;
            pg.minSlikaKod = p.slika_kod;
          }
          if (iv > pg.customImgV) {
            pg.customImgV = iv;
            pg.customSlikaKod = p.slika_kod;
          }
        }
      }

      const indexed: IndexedAdminRow[] = new Array(rows.length);
      for (let i = 0; i < rows.length; i++) {
        const rawP = rows[i];
        const ps = rawP.parent_sku || rawP.slika_kod;
        const pg = parentGroups.get(ps);
        const ownImgV = Number(rawP.img_v) || Number(rawP.custom_image_at) || 0;
        const normalizedStatus = normalizeImageStatus(rawP.image_status);
        const suppressFallbackForRemovedImage =
          normalizedStatus === 'missing' && ownImgV === 0;
        const fallbackSlikaKod = suppressFallbackForRemovedImage
          ? undefined
          : pg && pg.customImgV > 0
            ? pg.customSlikaKod
            : pg?.minSlikaKod ?? rawP.slika_kod;
        const fallbackImgV =
          !suppressFallbackForRemovedImage && pg && pg.customImgV > 0
            ? pg.customImgV
            : 0;
        const p: Product = {
          ...rawP,
          parent_sku: ps,
          parent_naziv: rawP.parent_naziv || rawP.naziv_mk,
          broj_varijanti: pg?.count ?? rawP.broj_varijanti ?? 1,
          ima_varijanti: (pg?.count ?? 1) > 1 ? 1 : 0,
          ...(fallbackSlikaKod ? { fallback_slika_kod: fallbackSlikaKod } : {}),
          ...(ownImgV > 0
            ? { img_v: ownImgV, custom_image_at: String(ownImgV) }
            : {}),
          ...(fallbackImgV > 0
            ? { fallback_custom_image_at: String(fallbackImgV) }
            : {}),
          image_status: normalizedStatus,
        };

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

      indexed.sort((a, b) => b.product.id - a.product.id);

      return {
        meta,
        rows: indexed,
        loadedAt: Date.now(),
      };
    })
    .catch((err) => {
      loadedAdminCatalogPromise = null;
      throw err;
    });

  return loadedAdminCatalogPromise;
}

export async function queryAdminProducts(
  token: string,
  params: {
    q?: string;
    kategorija?: string;
    podkategorija?: string;
    pod_podkategorija?: string;
    status?: 'all' | 'active' | 'inactive' | 'flagged' | 'image_review';
    page?: number;
    limit?: number;
  },
  onUnauthorized?: (msg: string) => never
): Promise<AdminProductsResponse> {
  const catalog = await getLoadedAdminCatalog(token, onUnauthorized);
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

export async function queryAdminProductStats(
  token: string,
  onUnauthorized?: (msg: string) => never
): Promise<{
  totalArticles: number;
  totalSkus: number;
  activeSkus: number;
  flaggedCount: number;
  imageReviewCount: number;
  missingImagesCount: number;
  uncertainImagesCount: number;
  universalImagesCount: number;
  verifiedImagesCount: number;
}> {
  const catalog = await getLoadedAdminCatalog(token, onUnauthorized);
  const m = catalog.meta;
  return {
    totalArticles: m.totalArticles,
    totalSkus: m.totalSkus,
    activeSkus: m.activeSkus,
    flaggedCount: m.flaggedCount,
    imageReviewCount: m.imageReviewCount,
    missingImagesCount: m.missingImagesCount,
    uncertainImagesCount: m.uncertainImagesCount,
    universalImagesCount: m.universalImagesCount,
    verifiedImagesCount: m.verifiedImagesCount,
  };
}

export async function queryAdminImageReview(
  token: string,
  params: {
    filter?: ImageReviewFilter;
    q?: string;
    kategorija?: string;
    podkategorija?: string;
    page?: number;
    limit?: number;
  },
  onUnauthorized?: (msg: string) => never
): Promise<ImageReviewResponse> {
  const catalog = await getLoadedAdminCatalog(token, onUnauthorized);
  const filter: ImageReviewFilter = params.filter || 'all_unverified';
  const q = (params.q?.trim() || '').slice(0, 120);
  const tokens = q ? extractSearchTokens(q) : [];
  const kategorija = params.kategorija?.trim() || '';
  const podkategorija = params.podkategorija?.trim() || '';
  const page = Math.max(1, params.page || 1);
  const limit = Math.min(60, Math.max(1, params.limit || 24));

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
    const ps = p.parent_sku || p.slika_kod;
    const price = Number(p.prodcenad) || 0;
    const st = normalizeImageStatus(p.image_status);
    const customAt = p.custom_image_at || p.fallback_custom_image_at || '';

    let g = grouped.get(ps);
    if (!g) {
      g = {
        primary: p,
        minPosPrice: price > 0 ? price : Infinity,
        minRawPrice: price,
        maxPrice: price,
        count: 1,
        status: st,
        anyActive: p.aktiven === 1,
        customImageAt: customAt,
        searchRawParts: [r.searchRaw],
      };
      grouped.set(ps, g);
    } else {
      g.count += 1;
      if (p.id < g.primary.id) g.primary = p;
      if (price > 0 && price < g.minPosPrice) g.minPosPrice = price;
      if (price < g.minRawPrice) g.minRawPrice = price;
      if (price > g.maxPrice) g.maxPrice = price;
      if (STATUS_SORT_ORDER[st] < STATUS_SORT_ORDER[g.status]) g.status = st;
      if (p.aktiven === 1) g.anyActive = true;
      if (!g.customImageAt && customAt) g.customImageAt = customAt;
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
        parent_sku: g.primary.parent_sku || g.primary.slika_kod,
        parent_naziv: g.primary.parent_naziv || g.primary.naziv_mk,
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
