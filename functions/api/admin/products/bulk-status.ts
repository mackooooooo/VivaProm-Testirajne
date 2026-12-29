import {
  getClientIp,
  readBoundedJson,
  recordAdminAuditLog,
} from '../../_security';
import {
  ALL_SHARD_IDS,
  buildPublicShardGroups,
  computeShardStats,
  hasCatalogStore,
  readCatalogJson,
  rebuildCatalogMetaFromShardStats,
  writeCatalogJson,
  type CatalogMeta,
  type ShardSkuRecord,
  type ShardStatsSummary,
} from '../../_r2Catalog';
import { errorResponse, jsonResponse, type Env } from '../../_shared/types';
import { requireAdminAuth } from '../_auth';

const ACCOUNTING_SUBSUBCATEGORY = 'Услуги и обработка';

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    if (!hasCatalogStore(context.env)) {
      return errorResponse('Складиштето за каталог не е поврзано.', 503);
    }

    const parsed = await readBoundedJson<{ action?: unknown }>(
      context.request,
      4 * 1024
    );
    if (!parsed.ok) {
      return errorResponse(parsed.error, parsed.status);
    }

    const action =
      typeof parsed.data.action === 'string' ? parsed.data.action.trim() : '';

    if (action !== 'deactivate_all' && action !== 'activate_all') {
      return errorResponse(
        'Невалидна акција. Дозволени се само „deactivate_all“ или „activate_all“.',
        400
      );
    }

    const metaRes = await readCatalogJson<CatalogMeta>(
      context.env,
      'catalog_meta.json'
    );
    if (!metaRes?.data) {
      return errorResponse('Каталогот сè уште не е иницијализиран.', 503);
    }

    const prevMeta = metaRes.data;
    const nextShardStats: Record<string, ShardStatsSummary> = {
      ...(prevMeta.shardStats || {}),
    };
    const nextShardVersions: Record<string, number> = {
      ...(prevMeta.shardVersions || {}),
    };
    const nextPublicVersions: Record<string, number> = {
      ...(prevMeta.publicShardVersions || {}),
    };

    const nextVer = Date.now();
    let affectedRows = 0;

    // Process shards in small parallel batches of 5 to stay well within Worker memory/CPU limits
    for (let i = 0; i < ALL_SHARD_IDS.length; i += 5) {
      const batch = ALL_SHARD_IDS.slice(i, i + 5);
      await Promise.all(
        batch.map(async (shardId) => {
          const shardKey = `shards/${shardId}.json`;
          const loaded = await readCatalogJson<ShardSkuRecord[]>(
            context.env,
            shardKey
          );
          if (!loaded?.data) return;

          let shardChanged = false;
          for (const row of loaded.data) {
            if (action === 'deactivate_all') {
              if (Number(row.aktiven) !== 0) {
                row.aktiven = 0;
                affectedRows += 1;
                shardChanged = true;
              }
            } else {
              if (
                Number(row.aktiven) === 0 &&
                row.pod_podkategorija !== ACCOUNTING_SUBSUBCATEGORY
              ) {
                row.aktiven = 1;
                affectedRows += 1;
                shardChanged = true;
              }
            }
          }

          if (shardChanged) {
            const publicGroups = buildPublicShardGroups(loaded.data);
            await Promise.all([
              writeCatalogJson(context.env, shardKey, loaded.data, {
                kvVersionKey: `${shardKey}.v${nextVer}`,
              }),
              writeCatalogJson(
                context.env,
                `public_shards/${shardId}.json`,
                publicGroups,
                {
                  kvVersionKey: `public_shards/${shardId}.json.v${nextVer}`,
                }
              ),
            ]);
            nextShardVersions[shardId] = nextVer;
            nextPublicVersions[shardId] = nextVer;
          }

          nextShardStats[shardId] = computeShardStats(loaded.data);
        })
      );
    }

    const nextMeta = rebuildCatalogMetaFromShardStats(prevMeta, nextShardStats);
    nextMeta.shardVersions = nextShardVersions;
    nextMeta.publicShardVersions = nextPublicVersions;
    await writeCatalogJson(context.env, 'catalog_meta.json', nextMeta);

    await recordAdminAuditLog(
      context.env.DB,
      action === 'deactivate_all' ? 'bulk_deactivate_all' : 'bulk_activate_all',
      `affected:${affectedRows}`,
      getClientIp(context.request)
    ).catch(() => null);

    return jsonResponse(
      {
        ok: true,
        action,
        affectedRows,
        activeSkus: nextMeta.activeSkus,
        defaultActive: action === 'activate_all',
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  } catch (err) {
    console.error('POST /api/admin/products/bulk-status error:', err);
    return errorResponse(
      'Грешка при масовно ажурирање на статусот на артиклите.',
      500
    );
  }
};
