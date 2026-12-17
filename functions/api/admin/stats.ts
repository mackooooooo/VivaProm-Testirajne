import {
  readCatalogJson,
  readFallbackOrders,
  readFallbackQuotes,
  type CatalogMeta,
} from '../_r2Catalog';
import { errorResponse, jsonResponse, type Env } from '../_shared/types';
import { requireAdminAuth } from './_auth';

interface OrderStatsRow {
  totalOrders: number;
  newOrders: number;
}

interface QuoteStatsRow {
  totalQuotes: number;
  newQuotes: number;
}

/**
 * GET /api/admin/stats
 * Zero D1 product reads: product/image stats come from R2/KV catalog_meta.json,
 * while D1 only answers tiny COUNT(*) queries on orders & quotes (with KV fallback if D1 hits quota).
 */
export const onRequestGet: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  const url = new URL(context.request.url);
  const ordersOnly = url.searchParams.get('orders_only') === '1';

  try {
    let orderStats: OrderStatsRow | null = null;
    let quoteStats: QuoteStatsRow | null = null;

    const [d1Orders, d1Quotes, meta] = await Promise.all([
      context.env.DB.prepare(
        `SELECT
           COUNT(*) AS totalOrders,
           COALESCE(SUM(CASE WHEN status = 'Ново' THEN 1 ELSE 0 END), 0) AS newOrders
         FROM orders`
      )
        .first<OrderStatsRow>()
        .catch(() => null),
      context.env.DB.prepare(
        `SELECT
           COUNT(*) AS totalQuotes,
           COALESCE(SUM(CASE WHEN status = 'Ново' THEN 1 ELSE 0 END), 0) AS newQuotes
         FROM quotes`
      )
        .first<QuoteStatsRow>()
        .catch(() => null),
      ordersOnly
        ? Promise.resolve(null)
        : readCatalogJson<CatalogMeta>(context.env, 'catalog_meta.json')
            .then((res) => res?.data ?? null)
            .catch(() => null),
    ]);

    if (d1Orders) {
      orderStats = d1Orders;
    } else {
      const fbOrders = await readFallbackOrders(context.env);
      orderStats = {
        totalOrders: fbOrders.length,
        newOrders: fbOrders.filter((o) => o.status === 'Ново').length,
      };
    }

    if (d1Quotes) {
      quoteStats = d1Quotes;
    } else {
      const fbQuotes = await readFallbackQuotes(context.env);
      quoteStats = {
        totalQuotes: fbQuotes.length,
        newQuotes: fbQuotes.filter((q) => q.status === 'Ново').length,
      };
    }

    if (ordersOnly) {
      return jsonResponse(
        {
          ok: true,
          totalOrders: Number(orderStats.totalOrders ?? 0),
          newOrders: Number(orderStats.newOrders ?? 0),
          totalQuotes: Number(quoteStats.totalQuotes ?? 0),
          newQuotes: Number(quoteStats.newQuotes ?? 0),
        },
        200,
        { 'Cache-Control': 'no-store' }
      );
    }

    const missingImagesCount = Number(meta?.missingImagesCount ?? 0);
    const uncertainImagesCount = Number(meta?.uncertainImagesCount ?? 0);
    const universalImagesCount = Number(meta?.universalImagesCount ?? 0);
    const verifiedImagesCount = Number(meta?.verifiedImagesCount ?? 0);

    return jsonResponse(
      {
        ok: true,
        totalArticles: Number(meta?.totalArticles ?? 0),
        totalSkus: Number(meta?.totalSkus ?? 0),
        activeSkus: Number(meta?.activeSkus ?? 0),
        flaggedCount: Number(meta?.flaggedCount ?? 0),
        imageReviewCount:
          missingImagesCount + uncertainImagesCount + universalImagesCount,
        missingImagesCount,
        uncertainImagesCount,
        universalImagesCount,
        verifiedImagesCount,
        totalOrders: Number(orderStats.totalOrders ?? 0),
        newOrders: Number(orderStats.newOrders ?? 0),
        totalQuotes: Number(quoteStats.totalQuotes ?? 0),
        newQuotes: Number(quoteStats.newQuotes ?? 0),
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  } catch (err) {
    console.error('GET /api/admin/stats error:', err);
    return errorResponse('Грешка при вчитување на статистиката.', 500);
  }
};
