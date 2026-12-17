import {
  getClientIp,
  readBoundedJson,
  recordAdminAuditLog,
} from '../_security';
import {
  getShardId,
  hasCatalogStore,
  mutateShardWithRetry,
  readCatalogJson,
  type CatalogMeta,
  type ImageStatusType,
} from '../_r2Catalog';
import { errorResponse, jsonResponse, type Env } from '../_shared/types';
import { requireAdminAuth } from './_auth';

const ALLOWED_IMAGE_STATUSES = [
  'verified',
  'uncertain',
  'universal',
  'missing',
] as const;

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    if (!hasCatalogStore(context.env)) {
      return errorResponse('Складиштето за каталог не е поврзано.', 503);
    }
    const metaRes = await readCatalogJson<CatalogMeta>(
      context.env,
      'catalog_meta.json'
    );
    const m = metaRes?.data;
    return jsonResponse(
      {
        ok: true,
        items: [],
        total: m?.imageReviewCount ?? 0,
        page: 1,
        totalPages: 1,
        counts: {
          totalArticles: m?.totalArticles ?? 0,
          totalUnverified: m?.imageReviewCount ?? 0,
          missing: m?.missingImagesCount ?? 0,
          uncertain: m?.uncertainImagesCount ?? 0,
          universal: m?.universalImagesCount ?? 0,
          verified: m?.verifiedImagesCount ?? 0,
        },
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  } catch (err) {
    console.error('GET /api/admin/image-review error:', err);
    return errorResponse('Грешка при вчитување на листата за проверка на слики.', 500);
  }
};

export const onRequestPatch: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    if (!hasCatalogStore(context.env)) {
      return errorResponse('Складиштето за каталог не е поврзано.', 503);
    }

    const parsed = await readBoundedJson<Record<string, unknown>>(
      context.request,
      16 * 1024
    );
    if (!parsed.ok) {
      return errorResponse(parsed.error, parsed.status);
    }

    const parentSku =
      typeof parsed.data.parent_sku === 'string'
        ? parsed.data.parent_sku.trim()
        : '';
    const rawStatus =
      typeof parsed.data.image_status === 'string'
        ? parsed.data.image_status.trim()
        : '';

    if (!parentSku || parentSku.length > 120) {
      return errorResponse('Невалиден parent_sku параметар.', 400);
    }

    if (!(ALLOWED_IMAGE_STATUSES as readonly string[]).includes(rawStatus)) {
      return errorResponse('Невалиден статус на слика.', 400);
    }

    const imageStatus = rawStatus as ImageStatusType;
    const shardId = getShardId(parentSku);

    const { result: updatedRows } = await mutateShardWithRetry<number>(
      context.env,
      shardId,
      (rows) => {
        let count = 0;
        for (const r of rows) {
          if (r.parent_sku === parentSku) {
            r.image_status = imageStatus;
            count += 1;
          }
        }
        return { changed: count > 0, result: count };
      }
    );

    if (updatedRows === 0) {
      return errorResponse('Артиклот не е пронајден.', 404);
    }

    await recordAdminAuditLog(
      context.env.DB,
      'image_status_update',
      `${parentSku}->${imageStatus}`,
      getClientIp(context.request)
    ).catch(() => null);

    return jsonResponse(
      {
        ok: true,
        parent_sku: parentSku,
        image_status: imageStatus,
        updatedRows,
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  } catch (err) {
    console.error('PATCH /api/admin/image-review error:', err);
    return errorResponse('Грешка при ажурирање на статусот на сликата.', 500);
  }
};
