import {
  MAIN_CATEGORY_ORDER,
  sortVariantsNaturally,
  type Env,
  type GroupedProduct,
  type ProductRow,
  type ProductVariant,
} from './_shared/types';

export const SHARD_COUNT = 20;
export const ALL_SHARD_IDS: readonly string[] = Array.from(
  { length: SHARD_COUNT },
  (_, i) => String(i).padStart(2, '0')
);

export type ImageStatusType = 'verified' | 'uncertain' | 'universal' | 'missing';

export interface ShardSkuRecord {
  id: number;
  parent_sku: string;
  parent_naziv: string;
  ima_varijanti: number;
  broj_varijanti: number;
  varijanta_tip: string;
  varijanta_vrednost: string;
  sifra: string;
  slika_kod: string;
  image_filename: string;
  naziv_mk: string;
  naz_mat_original: string;
  prodcenad: number;
  kategorija: string;
  podkategorija: string;
  pod_podkategorija: string;
  opis_mk: string;
  data_flag: string;
  aktiven: number;
  image_status: ImageStatusType;
  img_v: number;
}

export interface CategoryLeafCount {
  name: string;
  article_count: number;
  sku_count: number;
  count: number;
}

export interface SubCategoryNode {
  name: string;
  article_count: number;
  sku_count: number;
  count: number;
  children: CategoryLeafCount[];
}

export interface MainCategoryNode {
  name: string;
  article_count: number;
  sku_count: number;
  count: number;
  children: SubCategoryNode[];
}

export interface ShardCategoryLeafSummary {
  articles: number;
  skus: number;
}

export interface ShardStatsSummary {
  totalArticles: number;
  totalSkus: number;
  activeArticles: number;
  activeSkus: number;
  flaggedCount: number;
  missingImages: number;
  uncertainImages: number;
  universalImages: number;
  verifiedImages: number;
  // kategorija -> podkategorija -> pod_podkategorija -> { articles, skus } (active only)
  activeCategories: Record<
    string,
    Record<string, Record<string, ShardCategoryLeafSummary>>
  >;
}

export interface CatalogMeta {
  version: number;
  shardVersions: Record<string, number>;
  publicShardVersions: Record<string, number>;
  publicShardCounts: Record<string, number>;
  activeArticles: number;
  activeSkus: number;
  totalArticles: number;
  totalSkus: number;
  flaggedCount: number;
  imageReviewCount: number;
  missingImagesCount: number;
  uncertainImagesCount: number;
  universalImagesCount: number;
  verifiedImagesCount: number;
  nextId: number;
  categories: MainCategoryNode[];
  shardStats?: Record<string, ShardStatsSummary>;
}

/**
 * Lookup index stored at `sifra_index.json` in R2/KV:
 * - `sifra` (exact & lowercase) -> 2-digit shardId
 * - `sk:${slika_kod}` -> 2-digit shardId
 * - `id:${id}` -> 2-digit shardId
 */
export type SifraShardIndex = Record<string, string>;

const STATUS_PRIORITY: Record<ImageStatusType, number> = {
  missing: 0,
  uncertain: 1,
  universal: 2,
  verified: 3,
};

/**
 * Deterministic 32-bit FNV-1a hash modulo 20 -> "00" .. "19".
 * All dimension variants sharing the same `parent_sku` always land in the exact same shard.
 */
export function getShardId(parentSku: string): string {
  const input = String(parentSku || '').trim();
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return String(hash % SHARD_COUNT).padStart(2, '0');
}

export function isValidShardId(id: string): boolean {
  return /^(0\d|1\d)$/.test(id);
}

export function hasCatalogStore(env: Env): boolean {
  return Boolean(env.DATA);
}

export function getCatalogStorageBackend(env: Env): 'r2' | 'none' {
  return env.DATA ? 'r2' : 'none';
}

