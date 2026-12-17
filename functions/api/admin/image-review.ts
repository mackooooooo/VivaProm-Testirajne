import {
  getClientIp,
  readBoundedJson,
  recordAdminAuditLog,
} from '../_security';
import {
  isD1QuotaError,
  purgeCatalogOverlayEdgeCache,
} from '../_shared/catalogFallback';
import { extractSearchTokens } from '../_shared/search';
import { errorResponse, jsonResponse, type Env } from '../_shared/types';
import { requireAdminAuth } from './_auth';

const ALLOWED_IMAGE_STATUSES = [
  'verified',
  'uncertain',
  'universal',
  'missing',
] as const;

type ImageStatusValue = (typeof ALLOWED_IMAGE_STATUSES)[number];

const ALLOWED_FILTERS = [
  'all_unverified',
  'missing',
  'uncertain',
  'universal',
  'verified',
] as const;

type ImageReviewFilter = (typeof ALLOWED_FILTERS)[number];

interface CountsRow {
  totalArticles: number;
  missing: number;
  uncertain: number;
  universal: number;
  verified: number;
}

interface ReviewItemRow {
  id: number;
  parent_sku: string;
  parent_naziv: string;
  sifra: string;
  slika_kod: string;
  image_filename: string;
  naziv_mk: string;
  prodcenad: number;
  min_pos_price: number | null;
  min_price_raw: number;
  max_price: number;
  broj_varijanti: number;
  kategorija: string;
  podkategorija: string;
  pod_podkategorija: string;
  image_status: string;
  aktiven: number;
  custom_image_at: string;
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    const url = new URL(context.request.url);
    const rawFilter = url.searchParams.get('filter')?.trim() || 'all_unverified';
    const filter: ImageReviewFilter = (ALLOWED_FILTERS as readonly string[]).includes(
      rawFilter
    )
      ? (rawFilter as ImageReviewFilter)
      : 'all_unverified';

    const q = (url.searchParams.get('q')?.trim() || '').slice(0, 120);
    const kategorija = url.searchParams.get('kategorija')?.trim() || '';
    const podkategorija = url.searchParams.get('podkategorija')?.trim() || '';

    const rawPage = Number.parseInt(url.searchParams.get('page') || '1', 10);
    const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;

    const rawLimit = Number.parseInt(url.searchParams.get('limit') || '24', 10);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(60, Math.max(1, rawLimit))
      : 24;
    const offset = (page - 1) * limit;

    const whereClauses: string[] = [];
    const bindings: (string | number)[] = [];

    if (filter === 'all_unverified') {
      whereClauses.push("p.image_status IN ('missing', 'uncertain', 'universal')");
    } else {
      whereClauses.push('p.image_status = ?');
      bindings.push(filter);
    }

    if (kategorija) {
      whereClauses.push('p.kategorija = ?');
      bindings.push(kategorija);
    }
    if (podkategorija) {
      whereClauses.push('p.podkategorija = ?');
      bindings.push(podkategorija);
    }

    if (q) {
      const tokens = extractSearchTokens(q);
      if (tokens.length > 0) {
        const subClauses: string[] = [];
        for (const tok of tokens) {
          const tokUpper = tok.raw.toUpperCase();
          subClauses.push(
            '(search_text LIKE ? OR search_text LIKE ? OR sifra LIKE ? OR slika_kod LIKE ? OR parent_sku LIKE ? OR naziv_mk LIKE ? OR parent_naziv LIKE ?)'
          );
          bindings.push(
            `%${tok.raw}%`,
            `%${tok.latin}%`,
            `%${tok.raw}%`,
            `%${tok.raw}%`,
            `%${tok.raw}%`,
            `%${tokUpper}%`,
            `%${tokUpper}%`
          );
        }
        whereClauses.push(
          `p.parent_sku IN (SELECT DISTINCT parent_sku FROM products WHERE ${subClauses.join(' AND ')})`
        );
      }
    }

    const whereSql =
      whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const baseJoin = `
      FROM (
        SELECT
          parent_sku,
          MIN(id) AS first_id,
          COUNT(*) AS variant_count,
          MIN(CASE WHEN prodcenad > 0 THEN prodcenad ELSE NULL END) AS min_pos_price,
          MIN(prodcenad) AS min_price_raw,
          MAX(prodcenad) AS max_price
        FROM products
        GROUP BY parent_sku
      ) g
      JOIN products p ON p.id = g.first_id
    `;

    const orderBindings: (string | number)[] = [];
    let orderSql = `
      ORDER BY
        CASE p.image_status
          WHEN 'missing' THEN 0
          WHEN 'uncertain' THEN 1
          WHEN 'universal' THEN 2
          ELSE 3
        END ASC,
        p.id ASC
    `;
    if (q) {
      orderSql = `
        ORDER BY
          CASE
            WHEN p.sifra = ? OR p.slika_kod = ? OR p.parent_sku = ? THEN 0
            WHEN p.sifra LIKE ? THEN 1
            ELSE 2
          END ASC,
          CASE p.image_status
            WHEN 'missing' THEN 0
            WHEN 'uncertain' THEN 1
            WHEN 'universal' THEN 2
            ELSE 3
          END ASC,
          p.id ASC
      `;
      orderBindings.push(q, q, q, `${q}%`);
    }

