import {
  listR2Inquiries,
  listR2Orders,
  readCatalogJson,
  type CatalogMeta,
} from '../_r2Catalog';
import { errorResponse, jsonResponse, type Env } from '../_shared/types';
import { requireAdminAuth } from './_auth';

/**
 * GET /api/admin/stats
 * 100% R2 (`catalog_meta.json`, `orders/index.json`, `inquiries/index.json`) — 0 D1, 0 KV!
 */
export const onRequestGet: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  const url = new URL(context.request.url);
  const ordersOnly = url.searchParams.get('orders_only') === '1';

  try {
    const [orders, quotes, meta] = await Promise.all([
      listR2Orders(context.env).catch(() => []),
      listR2Inquiries(context.env).catch(() => []),
      ordersOnly
        ? Promise.resolve(null)
        : readCatalogJson<CatalogMeta>(context.env, 'catalog_meta.json')
            .then((res) => res?.data ?? null)
            .catch(() => null),
    ]);

    const totalOrders = orders.length;
    const newOrders = orders.filter((o) => o.status === 'Ново').length;
    const totalQuotes = quotes.length;
    const newQuotes = quotes.filter((q) => q.status === 'Ново').length;

    if (ordersOnly) {
      return jsonResponse(
        {
          ok: true,
          totalOrders,
          newOrders,
          totalQuotes,
          newQuotes,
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
        totalOrders,
        newOrders,
        totalQuotes,
        newQuotes,
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  } catch (err) {
    console.error('GET /api/admin/stats error:', err);
    return errorResponse('Грешка при вчитување на статистиката.', 500);
  }
};