export function normalizeImageStatus(val?: string): ImageStatusType {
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

// ---------------------------------------------------------------------------
// Low-level pure Cloudflare R2 storage helpers (`env.DATA` private bucket)
// ---------------------------------------------------------------------------

export async function readCatalogJson<T>(
  env: Env,
  key: string
): Promise<{ data: T; etag?: string } | null> {
  if (!env.DATA) return null;
  const obj = await env.DATA.get(key);
  if (!obj) return null;
  const text = await obj.text();
  return { data: JSON.parse(text) as T, etag: obj.etag };
}

export async function readCatalogRawText(
  env: Env,
  key: string,
  _versionHint?: string | null
): Promise<{ body: ReadableStream | string; etag?: string } | null> {
  if (!env.DATA) return null;
  const obj = await env.DATA.get(key);
  if (!obj) return null;
  return { body: obj.body, etag: obj.etag };
}

export async function writeCatalogJson(
  env: Env,
  key: string,
  value: unknown,
  options?: {
    etagMatches?: string;
  }
): Promise<boolean> {
  if (!env.DATA) {
    throw new Error('R2 складиштето (DATA) не е поврзано.');
  }
  const payload = JSON.stringify(value);
  const putOpts: R2PutOptions = {
    httpMetadata: { contentType: 'application/json; charset=utf-8' },
  };
  if (options?.etagMatches) {
    putOpts.onlyIf = { etagMatches: options.etagMatches };
  }
  const res = await env.DATA.put(key, payload, putOpts);
  return res !== null;
}

// ---------------------------------------------------------------------------
// Shard grouping & incremental meta/category aggregation (2-4ms CPU per edit!)
// ---------------------------------------------------------------------------

export function buildPublicShardGroups(rows: ShardSkuRecord[]): GroupedProduct[] {
  const activeRows = rows.filter((r) => Number(r.aktiven) === 1);
  if (activeRows.length === 0) return [];

  const buckets = new Map<string, ShardSkuRecord[]>();
  for (const r of activeRows) {
    const list = buckets.get(r.parent_sku);
    if (list) list.push(r);
    else buckets.set(r.parent_sku, [r]);
  }

  // Also track parent primary slika_kod / img_v across ALL rows in the shard so
  // activating a single variant still inherits its parent's uploaded photo if set!
  // Always pair primarySlikaKod and primaryImgV from the SAME row so fallback URLs never 404.
  const allParentPrimary = new Map<
    string,
    {
      minId: number;
      minSlikaKod: string;
      customSlikaKod: string;
      customImgV: number;
    }
  >();
  for (const r of rows) {
    const iv = Number(r.img_v) || 0;
    const cur = allParentPrimary.get(r.parent_sku);
    if (!cur) {
      allParentPrimary.set(r.parent_sku, {
        minId: r.id,
        minSlikaKod: r.slika_kod,
        customSlikaKod: iv > 0 ? r.slika_kod : '',
        customImgV: iv,
      });
    } else {
      if (r.id < cur.minId) {
        cur.minId = r.id;
        cur.minSlikaKod = r.slika_kod;
      }
      if (iv > cur.customImgV) {
        cur.customImgV = iv;
        cur.customSlikaKod = r.slika_kod;
      }
    }
  }

  const groups: Array<{ kIdx: number; firstId: number; group: GroupedProduct }> = [];

  for (const [parentSku, list] of buckets.entries()) {
    let first = list[0];
    for (let i = 1; i < list.length; i++) {
      if (list[i].id < first.id) first = list[i];
    }

    const parentMeta = allParentPrimary.get(parentSku);
    const primarySlikaKod =
      parentMeta && parentMeta.customImgV > 0
        ? parentMeta.customSlikaKod
        : parentMeta?.minSlikaKod || first.slika_kod;
    const primaryImgV =
      parentMeta && parentMeta.customImgV > 0 ? parentMeta.customImgV : 0;

    const variants: ProductVariant[] = sortVariantsNaturally(
      list.map((r) => {
        const iv = Number(r.img_v) || 0;
        return {
          id: r.id,
          sifra: r.sifra,
          slika_kod: r.slika_kod,
          image_filename: r.image_filename || `${r.slika_kod}.webp`,
          varijanta_vrednost: r.varijanta_vrednost || '',
          naziv_mk: r.naziv_mk,
          prodcenad: Number(r.prodcenad) || 0,
          ...(r.opis_mk ? { opis_mk: r.opis_mk } : {}),
          ...(iv > 0 ? { img_v: iv, custom_image_at: String(iv) } : {}),
        };
      })
    );

    const posPrices = variants.map((v) => v.prodcenad).filter((p) => p > 0);
    const allPrices = variants.map((v) => v.prodcenad);
    const minPrice =
      posPrices.length > 0
        ? Math.min(...posPrices)
        : allPrices.length > 0
          ? Math.min(...allPrices)
          : 0;
    const maxPrice = allPrices.length > 0 ? Math.max(...allPrices) : 0;

    const kIdxRaw = MAIN_CATEGORY_ORDER.indexOf(
      first.kategorija as (typeof MAIN_CATEGORY_ORDER)[number]
    );
    const kIdx = kIdxRaw === -1 ? MAIN_CATEGORY_ORDER.length : kIdxRaw;

    groups.push({
      kIdx,
      firstId: first.id,
      group: {
        parent_sku: parentSku,
        parent_naziv: first.parent_naziv || first.naziv_mk,
        ima_varijanti: variants.length > 1 ? 1 : 0,
        broj_varijanti: variants.length,
        varijanta_tip: first.varijanta_tip || '',
        min_price: minPrice,
        max_price: maxPrice,
        default_sifra: variants[0].sifra,
        default_slika_kod: variants[0].slika_kod,
        primary_slika_kod: primarySlikaKod,
        ...(primaryImgV > 0
          ? {
              primary_img_v: primaryImgV,
              primary_custom_image_at: String(primaryImgV),
            }
          : {}),
        kategorija: first.kategorija,
        podkategorija: first.podkategorija,
        pod_podkategorija: first.pod_podkategorija,
        ...(variants[0].opis_mk ? { opis_mk: variants[0].opis_mk } : {}),
        variants,
      },
    });
  }

  groups.sort((a, b) => a.kIdx - b.kIdx || a.firstId - b.firstId);
  return groups.map((g) => g.group);
}

export function computeShardStats(rows: ShardSkuRecord[]): ShardStatsSummary {
  const parentStatus = new Map<string, ImageStatusType>();
  const activeParents = new Set<string>();
  let activeSkus = 0;
  let flaggedCount = 0;

  // Active category counts per (k, p, pp) tracked by distinct parent_sku
  const catParents = new Map<
    string,
    Map<string, Map<string, { parents: Set<string>; skus: number }>>
  >();

  for (const r of rows) {
    const st = normalizeImageStatus(r.image_status);
    const prev = parentStatus.get(r.parent_sku);
    if (!prev || STATUS_PRIORITY[st] < STATUS_PRIORITY[prev]) {
      parentStatus.set(r.parent_sku, st);
    }

    if (r.data_flag && r.data_flag.trim()) flaggedCount += 1;

    if (Number(r.aktiven) === 1) {
      activeSkus += 1;
      activeParents.add(r.parent_sku);

      let pMap = catParents.get(r.kategorija);
      if (!pMap) {
        pMap = new Map();
        catParents.set(r.kategorija, pMap);
      }
      let ppMap = pMap.get(r.podkategorija);
      if (!ppMap) {
        ppMap = new Map();
        pMap.set(r.podkategorija, ppMap);
      }
      let leaf = ppMap.get(r.pod_podkategorija);
      if (!leaf) {
        leaf = { parents: new Set(), skus: 0 };
        ppMap.set(r.pod_podkategorija, leaf);
      }
      leaf.parents.add(r.parent_sku);
      leaf.skus += 1;
    }
  }

  let missingImages = 0;
  let uncertainImages = 0;
  let universalImages = 0;
  let verifiedImages = 0;
  for (const st of parentStatus.values()) {
    if (st === 'missing') missingImages += 1;
    else if (st === 'uncertain') uncertainImages += 1;
    else if (st === 'universal') universalImages += 1;
    else verifiedImages += 1;
  }

  const activeCategories: ShardStatsSummary['activeCategories'] = {};
  for (const [k, pMap] of catParents.entries()) {
    activeCategories[k] = {};
    for (const [p, ppMap] of pMap.entries()) {
      activeCategories[k][p] = {};
      for (const [pp, leaf] of ppMap.entries()) {
        activeCategories[k][p][pp] = {
          articles: leaf.parents.size,
          skus: leaf.skus,
        };
      }
    }
  }

  return {
    totalArticles: parentStatus.size,
    totalSkus: rows.length,
    activeArticles: activeParents.size,
    activeSkus,
    flaggedCount,
    missingImages,
    uncertainImages,
    universalImages,
    verifiedImages,
    activeCategories,
  };
}

export function rebuildCatalogMetaFromShardStats(
  prevMeta: CatalogMeta,
  updatedShardStats: Record<string, ShardStatsSummary>
): CatalogMeta {
  let totalArticles = 0;
  let totalSkus = 0;
  let activeArticles = 0;
  let activeSkus = 0;
  let flaggedCount = 0;
  let missingImagesCount = 0;
  let uncertainImagesCount = 0;
  let universalImagesCount = 0;
  let verifiedImagesCount = 0;

  const publicShardCounts: Record<string, number> = {
    ...(prevMeta.publicShardCounts || {}),
  };

  // Merge activeCategories across all 20 shards (parent_sku is partitioned cleanly by shard,
  // so distinct article counts sum exactly without double-counting!)
  const mergedTree = new Map<
    string,
    Map<string, Map<string, { articles: number; skus: number }>>
  >();

  for (const shardId of ALL_SHARD_IDS) {
    const st = updatedShardStats[shardId];
    if (!st) {
      publicShardCounts[shardId] = 0;
      continue;
    }
    totalArticles += st.totalArticles;
    totalSkus += st.totalSkus;
    activeArticles += st.activeArticles;
    activeSkus += st.activeSkus;
    flaggedCount += st.flaggedCount;
    missingImagesCount += st.missingImages;
    uncertainImagesCount += st.uncertainImages;
    universalImagesCount += st.universalImages;
    verifiedImagesCount += st.verifiedImages;
    publicShardCounts[shardId] = st.activeArticles;

    for (const [k, pObj] of Object.entries(st.activeCategories || {})) {
      let pMap = mergedTree.get(k);
      if (!pMap) {
        pMap = new Map();
        mergedTree.set(k, pMap);
      }
      for (const [p, ppObj] of Object.entries(pObj)) {
        let ppMap = pMap.get(p);
        if (!ppMap) {
          ppMap = new Map();
          pMap.set(p, ppMap);
        }
        for (const [pp, counts] of Object.entries(ppObj)) {
          const cur = ppMap.get(pp) || { articles: 0, skus: 0 };
          cur.articles += counts.articles;
          cur.skus += counts.skus;
          ppMap.set(pp, cur);
        }
      }
    }
  }

  const orderedMains = [
    ...MAIN_CATEGORY_ORDER.filter((k) => mergedTree.has(k)),
    ...Array.from(mergedTree.keys())
      .filter(
        (k) =>
          !(MAIN_CATEGORY_ORDER as readonly string[]).includes(k)
      )
      .sort((a, b) => a.localeCompare(b, 'mk')),
  ];

  const categories: MainCategoryNode[] = orderedMains.map((mainName) => {
    const pMap = mergedTree.get(mainName)!;
    let mainArticles = 0;
    let mainSkus = 0;

    const children: SubCategoryNode[] = Array.from(pMap.entries())
      .map(([subName, ppMap]) => {
        let subArticles = 0;
        let subSkus = 0;
        const subChildren: CategoryLeafCount[] = Array.from(ppMap.entries())
          .map(([ppName, counts]) => {
            subArticles += counts.articles;
            subSkus += counts.skus;
            return {
              name: ppName,
              article_count: counts.articles,
              sku_count: counts.skus,
              count: counts.articles,
            };
          })
          .sort(
            (a, b) =>
              b.article_count - a.article_count ||
              a.name.localeCompare(b.name, 'mk')
          );

        mainArticles += subArticles;
        mainSkus += subSkus;
        return {
          name: subName,
          article_count: subArticles,
          sku_count: subSkus,
          count: subArticles,
          children: subChildren,
        };
      })
      .sort(
        (a, b) =>
          b.article_count - a.article_count ||
          a.name.localeCompare(b.name, 'mk')
      );

    return {
      name: mainName,
      article_count: mainArticles,
      sku_count: mainSkus,
      count: mainArticles,
      children,
    };
  });

  return {
    ...prevMeta,
    version: Date.now(),
    publicShardCounts,
    activeArticles,
    activeSkus,
    totalArticles,
    totalSkus,
    flaggedCount,
    imageReviewCount:
      missingImagesCount + uncertainImagesCount + universalImagesCount,
    missingImagesCount,
    uncertainImagesCount,
    universalImagesCount,
    verifiedImagesCount,
    categories,
    shardStats: updatedShardStats,
  };
}

export function stripInternalMetaFields(
  meta: CatalogMeta
): Omit<CatalogMeta, 'shardStats'> {
  const { shardStats: _omit, ...publicMeta } = meta;
  return publicMeta;
}

// ---------------------------------------------------------------------------
// High-level atomic shard mutation with R2 optimistic concurrency retries
// ---------------------------------------------------------------------------

export function recalcParentVariantsInShard(
  rows: ShardSkuRecord[],
  parentSku: string
): void {
  const siblings = rows.filter((r) => r.parent_sku === parentSku);
  const count = siblings.length;
  const hasMulti = count > 1 ? 1 : 0;
  for (const s of siblings) {
    s.broj_varijanti = count;
    s.ima_varijanti = hasMulti;
  }
}

export function shardRecordToProductRow(
  r: ShardSkuRecord,
  allShardRows?: ShardSkuRecord[]
): ProductRow {
  let primarySlikaKod = r.slika_kod;
  let primaryImgV = Number(r.img_v) || 0;

  if (allShardRows) {
    let minId = r.id;
    for (const sib of allShardRows) {
      if (sib.parent_sku !== r.parent_sku) continue;
      if (sib.id < minId) {
        minId = sib.id;
        primarySlikaKod = sib.slika_kod;
      }
      if (!primaryImgV && Number(sib.img_v) > 0) {
        primaryImgV = Number(sib.img_v);
      }
    }
  }

  const ownImgV = Number(r.img_v) || 0;
  return {
    id: r.id,
    parent_sku: r.parent_sku,
    parent_naziv: r.parent_naziv,
    ima_varijanti: r.ima_varijanti,
    broj_varijanti: r.broj_varijanti,
    varijanta_tip: r.varijanta_tip,
    varijanta_vrednost: r.varijanta_vrednost,
    sifra: r.sifra,
    slika_kod: r.slika_kod,
    image_filename: r.image_filename || `${r.slika_kod}.webp`,
    naziv_mk: r.naziv_mk,
    naz_mat_original: r.naz_mat_original || '',
    prodcenad: Number(r.prodcenad) || 0,
    kategorija: r.kategorija,
    podkategorija: r.podkategorija,
    pod_podkategorija: r.pod_podkategorija,
    data_flag: r.data_flag || '',
    aktiven: Number(r.aktiven) === 1 ? 1 : 0,
    opis_mk: r.opis_mk || '',
    image_status: normalizeImageStatus(r.image_status),
    ...(ownImgV > 0 ? { img_v: ownImgV, custom_image_at: String(ownImgV) } : {}),
    fallback_slika_kod: primarySlikaKod,
    ...(primaryImgV > 0 ? { fallback_custom_image_at: String(primaryImgV) } : {}),
  };
}

export async function mutateShardWithRetry<TResult>(
  env: Env,
  shardId: string,
  mutator: (rows: ShardSkuRecord[]) => {
    changed: boolean;
    result: TResult;
    indexUpdates?: {
      set?: Record<string, string>;
      remove?: string[];
    };
  }
): Promise<{ result: TResult; meta: CatalogMeta | null }> {
  const shardKey = `shards/${shardId}.json`;
  const publicShardKey = `public_shards/${shardId}.json`;

  for (let attempt = 0; attempt < 3; attempt++) {
    const preMetaRes = await readCatalogJson<CatalogMeta>(env, 'catalog_meta.json');
    const prevShardVer = Number(preMetaRes?.data?.shardVersions?.[shardId] ?? 0);

    const loaded = await readCatalogJson<ShardSkuRecord[]>(env, shardKey);
    const rows = loaded ? [...loaded.data] : [];
    const { changed, result, indexUpdates } = mutator(rows);

    if (!changed) {
      return { result, meta: preMetaRes?.data ?? null };
    }

    const nextShardVer = Math.max(Date.now(), prevShardVer + 1);
    const ok = await writeCatalogJson(env, shardKey, rows, {
      etagMatches: loaded?.etag,
    });

    if (!ok) {
      // R2 ETag conflict — retry cleanly with latest shard contents
      continue;
    }

    // Rebuild ONLY this shard's public active groups + stats
    const publicGroups = buildPublicShardGroups(rows);
    await writeCatalogJson(env, publicShardKey, publicGroups);

    // Update sifra_index.json ONLY if a sifra / slika_kod / id was added, renamed, or deleted
    if (
      indexUpdates &&
      ((indexUpdates.set && Object.keys(indexUpdates.set).length > 0) ||
        (indexUpdates.remove && indexUpdates.remove.length > 0))
    ) {
      for (let idxTry = 0; idxTry < 3; idxTry++) {
        const idxRes = await readCatalogJson<SifraShardIndex>(
          env,
          'sifra_index.json'
        );
        const index: SifraShardIndex = idxRes ? { ...idxRes.data } : {};
        for (const delKey of indexUpdates.remove ?? []) {
          delete index[delKey];
        }
        for (const [k, v] of Object.entries(indexUpdates.set ?? {})) {
          index[k] = v;
        }
        const saved = await writeCatalogJson(env, 'sifra_index.json', index, {
          etagMatches: idxRes?.etag,
        });
        if (saved) break;
      }
    }

    // Incrementally update catalog_meta.json with R2 ETag retry (recomputes ONLY this shard's stats!)
    let nextMeta: CatalogMeta | null = null;
    for (let metaTry = 0; metaTry < 3; metaTry++) {
      const metaRes =
        (await readCatalogJson<CatalogMeta>(env, 'catalog_meta.json')) || preMetaRes;
      if (!metaRes?.data) break;
      const prevMeta = metaRes.data;
      const nextShardStats: Record<string, ShardStatsSummary> = {
        ...(prevMeta.shardStats || {}),
        [shardId]: computeShardStats(rows),
      };
      nextMeta = rebuildCatalogMetaFromShardStats(prevMeta, nextShardStats);
      nextMeta.version = Math.max(nextShardVer, (prevMeta.version || 0) + 1);
      nextMeta.shardVersions = {
        ...(prevMeta.shardVersions || {}),
        [shardId]: nextShardVer,
      };
      nextMeta.publicShardVersions = {
        ...(prevMeta.publicShardVersions || {}),
        [shardId]: nextShardVer,
      };
      const saved = await writeCatalogJson(env, 'catalog_meta.json', nextMeta, {
        etagMatches: metaRes.etag,
      });
      if (saved) break;
    }

    return { result, meta: nextMeta };
  }

  throw new Error(
    'Конфликт при истовремено зачувување на податоците. Обидете се повторно.'
  );
}

/**
 * Resolves a numeric ID, exact `sifra`, or `slika_kod` to its 2-digit shard ID in O(1).
 * Pass mode='slika_kod' when looking up by slika_kod/sifra (e.g. image upload) so numeric
 * product codes like "4840" never collide with another row's numeric database `id`.
 */
export async function resolveShardForIdentifier(
  env: Env,
  identifier: string,
  mode: 'auto' | 'slika_kod' | 'id' = 'auto'
): Promise<{ shardId: string; index: SifraShardIndex } | null> {
  const idxRes = await readCatalogJson<SifraShardIndex>(env, 'sifra_index.json');
  if (!idxRes?.data) return null;
  const idx = idxRes.data;
  const trimmed = identifier.trim();

  const candidates =
    mode === 'slika_kod'
      ? [`sk:${trimmed}`, trimmed, trimmed.toLowerCase()]
      : mode === 'id'
        ? [`id:${trimmed}`]
        : [`id:${trimmed}`, `sk:${trimmed}`, trimmed, trimmed.toLowerCase()];

  for (const c of candidates) {
    const sid = idx[c];
    if (sid && isValidShardId(sid)) {
      return { shardId: sid, index: idx };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Pure R2 binary image storage helper (`env.IMAGES` public bucket)
// ---------------------------------------------------------------------------

export async function putUploadedProductImage(
  env: Env,
  slikaKod: string,
  bytes: Uint8Array,
  mimeType: string,
  _imgV: number
): Promise<'r2' | null> {
  if (!env.IMAGES) return null;
  const key = `${slikaKod}.webp`;
  await env.IMAGES.put(key, bytes, {
    httpMetadata: {
      contentType: mimeType,
      cacheControl: 'public, max-age=31536000, immutable',
    },
  });
  return 'r2';
}

export async function getUploadedProductImage(
  env: Env,
  slikaKod: string,
  versionParam?: string | null
): Promise<{
  body: ReadableStream | ArrayBuffer;
  contentType: string;
  etag: string;
} | null> {
  if (!env.IMAGES) return null;
  const key = `${slikaKod}.webp`;
  const obj = await env.IMAGES.get(key);
  if (!obj) return null;
  return {
    body: obj.body,
    contentType: obj.httpMetadata?.contentType || 'image/webp',
    etag: obj.httpEtag || `W/"${slikaKod}-${versionParam || '1'}"`,
  };
}

export async function deleteUploadedProductImage(
  env: Env,
  slikaKod: string,
  _imgV?: number
): Promise<void> {
  if (!env.IMAGES) return;
  await env.IMAGES.delete(`${slikaKod}.webp`).catch(() => null);
}

// ---------------------------------------------------------------------------
// Pure R2 Orders, Inquiries & Blocked Contacts storage (`env.DATA` private bucket)
// ---------------------------------------------------------------------------

export interface R2OrderRecord {
  id: string;
  customer_name: string;
  customer_email: string;
  phone: string;
  address: string;
  note: string;
  delivery_method?: string;
  payment_method?: string;
  items_json: string;
  items: Array<{
    sifra: string;
    naziv_mk: string;
    varijanta_vrednost?: string;
    qty: number;
    prodcenad: number;
  }>;
  total_mkd: number;
  status: string;
  created_at: string;
}

export interface R2InquiryRecord {
  id: string;
  reference: string;
  customer_name: string;
  phone: string;
  email: string;
  delivery_place: string;
  materials_list: string;
  photo_key: string;
  has_photo: boolean;
  photo_url: string;
  status: string;
  created_at: string;
}

export interface BlockedContactRecord {
  id: string;
  phone: string;
  email: string;
  ip: string;
  reason: string;
  created_at: string;
}

const ORDERS_INDEX_KEY = 'orders/index.json';
const ORDERS_ITEMS_PREFIX = 'orders/items/';
const INQUIRIES_INDEX_KEY = 'inquiries/index.json';
const INQUIRIES_ITEMS_PREFIX = 'inquiries/items/';
const BLOCKED_CONTACTS_KEY = 'security/blocked_contacts.json';

function randomBase32(length: number): string {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function generateSortableOrderId(now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `VP-${y}${m}${d}-${randomBase32(6)}`;
}

export function generateSortableInquiryId(now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `INQ-${y}${m}${d}-${randomBase32(6)}`;
}

export function sortByNewestCreatedAt<T extends { created_at?: string; id: string }>(
  list: T[]
): T[] {
  return [...list].sort((a, b) => {
    const cmp = String(b.created_at || '').localeCompare(String(a.created_at || ''));
    if (cmp !== 0) return cmp;
    return String(b.id).localeCompare(String(a.id));
  });
}

export async function rebuildOrdersIndexFromItems(env: Env): Promise<R2OrderRecord[]> {
  if (!env.DATA) return [];
  const listed = await env.DATA.list({ prefix: ORDERS_ITEMS_PREFIX, limit: 500 });
  const records: R2OrderRecord[] = [];
  for (const obj of listed.objects) {
    if (!obj.key.endsWith('.json')) continue;
    const item = await readCatalogJson<R2OrderRecord>(env, obj.key).catch(() => null);
    if (item?.data && item.data.id) {
      records.push(item.data);
    }
  }
  const sorted = sortByNewestCreatedAt(records).slice(0, 500);
  await writeCatalogJson(env, ORDERS_INDEX_KEY, sorted).catch(() => null);
  return sorted;
}

export async function listR2Orders(env: Env): Promise<R2OrderRecord[]> {
  if (!env.DATA) return [];
  const idx = await readCatalogJson<R2OrderRecord[]>(env, ORDERS_INDEX_KEY);
  if (idx && Array.isArray(idx.data)) {
    return sortByNewestCreatedAt(idx.data);
  }
  return rebuildOrdersIndexFromItems(env);
}

export async function getR2Order(
  env: Env,
  orderId: string
): Promise<R2OrderRecord | null> {
  if (!env.DATA) return null;
  const res = await readCatalogJson<R2OrderRecord>(
    env,
    `${ORDERS_ITEMS_PREFIX}${orderId}.json`
  );
  return res?.data ?? null;
}

export async function createR2Order(
  env: Env,
  order: R2OrderRecord
): Promise<void> {
  if (!env.DATA) {
    throw new Error('R2 складиштето (DATA) не е поврзано.');
  }
  // 1. Write full immutable order item document first
  await writeCatalogJson(env, `${ORDERS_ITEMS_PREFIX}${order.id}.json`, order);

  // 2. Append summary entry to orders/index.json using R2 ETag optimistic concurrency (3 retries)
  for (let attempt = 0; attempt < 3; attempt++) {
    const idx = await readCatalogJson<R2OrderRecord[]>(env, ORDERS_INDEX_KEY);
    const current = Array.isArray(idx?.data) ? [...idx.data] : [];
    const next = sortByNewestCreatedAt([
      order,
      ...current.filter((o) => String(o.id) !== String(order.id)),
    ]).slice(0, 500);
    const ok = await writeCatalogJson(env, ORDERS_INDEX_KEY, next, {
      etagMatches: idx?.etag,
    });
    if (ok) return;
  }
  throw new Error('Конфликт при зачувување на нарачката. Обидете се повторно.');
}

export async function updateR2OrderStatus(
  env: Env,
  orderId: string,
  status: string
): Promise<R2OrderRecord | null> {
  if (!env.DATA) return null;
  const itemKey = `${ORDERS_ITEMS_PREFIX}${orderId}.json`;
  const existing = await readCatalogJson<R2OrderRecord>(env, itemKey);
  if (!existing?.data) return null;

  const updated: R2OrderRecord = { ...existing.data, status };
  await writeCatalogJson(env, itemKey, updated);

  for (let attempt = 0; attempt < 3; attempt++) {
    const idx = await readCatalogJson<R2OrderRecord[]>(env, ORDERS_INDEX_KEY);
    const list = Array.isArray(idx?.data) ? [...idx.data] : [];
    let found = false;
    const next = list.map((o) => {
      if (String(o.id) === String(orderId)) {
        found = true;
        return { ...o, status };
      }
      return o;
    });
    if (!found) next.unshift(updated);
    const ok = await writeCatalogJson(
      env,
      ORDERS_INDEX_KEY,
      sortByNewestCreatedAt(next).slice(0, 500),
      { etagMatches: idx?.etag }
    );
    if (ok) break;
  }

  return updated;
}

export async function deleteR2Order(
  env: Env,
  orderId: string
): Promise<boolean> {
  if (!env.DATA) return false;
  const itemKey = `${ORDERS_ITEMS_PREFIX}${orderId}.json`;
  const existing = await env.DATA.head(itemKey);

  let existedInIndex = false;
  for (let attempt = 0; attempt < 3; attempt++) {
    const idx = await readCatalogJson<R2OrderRecord[]>(env, ORDERS_INDEX_KEY);
    const list = Array.isArray(idx?.data) ? idx.data : [];
    const next = list.filter((o) => String(o.id) !== String(orderId));
    if (next.length !== list.length) {
      existedInIndex = true;
      const ok = await writeCatalogJson(env, ORDERS_INDEX_KEY, next, {
        etagMatches: idx?.etag,
      });
      if (ok) break;
    } else {
      break;
    }
  }

  if (existing) {
    await env.DATA.delete(itemKey);
    return true;
  }
  return existedInIndex;
}

export async function rebuildInquiriesIndexFromItems(
  env: Env
): Promise<R2InquiryRecord[]> {
  if (!env.DATA) return [];
  const listed = await env.DATA.list({ prefix: INQUIRIES_ITEMS_PREFIX, limit: 500 });
  const records: R2InquiryRecord[] = [];
  for (const obj of listed.objects) {
    if (!obj.key.endsWith('.json')) continue;
    const item = await readCatalogJson<R2InquiryRecord>(env, obj.key).catch(() => null);
    if (item?.data && item.data.id) records.push(item.data);
  }
  const sorted = sortByNewestCreatedAt(records).slice(0, 500);
  await writeCatalogJson(env, INQUIRIES_INDEX_KEY, sorted).catch(() => null);
  return sorted;
}

export async function listR2Inquiries(env: Env): Promise<R2InquiryRecord[]> {
  if (!env.DATA) return [];
  const idx = await readCatalogJson<R2InquiryRecord[]>(env, INQUIRIES_INDEX_KEY);
  if (idx && Array.isArray(idx.data)) {
    return sortByNewestCreatedAt(idx.data);
  }
  return rebuildInquiriesIndexFromItems(env);
}

export async function getR2Inquiry(
  env: Env,
  inquiryId: string
): Promise<R2InquiryRecord | null> {
  if (!env.DATA) return null;
  const res = await readCatalogJson<R2InquiryRecord>(
    env,
    `${INQUIRIES_ITEMS_PREFIX}${inquiryId}.json`
  );
  return res?.data ?? null;
}

export async function createR2Inquiry(
  env: Env,
  inquiry: R2InquiryRecord
): Promise<void> {
  if (!env.DATA) {
    throw new Error('R2 складиштето (DATA) не е поврзано.');
  }
  await writeCatalogJson(env, `${INQUIRIES_ITEMS_PREFIX}${inquiry.id}.json`, inquiry);
  for (let attempt = 0; attempt < 3; attempt++) {
    const idx = await readCatalogJson<R2InquiryRecord[]>(env, INQUIRIES_INDEX_KEY);
    const current = Array.isArray(idx?.data) ? [...idx.data] : [];
    const next = sortByNewestCreatedAt([
      inquiry,
      ...current.filter((q) => String(q.id) !== String(inquiry.id)),
    ]).slice(0, 500);
    const ok = await writeCatalogJson(env, INQUIRIES_INDEX_KEY, next, {
      etagMatches: idx?.etag,
    });
    if (ok) return;
  }
  throw new Error('Конфликт при зачувување на барањето за понуда.');
}

export async function updateR2InquiryStatus(
  env: Env,
  inquiryId: string,
  status: string
): Promise<R2InquiryRecord | null> {
  if (!env.DATA) return null;
  const itemKey = `${INQUIRIES_ITEMS_PREFIX}${inquiryId}.json`;
  const existing = await readCatalogJson<R2InquiryRecord>(env, itemKey);
  if (!existing?.data) return null;

  const updated: R2InquiryRecord = { ...existing.data, status };
  await writeCatalogJson(env, itemKey, updated);

  for (let attempt = 0; attempt < 3; attempt++) {
    const idx = await readCatalogJson<R2InquiryRecord[]>(env, INQUIRIES_INDEX_KEY);
    const list = Array.isArray(idx?.data) ? [...idx.data] : [];
    let found = false;
    const next = list.map((q) => {
      if (String(q.id) === String(inquiryId)) {
        found = true;
        return { ...q, status };
      }
      return q;
    });
    if (!found) next.unshift(updated);
    const ok = await writeCatalogJson(
      env,
      INQUIRIES_INDEX_KEY,
      sortByNewestCreatedAt(next).slice(0, 500),
      { etagMatches: idx?.etag }
    );
    if (ok) break;
  }

  return updated;
}

export async function deleteR2Inquiry(
  env: Env,
  inquiryId: string
): Promise<R2InquiryRecord | null> {
  if (!env.DATA) return null;
  const itemKey = `${INQUIRIES_ITEMS_PREFIX}${inquiryId}.json`;
  const existing = await readCatalogJson<R2InquiryRecord>(env, itemKey);

  for (let attempt = 0; attempt < 3; attempt++) {
    const idx = await readCatalogJson<R2InquiryRecord[]>(env, INQUIRIES_INDEX_KEY);
    const list = Array.isArray(idx?.data) ? idx.data : [];
    const next = list.filter((q) => String(q.id) !== String(inquiryId));
    if (next.length !== list.length) {
      const ok = await writeCatalogJson(env, INQUIRIES_INDEX_KEY, next, {
        etagMatches: idx?.etag,
      });
      if (ok) break;
    } else {
      break;
    }
  }

  if (existing?.data) {
    await env.DATA.delete(itemKey);
    if (existing.data.photo_key) {
      await env.DATA.delete(existing.data.photo_key).catch(() => null);
    }
    return existing.data;
  }
  return null;
}

export async function listBlockedContacts(
  env: Env
): Promise<BlockedContactRecord[]> {
  if (!env.DATA) return [];
  const res = await readCatalogJson<BlockedContactRecord[]>(
    env,
    BLOCKED_CONTACTS_KEY
  ).catch(() => null);
  return Array.isArray(res?.data) ? res.data : [];
}

export async function isContactBlockedInR2(
  env: Env,
  check: { phoneDigits: string; rawPhone: string; email: string; ip: string }
): Promise<boolean> {
  const list = await listBlockedContacts(env);
  if (list.length === 0) return false;
  const lowerEmail = check.email.trim().toLowerCase();
  const cleanRawPhone = check.rawPhone.trim();
  for (const entry of list) {
    const entryPhoneDigits = String(entry.phone || '').replace(/[^\d]/g, '');
    if (
      entryPhoneDigits &&
      check.phoneDigits &&
      entryPhoneDigits === check.phoneDigits
    ) {
      return true;
    }
    if (entry.phone && cleanRawPhone && entry.phone.trim() === cleanRawPhone) {
      return true;
    }
    if (entry.email && lowerEmail && entry.email.trim().toLowerCase() === lowerEmail) {
      return true;
    }
    if (entry.ip && check.ip && check.ip !== 'local' && entry.ip.trim() === check.ip) {
      return true;
    }
  }
  return false;
}

export async function addBlockedContactInR2(
  env: Env,
  input: { phone?: string; email?: string; ip?: string; reason?: string }
): Promise<BlockedContactRecord> {
  if (!env.DATA) {
    throw new Error('R2 складиштето (DATA) не е поврзано.');
  }
  const entry: BlockedContactRecord = {
    id: `BLK-${Date.now()}-${randomBase32(4)}`,
    phone: (input.phone || '').trim().slice(0, 40),
    email: (input.email || '').trim().toLowerCase().slice(0, 160),
    ip: (input.ip || '').trim().slice(0, 64),
    reason: (input.reason || '').trim().slice(0, 240),
    created_at: new Date().toISOString(),
  };

  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await readCatalogJson<BlockedContactRecord[]>(
      env,
      BLOCKED_CONTACTS_KEY
    );
    const list = Array.isArray(res?.data) ? [...res.data] : [];
    list.unshift(entry);
    const ok = await writeCatalogJson(
      env,
      BLOCKED_CONTACTS_KEY,
      list.slice(0, 1000),
      { etagMatches: res?.etag }
    );
    if (ok) return entry;
  }
  throw new Error('Конфликт при зачувување на блок-листата.');
}

export async function removeBlockedContactInR2(
  env: Env,
  id: string
): Promise<boolean> {
  if (!env.DATA) return false;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await readCatalogJson<BlockedContactRecord[]>(
      env,
      BLOCKED_CONTACTS_KEY
    );
    const list = Array.isArray(res?.data) ? res.data : [];
    const next = list.filter((x) => x.id !== id);
    if (next.length === list.length) return false;
    const ok = await writeCatalogJson(env, BLOCKED_CONTACTS_KEY, next, {
      etagMatches: res?.etag,
    });
    if (ok) return true;
  }
  return false;
}