    const [countsRow, totalRow, itemsRes] = await Promise.all([
      context.env.DB.prepare(
        `SELECT
           COUNT(*) AS totalArticles,
           COALESCE(SUM(CASE WHEN p.image_status = 'missing' THEN 1 ELSE 0 END), 0) AS missing,
           COALESCE(SUM(CASE WHEN p.image_status = 'uncertain' THEN 1 ELSE 0 END), 0) AS uncertain,
           COALESCE(SUM(CASE WHEN p.image_status = 'universal' THEN 1 ELSE 0 END), 0) AS universal,
           COALESCE(SUM(CASE WHEN p.image_status = 'verified' THEN 1 ELSE 0 END), 0) AS verified
         FROM (SELECT MIN(id) AS first_id FROM products GROUP BY parent_sku) g
         JOIN products p ON p.id = g.first_id`
      ).first<CountsRow>(),
      context.env.DB.prepare(
        `SELECT COUNT(*) AS total ${baseJoin} ${whereSql}`
      )
        .bind(...bindings)
        .first<{ total: number }>(),
      context.env.DB.prepare(
        `SELECT
           p.id,
           p.parent_sku,
           p.parent_naziv,
           p.sifra,
           p.slika_kod,
           p.image_filename,
           p.naziv_mk,
           p.prodcenad,
           g.min_pos_price,
           g.min_price_raw,
           g.max_price,
           g.variant_count AS broj_varijanti,
           p.kategorija,
           p.podkategorija,
           p.pod_podkategorija,
           p.image_status,
           p.aktiven,
           COALESCE(pi.updated_at, '') AS custom_image_at
         ${baseJoin}
         LEFT JOIN product_images pi ON pi.slika_kod = p.slika_kod
         ${whereSql}
         ${orderSql}
         LIMIT ? OFFSET ?`
      )
        .bind(...bindings, ...orderBindings, limit, offset)
        .all<ReviewItemRow>(),
    ]);

    const total = Number(totalRow?.total ?? 0);
    const totalPages = Math.max(1, Math.ceil(total / limit));

    const missing = Number(countsRow?.missing ?? 0);
    const uncertain = Number(countsRow?.uncertain ?? 0);
    const universal = Number(countsRow?.universal ?? 0);
    const verified = Number(countsRow?.verified ?? 0);

    const items = (itemsRes.results ?? []).map((r) => ({
      id: r.id,
      parent_sku: r.parent_sku,
      parent_naziv: r.parent_naziv,
      sifra: r.sifra,
      slika_kod: r.slika_kod,
      image_filename: r.image_filename,
      naziv_mk: r.naziv_mk,
      prodcenad: Number(r.prodcenad) || 0,
      min_price:
        r.min_pos_price !== null && Number.isFinite(Number(r.min_pos_price))
          ? Number(r.min_pos_price)
          : Number(r.min_price_raw) || 0,
      max_price: Number(r.max_price) || 0,
      broj_varijanti: Number(r.broj_varijanti) || 1,
      kategorija: r.kategorija,
      podkategorija: r.podkategorija,
      pod_podkategorija: r.pod_podkategorija,
      image_status: r.image_status || 'uncertain',
      aktiven: Number(r.aktiven) === 1 ? 1 : 0,
      ...(r.custom_image_at ? { custom_image_at: r.custom_image_at } : {}),
    }));

    return jsonResponse(
      {
        ok: true,
        items,
        total,
        page,
        totalPages,
        counts: {
          totalArticles: Number(countsRow?.totalArticles ?? 0),
          totalUnverified: missing + uncertain + universal,
          missing,
          uncertain,
          universal,
          verified,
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

    const imageStatus = rawStatus as ImageStatusValue;

    const existing = await context.env.DB.prepare(
      'SELECT COUNT(*) AS cnt FROM products WHERE parent_sku = ?'
    )
      .bind(parentSku)
      .first<{ cnt: number }>();

    if (!existing || Number(existing.cnt) === 0) {
      return errorResponse('Артиклот не е пронајден.', 404);
    }

    await context.env.DB.prepare(
      'UPDATE products SET image_status = ? WHERE parent_sku = ?'
    )
      .bind(imageStatus, parentSku)
      .run();

    await context.env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS image_status_overrides (
         parent_sku TEXT PRIMARY KEY,
         image_status TEXT NOT NULL DEFAULT 'verified',
         updated_at TEXT NOT NULL DEFAULT ''
       )`
    )
      .run()
      .catch(() => null);

    await context.env.DB.prepare(
      `INSERT INTO image_status_overrides (parent_sku, image_status, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(parent_sku) DO UPDATE SET
         image_status = excluded.image_status,
         updated_at = excluded.updated_at`
    )
      .bind(parentSku, imageStatus, String(Date.now()))
      .run()
      .catch(() => null);

    await purgeCatalogOverlayEdgeCache(context.request.url);

    await recordAdminAuditLog(
      context.env.DB,
      'image_status_update',
      `${parentSku}->${imageStatus}`,
      getClientIp(context.request)
    );

    return jsonResponse(
      {
        ok: true,
        parent_sku: parentSku,
        image_status: imageStatus,
        updatedRows: Number(existing.cnt),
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
    console.error('PATCH /api/admin/image-review error:', err);
    return errorResponse('Грешка при ажурирање на статусот на сликата.', 500);
  }
};
