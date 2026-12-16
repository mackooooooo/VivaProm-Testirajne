import { errorResponse, jsonResponse, type Env } from '../_shared/types';
import { requireAdminAuth } from './_auth';

interface ProductStatsRow {
  totalArticles: number;
  totalSkus: number;
  activeSkus: number;
  flaggedCount: number;
  imageReviewCount: number;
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

  try {
    const [prodStats, orderStats, quoteStats] = await Promise.all([
      context.env.DB.prepare(
        `SELECT
           COUNT(DISTINCT parent_sku) AS totalArticles,
           COUNT(*) AS totalSkus,
           COALESCE(SUM(CASE WHEN aktiven = 1 THEN 1 ELSE 0 END), 0) AS activeSkus,
           COALESCE(SUM(CASE WHEN data_flag IS NOT NULL AND TRIM(data_flag) != '' THEN 1 ELSE 0 END), 0) AS flaggedCount,
           COALESCE(SUM(CASE WHEN image_status IN ('universal', 'missing') THEN 1 ELSE 0 END), 0) AS imageReviewCount
         FROM products`
      ).first<ProductStatsRow>(),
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

    return jsonResponse(
      {
        ok: true,
        totalArticles: Number(prodStats?.totalArticles ?? 0),
        totalSkus: Number(prodStats?.totalSkus ?? 0),
        activeSkus: Number(prodStats?.activeSkus ?? 0),
        flaggedCount: Number(prodStats?.flaggedCount ?? 0),
        imageReviewCount: Number(prodStats?.imageReviewCount ?? 0),
        totalOrders: Number(orderStats?.totalOrders ?? 0),
        newOrders: Number(orderStats?.newOrders ?? 0),
        totalQuotes: Number(quoteStats?.totalQuotes ?? 0),
        newQuotes: Number(quoteStats?.newQuotes ?? 0),
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  } catch (err) {
    console.error('GET /api/admin/stats error:', err);
    return errorResponse('Грешка при вчитување на статистиката.', 500);
  }
};
