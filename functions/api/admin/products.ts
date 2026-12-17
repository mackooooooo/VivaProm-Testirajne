import {
  getClientIp,
  readBoundedJson,
  recordAdminAuditLog,
  stripControlChars,
} from '../_security';
import {
  isD1QuotaError,
  purgeCatalogOverlayEdgeCache,
  recordProductOverride,
} from '../_shared/catalogFallback';
import { generateAutoDescription } from '../_shared/description';
import { buildSearchText, extractSearchTokens } from '../_shared/search';
import {
  errorResponse,
  jsonResponse,
  type Env,
  type ProductRow,
} from '../_shared/types';
import { requireAdminAuth } from './_auth';

function sanitizeSlikaKodBase(input: string): string {
  const cleaned = input
    .trim()
    .replace(/[^A-Za-z0-9_.-]+/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/^[_.-]+|[_.-]+$/g, '');
  return cleaned || 'artikl';
}

async function generateUniqueSlikaKod(db: D1Database, sifra: string): Promise<string> {
  const base = sanitizeSlikaKodBase(sifra);
  const exact = await db
    .prepare('SELECT id FROM products WHERE slika_kod = ? LIMIT 1')
    .bind(base)
    .first<{ id: number }>();

  if (!exact) return base;

  for (let suffix = 2; suffix < 1000; suffix++) {
    const candidate = `${base}-${suffix}`;
    const exists = await db
      .prepare('SELECT id FROM products WHERE slika_kod = ? LIMIT 1')
      .bind(candidate)
      .first<{ id: number }>();
    if (!exists) return candidate;
  }

  return `${base}-${Date.now()}`;
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    const url = new URL(context.request.url);
    const q = url.searchParams.get('q')?.trim() || '';
    const kategorija = url.searchParams.get('kategorija')?.trim() || '';
    const podkategorija = url.searchParams.get('podkategorija')?.trim() || '';
    const podPodkategorija = url.searchParams.get('pod_podkategorija')?.trim() || '';
    const status = url.searchParams.get('status')?.trim() || 'all';
    const flaggedLegacy = url.searchParams.get('flagged')?.trim() || '';

    const rawPage = Number.parseInt(url.searchParams.get('page') || '1', 10);
    const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;

    const rawLimit = Number.parseInt(url.searchParams.get('limit') || '30', 10);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(100, Math.max(1, rawLimit))
      : 30;
    const offset = (page - 1) * limit;

    const whereClauses: string[] = [];
    const bindings: (string | number)[] = [];

    if (status === 'active') {
      whereClauses.push('aktiven = 1');
    } else if (status === 'inactive') {
      whereClauses.push('aktiven = 0');
    } else if (status === 'flagged' || flaggedLegacy === '1' || flaggedLegacy === 'true') {
      whereClauses.push("data_flag IS NOT NULL AND TRIM(data_flag) != ''");
    } else if (status === 'image_review') {
      whereClauses.push("image_status IN ('missing', 'uncertain', 'universal')");
    }

    if (kategorija) {
      whereClauses.push('kategorija = ?');
      bindings.push(kategorija);
    }
    if (podkategorija) {
      whereClauses.push('podkategorija = ?');
      bindings.push(podkategorija);
    }
    if (podPodkategorija) {
      whereClauses.push('pod_podkategorija = ?');
      bindings.push(podPodkategorija);
    }

    if (q) {
      const tokens = extractSearchTokens(q);
      for (const tok of tokens) {
        const tokUpper = tok.raw.toUpperCase();
        whereClauses.push(
          '(search_text LIKE ? OR search_text LIKE ? OR sifra LIKE ? OR slika_kod LIKE ? OR parent_sku LIKE ? OR naziv_mk LIKE ? OR parent_naziv LIKE ? OR naz_mat_original LIKE ?)'
        );
        bindings.push(
          `%${tok.raw}%`,
          `%${tok.latin}%`,
          `%${tok.raw}%`,
          `%${tok.raw}%`,
          `%${tok.raw}%`,
          `%${tokUpper}%`,
          `%${tokUpper}%`,
          `%${tok.raw}%`
        );
      }
    }

    const whereSql =
      whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const countRow = await context.env.DB.prepare(
      `SELECT COUNT(*) AS total FROM products ${whereSql}`
    )
      .bind(...bindings)
      .first<{ total: number }>();

    const total = Number(countRow?.total ?? 0);
    const totalPages = Math.max(1, Math.ceil(total / limit));

    const orderSql = q
      ? 'ORDER BY CASE WHEN sifra = ? THEN 0 WHEN slika_kod = ? THEN 1 WHEN sifra LIKE ? THEN 2 ELSE 3 END ASC, id DESC'
      : 'ORDER BY id DESC';

    const dataBindings: (string | number)[] = [...bindings];
    if (q) {
      dataBindings.push(q, q, `${q}%`);
    }
    dataBindings.push(limit, offset);

    const rows = await context.env.DB.prepare(
      `SELECT p.id, p.parent_sku, p.parent_naziv, p.ima_varijanti, p.broj_varijanti,
              p.varijanta_tip, p.varijanta_vrednost, p.sifra, p.slika_kod, p.image_filename,
              p.naziv_mk, p.naz_mat_original, p.prodcenad, p.kategorija, p.podkategorija,
              p.pod_podkategorija, p.data_flag, p.aktiven, p.opis_mk, p.image_status,
              COALESCE((SELECT pi.updated_at FROM product_images pi WHERE pi.slika_kod = p.slika_kod), '') AS custom_image_at,
              (SELECT p2.slika_kod FROM products p2 WHERE p2.parent_sku = p.parent_sku ORDER BY p2.id ASC LIMIT 1) AS fallback_slika_kod,
              COALESCE((SELECT pi2.updated_at FROM product_images pi2 WHERE pi2.slika_kod = (SELECT p2.slika_kod FROM products p2 WHERE p2.parent_sku = p.parent_sku ORDER BY p2.id ASC LIMIT 1)), '') AS fallback_custom_image_at
       FROM products p
       ${whereSql}
       ${orderSql}
       LIMIT ? OFFSET ?`
    )
      .bind(...dataBindings)
      .all<ProductRow>();

    return jsonResponse(
      {
        ok: true,
        items: rows.results ?? [],
        total,
        page,
        totalPages,
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  } catch (err) {
    console.error('GET /api/admin/products error:', err);
    return errorResponse('Грешка при пребарување на артикли.', 500);
  }
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    const parsed = await readBoundedJson<Record<string, unknown>>(
      context.request,
      50 * 1024
    );
    if (!parsed.ok) {
      return errorResponse(parsed.error, parsed.status);
    }
    const body = parsed.data;

    const sifra =
      typeof body.sifra === 'string' ? stripControlChars(body.sifra).trim() : '';
    const naziv_mk =
      typeof body.naziv_mk === 'string' ? stripControlChars(body.naziv_mk).trim() : '';
    const naz_mat_original =
      typeof body.naz_mat_original === 'string'
        ? stripControlChars(body.naz_mat_original).trim()
        : '';
    const rawPrice =
      body.prodcenad === '' ||
      body.prodcenad === undefined ||
      body.prodcenad === null ||
      typeof body.prodcenad === 'boolean'
        ? NaN
        : Number(body.prodcenad);
    const kategorija =
      typeof body.kategorija === 'string'
        ? stripControlChars(body.kategorija).trim()
        : '';
    const podkategorija =
      typeof body.podkategorija === 'string'
        ? stripControlChars(body.podkategorija).trim()
        : '';
    const pod_podkategorija =
      typeof body.pod_podkategorija === 'string'
        ? stripControlChars(body.pod_podkategorija).trim()
        : '';
    const aktiven = body.aktiven === 0 || body.aktiven === false || body.aktiven === '0' ? 0 : 1;

    if (!sifra || sifra.length > 64) {
      return errorResponse('Внесете валидна шифра (1–64 карактери).', 400);
    }
    if (!naziv_mk || naziv_mk.length > 240) {
      return errorResponse('Внесете валиден назив на артиклот (1–240 карактери).', 400);
    }
    if (!Number.isFinite(rawPrice) || rawPrice < 0 || rawPrice > 100_000_000) {
      return errorResponse('Внесете валидна ненегативна цена во МКД.', 400);
    }
    if (
      !kategorija ||
      !podkategorija ||
      !pod_podkategorija ||
      kategorija.length > 160 ||
      podkategorija.length > 160 ||
      pod_podkategorija.length > 160
    ) {
      return errorResponse(
        'Изберете главна категорија, поткатегорија и под-поткатегорија.',
        400
      );
    }

    const slika_kod = await generateUniqueSlikaKod(context.env.DB, sifra);
    const image_filename = `${slika_kod}.webp`;

    const requestedParentSku =
      typeof body.parent_sku === 'string' ? body.parent_sku.trim() : '';
    const varijanta_tip =
      typeof body.varijanta_tip === 'string' ? body.varijanta_tip.trim() : '';
    const varijanta_vrednost =
      typeof body.varijanta_vrednost === 'string'
        ? body.varijanta_vrednost.trim()
        : '';

    let parent_sku = slika_kod;
    let parent_naziv = naziv_mk;
    let ima_varijanti = 0;
    let broj_varijanti = 1;
    let effectiveVarijantaTip = varijanta_tip;

    if (requestedParentSku) {
      const existingParent = await context.env.DB.prepare(
        'SELECT parent_sku, parent_naziv, varijanta_tip FROM products WHERE parent_sku = ? LIMIT 1'
      )
        .bind(requestedParentSku)
        .first<{ parent_sku: string; parent_naziv: string; varijanta_tip: string }>();

      parent_sku = requestedParentSku;
      if (existingParent) {
        parent_naziv = existingParent.parent_naziv;
        if (!effectiveVarijantaTip && existingParent.varijanta_tip) {
          effectiveVarijantaTip = existingParent.varijanta_tip;
        }
      }
    }

    const search_text = buildSearchText([
      sifra,
      parent_sku,
      parent_naziv,
      naziv_mk,
      naz_mat_original,
      varijanta_vrednost,
      kategorija,
      podkategorija,
      pod_podkategorija,
    ]);

    const rawOpis =
      typeof body.opis_mk === 'string'
        ? stripControlChars(body.opis_mk).trim().slice(0, 2000)
        : '';
    const opis_mk =
      rawOpis ||
      generateAutoDescription({
        naziv_mk,
        kategorija,
        podkategorija,
        pod_podkategorija,
        varijanta_vrednost,
      });

    const insert = await context.env.DB.prepare(
      `INSERT INTO products (
         parent_sku, parent_naziv, ima_varijanti, broj_varijanti,
         varijanta_tip, varijanta_vrednost, sifra, slika_kod, image_filename,
         naziv_mk, naz_mat_original, prodcenad, kategorija, podkategorija,
         pod_podkategorija, data_flag, aktiven, search_text, opis_mk, image_status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, 'missing')`
    )
      .bind(
        parent_sku,
        parent_naziv,
        ima_varijanti,
        broj_varijanti,
        effectiveVarijantaTip,
        varijanta_vrednost,
        sifra,
        slika_kod,
        image_filename,
        naziv_mk,
        naz_mat_original,
        rawPrice,
        kategorija,
        podkategorija,
        pod_podkategorija,
        aktiven,
        search_text,
        opis_mk
      )
      .run();

    const newId = Number(insert.meta?.last_row_id ?? 0);

    if (requestedParentSku) {
      const siblingCountRow = await context.env.DB.prepare(
        'SELECT COUNT(*) AS cnt FROM products WHERE parent_sku = ?'
      )
        .bind(parent_sku)
        .first<{ cnt: number }>();
      const cnt = Math.max(1, Number(siblingCountRow?.cnt ?? 1));
      const hasMulti = cnt > 1 ? 1 : 0;

      await context.env.DB.prepare(
        'UPDATE products SET ima_varijanti = ?, broj_varijanti = ? WHERE parent_sku = ?'
      )
        .bind(hasMulti, cnt, parent_sku)
        .run();
    }

    const product = await context.env.DB.prepare(
      `SELECT id, parent_sku, parent_naziv, ima_varijanti, broj_varijanti,
              varijanta_tip, varijanta_vrednost, sifra, slika_kod, image_filename,
              naziv_mk, naz_mat_original, prodcenad, kategorija, podkategorija,
              pod_podkategorija, data_flag, aktiven, opis_mk, image_status
       FROM products WHERE id = ?`
    )
      .bind(newId)
      .first<ProductRow>();

    if (product) {
      await recordProductOverride(context.env.DB, product);
      await purgeCatalogOverlayEdgeCache(context.request.url);
      await recordAdminAuditLog(
        context.env.DB,
        'product_create',
        `product:${product.id}:${product.sifra}`,
        getClientIp(context.request)
      );
    }

    return jsonResponse({ ok: true, product }, 201, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    if (isD1QuotaError(err)) {
      return errorResponse(
        'Дневниот бесплатен лимит на Cloudflare D1 базата е исполнет за денес (се ресетира автоматски во 01:00 по полноќ).',
        503
      );
    }
    console.error('POST /api/admin/products error:', err);
    return errorResponse('Грешка при креирање на артикл.', 500);
  }
};
