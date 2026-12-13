import { errorResponse, jsonResponse, type Env } from '../_shared/types';
import { requireAdminAuth } from './_auth';

interface ProductStatsRow {
  totalArticles: number;
  totalSkus: number;
  activeSkus: number;
  flaggedCount: number;
}

interface OrderStatsRow {
  totalOrders: number;
  newOrders: number;
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    const [prodStats, orderStats] = await Promise.all([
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
           COUNT(*) AS totalOrders,
           COALESCE(SUM(CASE WHEN status = 'Ново' THEN 1 ELSE 0 END), 0) AS newOrders
         FROM orders`
      ).first<OrderStatsRow>(),
    ]);

    return jsonResponse(
      {
        ok: true,
        totalArticles: Number(prodStats?.totalArticles ?? 0),
        totalSkus: Number(prodStats?.totalSkus ?? 0),
        activeSkus: Number(prodStats?.activeSkus ?? 0),
        flaggedCount: Number(prodStats?.flaggedCount ?? 0),
        totalOrders: Number(orderStats?.totalOrders ?? 0),
        newOrders: Number(orderStats?.newOrders ?? 0),
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  } catch (err) {
    console.error('GET /api/admin/stats error:', err);
    return errorResponse('Грешка при вчитување на статистиката.', 500);
  }
};
