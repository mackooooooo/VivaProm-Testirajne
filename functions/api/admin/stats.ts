import { errorResponse, jsonResponse, type Env } from '../_shared/types';
import { requireAdminAuth } from './_auth';

interface ProductStatsRow {
  totalArticles: number;
  totalSkus: number;
  activeSkus: number;
  flaggedCount: number;
}

interface ImageStatsRow {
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

  try {
    const [prodStats, imageStats, orderStats, quoteStats] = await Promise.all([
      context.env.DB.prepare(
        `SELECT
           COUNT(DISTINCT parent_sku) AS totalArticles,
           COUNT(*) AS totalSkus,
           COALESCE(SUM(CASE WHEN aktiven = 1 THEN 1 ELSE 0 END), 0) AS activeSkus,
           COALESCE(SUM(CASE WHEN data_flag IS NOT NULL AND TRIM(data_flag) != '' THEN 1 ELSE 0 END), 0) AS flaggedCount
         FROM products`
      ).first<ProductStatsRow>(),
      context.env.DB.prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN p.image_status = 'missing' THEN 1 ELSE 0 END), 0) AS missingImagesCount,
           COALESCE(SUM(CASE WHEN p.image_status = 'uncertain' THEN 1 ELSE 0 END), 0) AS uncertainImagesCount,
           COALESCE(SUM(CASE WHEN p.image_status = 'universal' THEN 1 ELSE 0 END), 0) AS universalImagesCount,
           COALESCE(SUM(CASE WHEN p.image_status = 'verified' THEN 1 ELSE 0 END), 0) AS verifiedImagesCount
         FROM (SELECT MIN(id) AS first_id FROM products GROUP BY parent_sku) g
         JOIN products p ON p.id = g.first_id`
      ).first<ImageStatsRow>(),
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

    const missingImagesCount = Number(imageStats?.missingImagesCount ?? 0);
    const uncertainImagesCount = Number(imageStats?.uncertainImagesCount ?? 0);
    const universalImagesCount = Number(imageStats?.universalImagesCount ?? 0);
    const verifiedImagesCount = Number(imageStats?.verifiedImagesCount ?? 0);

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
    console.error('GET /api/admin/stats error:', err);
    return errorResponse('Грешка при вчитување на статистиката.', 500);
  }
};
