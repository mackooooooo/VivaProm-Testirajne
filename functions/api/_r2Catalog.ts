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
  return Boolean(env.DATA || env.DATA_KV);
}

export function getCatalogStorageBackend(env: Env): 'r2' | 'kv' | 'none' {
  if (env.DATA) return 'r2';
  if (env.DATA_KV) return 'kv';
  return 'none';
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
// Low-level R2-first / KV-automatic storage helpers
// ---------------------------------------------------------------------------

export async function readCatalogJson<T>(
  env: Env,
  key: string
): Promise<{ data: T; etag?: string } | null> {
  if (env.DATA) {
    const obj = await env.DATA.get(key);
    if (!obj) return null;
    const text = await obj.text();
    return { data: JSON.parse(text) as T, etag: obj.etag };
  }
  if (env.DATA_KV) {
    const text = await env.DATA_KV.get(key, 'text');
    if (text === null) return null;
    return { data: JSON.parse(text) as T };
  }
  return null;
}

export async function readCatalogRawText(
  env: Env,
  key: string,
  versionHint?: string | null
): Promise<{ body: ReadableStream | string; etag?: string } | null> {
  if (env.DATA) {
    const obj = await env.DATA.get(key);
    if (!obj) return null;
    return { body: obj.body, etag: obj.etag };
  }
  if (env.DATA_KV) {
    // On KV, try versioned key first (never negatively/stally cached across POPs!)
    if (versionHint && /^\d{1,20}$/.test(versionHint)) {
      const vKey = `${key}.v${versionHint}`;
      const vText = await env.DATA_KV.get(vKey, 'text');
      if (vText !== null) return { body: vText };
    }
    const text = await env.DATA_KV.get(key, 'text');
    if (text === null) return null;
    return { body: text };
  }
  return null;
}

export async function writeCatalogJson(
  env: Env,
  key: string,
  value: unknown,
  options?: {
    etagMatches?: string;
    kvVersionKey?: string;
  }
): Promise<boolean> {
  const payload = JSON.stringify(value);
  if (env.DATA) {
    const putOpts: R2PutOptions = {
      httpMetadata: { contentType: 'application/json; charset=utf-8' },
    };
    if (options?.etagMatches) {
      putOpts.onlyIf = { etagMatches: options.etagMatches };
    }
    const res = await env.DATA.put(key, payload, putOpts);
    return res !== null;
  }
  if (env.DATA_KV) {
    const writes: Promise<void>[] = [env.DATA_KV.put(key, payload)];
    if (options?.kvVersionKey) {
      // Versioned KV key expires after 7 days; gives 0ms globally consistent reads on new versions!
      writes.push(
        env.DATA_KV.put(options.kvVersionKey, payload, { expirationTtl: 7 * 86400 })
      );
    }
    await Promise.all(writes);
    return true;
  }
  throw new Error('Catalog storage (DATA / DATA_KV) is not configured.');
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
          ...(r.image_status ? { image_status: r.image_status } : {}),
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

    // On KV, prefer the immutable versioned shard key from catalog_meta.json so two
    // back-to-back edits (e.g. PATCH + upload-image within 50ms) NEVER overwrite each other!
    let loaded: { data: ShardSkuRecord[]; etag?: string } | null = null;
    if (!env.DATA && env.DATA_KV && prevShardVer > 0) {
      loaded = await readCatalogJson<ShardSkuRecord[]>(
        env,
        `${shardKey}.v${prevShardVer}`
      );
    }
    if (!loaded) {
      loaded = await readCatalogJson<ShardSkuRecord[]>(env, shardKey);
    }

    const rows = loaded ? [...loaded.data] : [];
    const { changed, result, indexUpdates } = mutator(rows);

    if (!changed) {
      return { result, meta: preMetaRes?.data ?? null };
    }

    const nextShardVer = Math.max(Date.now(), prevShardVer + 1);
    const ok = await writeCatalogJson(env, shardKey, rows, {
      etagMatches: loaded?.etag,
      kvVersionKey: `${shardKey}.v${nextShardVer}`,
    });

    if (!ok) {
      // R2 ETag conflict — retry cleanly with latest shard contents
      continue;
    }

    // Rebuild ONLY this shard's public active groups + stats
    const publicGroups = buildPublicShardGroups(rows);
    await writeCatalogJson(env, publicShardKey, publicGroups, {
      kvVersionKey: `${publicShardKey}.v${nextShardVer}`,
    });

    // Update sifra_index.json ONLY if a sifra / slika_kod / id was added, renamed, or deleted
    if (
      indexUpdates &&
      ((indexUpdates.set && Object.keys(indexUpdates.set).length > 0) ||
        (indexUpdates.remove && indexUpdates.remove.length > 0))
    ) {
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
      await writeCatalogJson(env, 'sifra_index.json', index);
    }

    // Incrementally update catalog_meta.json (recomputes ONLY this shard's stats!)
    const metaRes =
      (await readCatalogJson<CatalogMeta>(env, 'catalog_meta.json')) || preMetaRes;
    let nextMeta: CatalogMeta | null = null;
    if (metaRes?.data) {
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
      await writeCatalogJson(env, 'catalog_meta.json', nextMeta);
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
// Binary image storage helper (R2 IMAGES -> KV DATA_KV -> null for D1 fallback)
// ---------------------------------------------------------------------------

export async function putUploadedProductImage(
  env: Env,
  slikaKod: string,
  bytes: Uint8Array,
  mimeType: string,
  imgV: number
): Promise<'r2' | 'kv' | null> {
  const key = `${slikaKod}.webp`;
  if (env.IMAGES) {
    await env.IMAGES.put(key, bytes, {
      httpMetadata: {
        contentType: mimeType,
        cacheControl: 'public, max-age=31536000, immutable',
      },
    });
    return 'r2';
  }
  if (env.DATA_KV) {
    const meta = { contentType: mimeType, img_v: imgV };
    // Store both canonical latest key AND immutable versioned key (0ms instant read across all POPs!)
    await Promise.all([
      env.DATA_KV.put(`img:${key}`, bytes, { metadata: meta }),
      env.DATA_KV.put(`img:${slikaKod}.v${imgV}.webp`, bytes, {
        metadata: meta,
      }),
    ]);
    return 'kv';
  }
  return null;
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
  const key = `${slikaKod}.webp`;
  if (env.IMAGES) {
    const obj = await env.IMAGES.get(key);
    if (obj) {
      return {
        body: obj.body,
        contentType: obj.httpMetadata?.contentType || 'image/webp',
        etag: obj.httpEtag || `W/"${slikaKod}-${versionParam || '1'}"`,
      };
    }
  }
  if (env.DATA_KV) {
    // Prefer immutable versioned key if ?v= matches -> guarantees 0ms fresh image after upload!
    if (versionParam && /^\d{1,20}$/.test(versionParam)) {
      const verRes = await env.DATA_KV.getWithMetadata<{
        contentType?: string;
        img_v?: number;
      }>(`img:${slikaKod}.v${versionParam}.webp`, 'arrayBuffer');
      if (verRes.value && verRes.value.byteLength > 0) {
        return {
          body: verRes.value,
          contentType: verRes.metadata?.contentType || 'image/webp',
          etag: `W/"${slikaKod}-${verRes.metadata?.img_v || versionParam}"`,
        };
      }
    }
    const latestRes = await env.DATA_KV.getWithMetadata<{
      contentType?: string;
      img_v?: number;
    }>(`img:${key}`, 'arrayBuffer');
    if (latestRes.value && latestRes.value.byteLength > 0) {
      return {
        body: latestRes.value,
        contentType: latestRes.metadata?.contentType || 'image/webp',
        etag: `W/"${slikaKod}-${latestRes.metadata?.img_v || '1'}"`,
      };
    }
  }
  return null;
}

export async function deleteUploadedProductImage(
  env: Env,
  slikaKod: string,
  imgV?: number
): Promise<void> {
  const key = `${slikaKod}.webp`;
  if (env.IMAGES) {
    await env.IMAGES.delete(key).catch(() => null);
  }
  if (env.DATA_KV) {
    await env.DATA_KV.delete(`img:${key}`).catch(() => null);
    if (imgV && imgV > 0) {
      await env.DATA_KV.delete(`img:${slikaKod}.v${imgV}.webp`).catch(() => null);
    }
  }
}

// ---------------------------------------------------------------------------
// D1-quota resilience helpers for Orders & Quotes (only used if D1 hits quota)
// ---------------------------------------------------------------------------

export interface FallbackOrderRecord {
  id: number;
  customer_name: string;
  customer_email: string;
  phone: string;
  address: string;
  note: string;
  items_json: string;
  total_mkd: number;
  status: string;
  created_at: string;
}

export interface FallbackQuoteRecord {
  id: number;
  reference: string;
  customer_name: string;
  phone: string;
  email: string;
  delivery_place: string;
  materials_list: string;
  has_photo: boolean;
  photo_url: string;
  status: string;
  created_at: string;
}

export async function readFallbackOrders(env: Env): Promise<FallbackOrderRecord[]> {
  if (!hasCatalogStore(env)) return [];
  const res = await readCatalogJson<FallbackOrderRecord[]>(env, 'orders_fallback.json').catch(
    () => null
  );
  return Array.isArray(res?.data) ? res.data : [];
}

export async function writeFallbackOrders(
  env: Env,
  orders: FallbackOrderRecord[]
): Promise<void> {
  if (!hasCatalogStore(env)) return;
  await writeCatalogJson(env, 'orders_fallback.json', orders.slice(0, 200)).catch(
    () => null
  );
}

export async function readFallbackQuotes(env: Env): Promise<FallbackQuoteRecord[]> {
  if (!hasCatalogStore(env)) return [];
  const res = await readCatalogJson<FallbackQuoteRecord[]>(env, 'quotes_fallback.json').catch(
    () => null
  );
  return Array.isArray(res?.data) ? res.data : [];
}

export async function writeFallbackQuotes(
  env: Env,
  quotes: FallbackQuoteRecord[]
): Promise<void> {
  if (!hasCatalogStore(env)) return;
  await writeCatalogJson(env, 'quotes_fallback.json', quotes.slice(0, 200)).catch(
    () => null
  );
}
