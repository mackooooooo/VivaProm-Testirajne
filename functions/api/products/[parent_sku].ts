import {
  buildPublicShardGroups,
  getShardId,
  hasCatalogStore,
  readCatalogJson,
  resolveShardForIdentifier,
  type ShardSkuRecord,
} from '../_r2Catalog';
import {
  errorResponse,
  jsonResponse,
  type Env,
} from '../_shared/types';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  try {
    const rawParam = decodeURIComponent(String(context.params.parent_sku || '')).trim();
    if (!rawParam || rawParam.length > 120) {
      return errorResponse('Невалиден parent_sku параметар.', 400);
    }

    if (!hasCatalogStore(context.env)) {
      return errorResponse('Складиштето за каталог не е поврзано.', 503);
    }

    // 1. Direct O(1) shard read by parent_sku hash
    const directShardId = getShardId(rawParam);
    const directRes = await readCatalogJson<ShardSkuRecord[]>(
      context.env,
      `shards/${directShardId}.json`
    );

    let matchedRows: ShardSkuRecord[] = [];
    if (directRes?.data) {
      matchedRows = directRes.data.filter(
        (r) => Number(r.aktiven) === 1 && r.parent_sku === rawParam
      );
    }

    // 2. Fallback: caller passed a variant `sifra` or `slika_kod` -> resolve via O(1) sifra_index
    if (matchedRows.length === 0) {
      const resolved = await resolveShardForIdentifier(context.env, rawParam);
      if (resolved) {
        const rows =
          resolved.shardId === directShardId && directRes?.data
            ? directRes.data
            : (
                await readCatalogJson<ShardSkuRecord[]>(
                  context.env,
                  `shards/${resolved.shardId}.json`
                )
              )?.data ?? [];

        const hit = rows.find(
          (r) =>
            Number(r.aktiven) === 1 &&
            (r.sifra === rawParam ||
              r.slika_kod === rawParam ||
              r.parent_sku === rawParam)
        );
        if (hit) {
          matchedRows = rows.filter(
            (r) => Number(r.aktiven) === 1 && r.parent_sku === hit.parent_sku
          );
        }
      }
    }

    if (matchedRows.length === 0) {
      return errorResponse('Артиклот не е пронајден.', 404);
    }

    const groups = buildPublicShardGroups(matchedRows);
    const product = groups[0];
    if (!product) {
      return errorResponse('Артиклот не е пронајден.', 404);
    }

    return jsonResponse({ ok: true, product }, 200, {
      'Cache-Control': 'no-store, max-age=0',
    });
  } catch (err) {
    console.error('GET /api/products/:parent_sku error:', err);
    return errorResponse('Грешка при вчитување на артиклот.', 500);
  }
};
