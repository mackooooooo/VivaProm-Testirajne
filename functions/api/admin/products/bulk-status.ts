import {
  getClientIp,
  readBoundedJson,
  recordAdminAuditLog,
} from '../../_security';
import {
  isD1QuotaError,
  purgeCatalogOverlayEdgeCache,
} from '../../_shared/catalogFallback';
import { errorResponse, jsonResponse, type Env } from '../../_shared/types';
import { requireAdminAuth } from '../_auth';

const ACCOUNTING_SUBSUBCATEGORY = 'Услуги и обработка';

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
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

    const db = context.env.DB;
    const now = String(Date.now());

    // Ensure catalog_settings exists even if migration has not been run manually
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS catalog_settings (
           key TEXT PRIMARY KEY,
           value TEXT NOT NULL DEFAULT '',
           updated_at TEXT NOT NULL DEFAULT ''
         )`
      )
      .run();

    let affectedRows = 0;

    if (action === 'deactivate_all') {
      const updateRes = await db
        .prepare('UPDATE products SET aktiven = 0 WHERE aktiven != 0')
        .run();
      affectedRows = Number(updateRes.meta?.changes ?? 0);

      // Update any already-tracked overrides so previously edited items are also deactivated
      await db
        .prepare(
          'UPDATE product_overrides SET aktiven = 0, updated_at = ? WHERE deleted = 0 AND aktiven != 0'
        )
        .bind(now)
        .run()
        .catch(() => null);

      await db
        .prepare(
          `INSERT INTO catalog_settings (key, value, updated_at)
           VALUES ('default_active', '0', ?)
           ON CONFLICT(key) DO UPDATE SET value = '0', updated_at = excluded.updated_at`
        )
        .bind(now)
        .run();
    } else {
      const updateRes = await db
        .prepare(
          'UPDATE products SET aktiven = 1 WHERE aktiven = 0 AND pod_podkategorija != ?'
        )
        .bind(ACCOUNTING_SUBSUBCATEGORY)
        .run();
      affectedRows = Number(updateRes.meta?.changes ?? 0);

      await db
        .prepare(
          'UPDATE product_overrides SET aktiven = 1, updated_at = ? WHERE deleted = 0 AND aktiven = 0 AND pod_podkategorija != ?'
        )
        .bind(now, ACCOUNTING_SUBSUBCATEGORY)
        .run()
        .catch(() => null);

      await db
        .prepare(
          `INSERT INTO catalog_settings (key, value, updated_at)
           VALUES ('default_active', '1', ?)
           ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = excluded.updated_at`
        )
        .bind(now)
        .run();
    }

    await recordAdminAuditLog(
      db,
      action === 'deactivate_all' ? 'bulk_deactivate_all' : 'bulk_activate_all',
      `affected:${affectedRows}`,
      getClientIp(context.request)
    );

    await purgeCatalogOverlayEdgeCache(context.request.url);

    const activeRow = await db
      .prepare('SELECT COUNT(*) AS cnt FROM products WHERE aktiven = 1')
      .first<{ cnt: number }>();

    return jsonResponse(
      {
        ok: true,
        action,
        affectedRows,
        activeSkus: Number(activeRow?.cnt ?? 0),
        defaultActive: action === 'activate_all',
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  } catch (err) {
    if (isD1QuotaError(err)) {
      return errorResponse(
        'Дневниот бесплатен лимит на Cloudflare D1 базата е исполнет за денес (се ресетира автоматски во 01:00 по полноќ).',
        503
      );
    }
    console.error('POST /api/admin/products/bulk-status error:', err);
    return errorResponse(
      'Грешка при масовно ажурирање на статусот на артиклите.',
      500
    );
  }
};
