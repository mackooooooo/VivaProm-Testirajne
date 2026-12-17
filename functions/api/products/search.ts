import {
  ALL_SHARD_IDS,
  buildPublicShardGroups,
  getShardId,
  hasCatalogStore,
  readCatalogJson,
  type CatalogMeta,
  type ShardSkuRecord,
  type SifraShardIndex,
} from '../_r2Catalog';
import { extractSearchTokens, toSimpleLatin } from '../_shared/search';
import {
  errorResponse,
  jsonResponse,
  type Env,
  type GroupedProduct,
} from '../_shared/types';

/**
 * Zero-D1 compatibility autocomplete endpoint backed exclusively by R2/KV shards.
 * Storefront GlobalSearchBar already searches in-memory via browser IndexedDB shards;
 * this endpoint serves direct HTTP callers safely with 0 D1 reads and <10ms CPU.
 * GET /api/products/search?q=...&limit=8
 */
export const onRequestGet: PagesFunction<Env> = async (context) => {
  try {
    if (!hasCatalogStore(context.env)) {
      return errorResponse('Складиштето за каталог не е поврзано.', 503);
    }

    const url = new URL(context.request.url);
    const q = (
      url.searchParams.get('q')?.trim() ||
      url.searchParams.get('search')?.trim() ||
      ''
    ).slice(0, 120);

    const kategorija = url.searchParams.get('kategorija')?.trim() || '';
    const rawLimit = Number.parseInt(url.searchParams.get('limit') || '8', 10);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(24, Math.max(1, rawLimit))
      : 8;

    if (!q) {
      return jsonResponse(
        { ok: true, query: '', total: 0, items: [] },
        200,
        { 'Cache-Control': 'no-store' }
      );
    }

    const tokens = extractSearchTokens(q);
    if (tokens.length === 0) {
      return jsonResponse(
        { ok: true, query: q, total: 0, items: [] },
        200,
        { 'Cache-Control': 'no-store' }
      );
    }

    const [metaRes, indexRes] = await Promise.all([
      readCatalogJson<CatalogMeta>(context.env, 'catalog_meta.json'),
      readCatalogJson<SifraShardIndex>(context.env, 'sifra_index.json'),
    ]);

    const meta = metaRes?.data ?? null;
    const sifraIndex = indexRes?.data ?? {};

    if (!meta || meta.activeArticles <= 0) {
      return jsonResponse(
        { ok: true, query: q, total: 0, items: [] },
        200,
        { 'Cache-Control': 'no-store' }
      );
    }

    const candidateShards = new Set<string>();
    const directShard =
      sifraIndex[q] ||
      sifraIndex[q.toLowerCase()] ||
      sifraIndex[q.toUpperCase()] ||
      sifraIndex[`sk:${q}`];
    if (directShard) candidateShards.add(directShard);

    if (meta.activeArticles <= 600) {
      for (const sid of ALL_SHARD_IDS) {
        if ((meta.shardStats?.[sid]?.activeArticles ?? 0) > 0) {
          candidateShards.add(sid);
        }
      }
    } else {
      candidateShards.add(getShardId(q));
      for (const sid of ALL_SHARD_IDS) {
        if (candidateShards.size >= 4) break;
        if ((meta.shardStats?.[sid]?.activeArticles ?? 0) > 0) {
          candidateShards.add(sid);
        }
      }
    }

    const shardResults = await Promise.all(
      Array.from(candidateShards).map(async (sid): Promise<GroupedProduct[]> => {
        const versionHint = meta.publicShardVersions?.[sid]
          ? String(meta.publicShardVersions[sid])
          : undefined;
        const pubKey = versionHint
          ? `public_shards/${sid}.json.v${versionHint}`
          : `public_shards/${sid}.json`;
        const pub =
          (await readCatalogJson<GroupedProduct[]>(context.env, pubKey)) ||
          (await readCatalogJson<GroupedProduct[]>(
            context.env,
            `public_shards/${sid}.json`
          ));
        if (pub?.data) return pub.data;
        const full = await readCatalogJson<ShardSkuRecord[]>(
          context.env,
          `shards/${sid}.json`
        );
        return full?.data ? buildPublicShardGroups(full.data) : [];
      })
    );

    const qLower = q.toLowerCase();
    const matched: Array<{ score: number; group: GroupedProduct }> = [];

    for (const groups of shardResults) {
      for (const g of groups) {
        if (kategorija && g.kategorija !== kategorija) continue;

        const rawParts = [
          g.parent_sku,
          g.parent_naziv,
          g.kategorija,
          g.podkategorija,
          g.pod_podkategorija,
          ...g.variants.flatMap((v) => [
            v.sifra,
            v.slika_kod,
            v.naziv_mk,
            v.varijanta_vrednost,
          ]),
        ]
          .join(' ')
          .toLowerCase();
        const latinParts = toSimpleLatin(rawParts);

        let allTokensMatch = true;
        for (const tok of tokens) {
          const hit =
            rawParts.includes(tok.raw) ||
            latinParts.includes(tok.latin) ||
            (tok.stem.length >= 4 && latinParts.includes(tok.stem));
          if (!hit) {
            allTokensMatch = false;
            break;
          }
        }
        if (!allTokensMatch) continue;

        let score = 1;
        if (
          g.parent_sku.toLowerCase() === qLower ||
          g.variants.some(
            (v) =>
              v.sifra.toLowerCase() === qLower ||
              v.slika_kod.toLowerCase() === qLower
          )
        ) {
          score = 5;
        } else if (
          g.variants.some((v) => v.sifra.toLowerCase().startsWith(qLower))
        ) {
          score = 4;
        } else if (g.parent_naziv.toLowerCase().includes(qLower)) {
          score = 3;
        } else if (g.pod_podkategorija.toLowerCase().includes(qLower)) {
          score = 2;
        }

        matched.push({ score, group: g });
      }
    }

    matched.sort((a, b) => b.score - a.score);

    const items = matched.slice(0, limit).map(({ group: g }) => {
      const primaryImgV =
        Number(g.primary_img_v) || Number(g.variants[0]?.img_v) || 0;
      const customAt =
        g.primary_custom_image_at ||
        g.variants[0]?.custom_image_at ||
        (primaryImgV > 0 ? String(primaryImgV) : '');
      return {
        parent_sku: g.parent_sku,
        parent_naziv: g.parent_naziv,
        ima_varijanti: g.ima_varijanti,
        broj_varijanti: g.broj_varijanti,
        default_sifra: g.default_sifra,
        default_slika_kod: g.primary_slika_kod || g.default_slika_kod,
        ...(customAt ? { custom_image_at: customAt } : {}),
        ...(primaryImgV > 0 ? { img_v: primaryImgV } : {}),
        min_price: g.min_price,
        max_price: g.max_price,
        kategorija: g.kategorija,
        podkategorija: g.podkategorija,
        pod_podkategorija: g.pod_podkategorija,
      };
    });

    return jsonResponse(
      {
        ok: true,
        query: q,
        total: matched.length,
        items,
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  } catch (err) {
    console.error('GET /api/products/search error:', err);
    return errorResponse('Грешка при пребарување на производите.', 500);
  }
};
