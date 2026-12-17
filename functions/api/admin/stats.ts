import { isD1QuotaError } from '../_shared/catalogFallback';
import { errorResponse, jsonResponse, type Env } from '../_shared/types';
import { requireAdminAuth } from './_auth';

interface CombinedProductStatsRow {
  totalArticles: number;
  totalSkus: number;
  activeSkus: number;
  flaggedCount: number;
  missingImagesCount: number;
  uncertainImagesCount: number;
  universalImagesCount: number;
  verifiedImagesCount: number;
}

interface OrderStatsRow {
  totalOrders: number;
  newOrders: number;
}

interface QuoteStatsRow {
  totalQuotes: number;
  newQuotes: number;
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  const url = new URL(context.request.url);
  const ordersOnly = url.searchParams.get('orders_only') === '1';

  try {
    if (ordersOnly) {
      // Ultra-lightweight path (~2 D1 rows instead of 15,000) used by the zero-D1-read /admin UI
      const [orderStats, quoteStats] = await Promise.all([
        context.env.DB.prepare(
          `SELECT
             COUNT(*) AS totalOrders,
             COALESCE(SUM(CASE WHEN status = 'Ново' THEN 1 ELSE 0 END), 0) AS newOrders
           FROM orders`
        )
          .first<OrderStatsRow>()
          .catch(() => ({ totalOrders: 0, newOrders: 0 })),
        context.env.DB.prepare(
          `SELECT
             COUNT(*) AS totalQuotes,
             COALESCE(SUM(CASE WHEN status = 'Ново' THEN 1 ELSE 0 END), 0) AS newQuotes
           FROM quotes`
        )
          .first<QuoteStatsRow>()
          .catch(() => ({ totalQuotes: 0, newQuotes: 0 })),
      ]);

      return jsonResponse(
        {
          ok: true,
          totalOrders: Number(orderStats?.totalOrders ?? 0),
          newOrders: Number(orderStats?.newOrders ?? 0),
          totalQuotes: Number(quoteStats?.totalQuotes ?? 0),
          newQuotes: Number(quoteStats?.newQuotes ?? 0),
        },
        200,
        { 'Cache-Control': 'no-store' }
      );
    }

    // Single-pass GROUP BY parent_sku cuts D1 row reads in half compared to scanning products twice
    const [prodStats, orderStats, quoteStats] = await Promise.all([
      context.env.DB.prepare(
        `SELECT
           COUNT(*) AS totalArticles,
           COALESCE(SUM(sku_cnt), 0) AS totalSkus,
           COALESCE(SUM(active_cnt), 0) AS activeSkus,
           COALESCE(SUM(flagged_cnt), 0) AS flaggedCount,
           COALESCE(SUM(CASE WHEN status = 'missing' THEN 1 ELSE 0 END), 0) AS missingImagesCount,
           COALESCE(SUM(CASE WHEN status = 'uncertain' THEN 1 ELSE 0 END), 0) AS uncertainImagesCount,
           COALESCE(SUM(CASE WHEN status = 'universal' THEN 1 ELSE 0 END), 0) AS universalImagesCount,
           COALESCE(SUM(CASE WHEN status = 'verified' THEN 1 ELSE 0 END), 0) AS verifiedImagesCount
         FROM (
           SELECT
             parent_sku,
             COUNT(*) AS sku_cnt,
             SUM(CASE WHEN aktiven = 1 THEN 1 ELSE 0 END) AS active_cnt,
             SUM(CASE WHEN data_flag IS NOT NULL AND TRIM(data_flag) != '' THEN 1 ELSE 0 END) AS flagged_cnt,
             MIN(image_status) AS status
           FROM products
           GROUP BY parent_sku
         )`
      ).first<CombinedProductStatsRow>(),
      context.env.DB.prepare(
        `SELECT
           COUNT(*) AS totalOrders,
           COALESCE(SUM(CASE WHEN status = 'Ново' THEN 1 ELSE 0 END), 0) AS newOrders
         FROM orders`
      ).first<OrderStatsRow>(),
      context.env.DB.prepare(
        `SELECT
           COUNT(*) AS totalQuotes,
           COALESCE(SUM(CASE WHEN status = 'Ново' THEN 1 ELSE 0 END), 0) AS newQuotes
         FROM quotes`
      )
        .first<QuoteStatsRow>()
        .catch(() => ({ totalQuotes: 0, newQuotes: 0 })),
    ]);

    const missingImagesCount = Number(prodStats?.missingImagesCount ?? 0);
    const uncertainImagesCount = Number(prodStats?.uncertainImagesCount ?? 0);
    const universalImagesCount = Number(prodStats?.universalImagesCount ?? 0);
    const verifiedImagesCount = Number(prodStats?.verifiedImagesCount ?? 0);

    return jsonResponse(
      {
        ok: true,
        totalArticles: Number(prodStats?.totalArticles ?? 0),
        totalSkus: Number(prodStats?.totalSkus ?? 0),
        activeSkus: Number(prodStats?.activeSkus ?? 0),
        flaggedCount: Number(prodStats?.flaggedCount ?? 0),
        imageReviewCount:
          missingImagesCount + uncertainImagesCount + universalImagesCount,
        missingImagesCount,
        uncertainImagesCount,
        universalImagesCount,
        verifiedImagesCount,
        totalOrders: Number(orderStats?.totalOrders ?? 0),
        newOrders: Number(orderStats?.newOrders ?? 0),
        totalQuotes: Number(quoteStats?.totalQuotes ?? 0),
        newQuotes: Number(quoteStats?.newQuotes ?? 0),
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  } catch (err) {
    if (isD1QuotaError(err)) {
      return jsonResponse(
        {
          ok: true,
          degraded: true,
          totalOrders: 0,
          newOrders: 0,
          totalQuotes: 0,
          newQuotes: 0,
        },
        200,
        { 'Cache-Control': 'no-store' }
      );
    }
    console.error('GET /api/admin/stats error:', err);
    return errorResponse('Грешка при вчитување на статистиката.', 500);
  }
};
