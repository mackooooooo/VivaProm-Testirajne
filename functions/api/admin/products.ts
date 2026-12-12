import { requireAdminAuth } from '../_shared/auth';
import {
  errorResponse,
  jsonResponse,
  type Env,
  type ProductRow,
} from '../_shared/types';

function sanitizeSlikaKod(input: string): string {
  return input
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    const url = new URL(context.request.url);
    const q = url.searchParams.get('q')?.trim() || '';
    const kategorija = url.searchParams.get('kategorija')?.trim() || '';
    const podkategorija = url.searchParams.get('podkategorija')?.trim() || '';
    const flagged = url.searchParams.get('flagged')?.trim() || '';
    const status = url.searchParams.get('status')?.trim() || 'all';

    const rawPage = Number.parseInt(url.searchParams.get('page') || '1', 10);
    const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;

    const rawLimit = Number.parseInt(url.searchParams.get('limit') || '25', 10);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(100, Math.max(1, rawLimit))
      : 25;
    const offset = (page - 1) * limit;

    const whereClauses: string[] = [];
    const bindings: (string | number)[] = [];

    if (status === 'active') {
      whereClauses.push('aktiven = 1');
    } else if (status === 'inactive') {
      whereClauses.push('aktiven = 0');
    }

    if (kategorija) {
      whereClauses.push('kategorija = ?');
      bindings.push(kategorija);
    }
    if (podkategorija) {
      whereClauses.push('podkategorija = ?');
      bindings.push(podkategorija);
    }
    if (flagged === '1' || flagged === 'true') {
      whereClauses.push("data_flag IS NOT NULL AND TRIM(data_flag) != ''");
    }

    if (q) {
      const qUpper = q.toUpperCase();
      const qLower = q.toLowerCase();
      whereClauses.push(
        '(sifra LIKE ? OR parent_sku LIKE ? OR slika_kod LIKE ? OR naziv_mk LIKE ? OR naziv_mk LIKE ? OR naziv_mk LIKE ? OR parent_naziv LIKE ? OR parent_naziv LIKE ? OR naz_mat_original LIKE ?)'
      );
      bindings.push(
        `%${q}%`,
        `%${q}%`,
        `%${q}%`,
        `%${q}%`,
        `%${qUpper}%`,
        `%${qLower}%`,
        `%${q}%`,
        `%${qUpper}%`,
        `%${q}%`
      );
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
      ? 'ORDER BY CASE WHEN sifra = ? THEN 0 WHEN sifra LIKE ? THEN 1 ELSE 2 END ASC, id DESC'
      : 'ORDER BY id DESC';

    const dataBindings: (string | number)[] = [...bindings];
    if (q) {
      dataBindings.push(q, `${q}%`);
    }
    dataBindings.push(limit, offset);

    const rows = await context.env.DB.prepare(
      `SELECT id, parent_sku, parent_naziv, ima_varijanti, broj_varijanti,
              varijanta_tip, varijanta_vrednost, sifra, slika_kod, image_filename,
              naziv_mk, naz_mat_original, prodcenad, kategorija, podkategorija,
              pod_podkategorija, data_flag, aktiven
       FROM products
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
    const body = (await context.request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body) {
      return errorResponse('Невалидно барање.', 400);
    }

    const sifra = typeof body.sifra === 'string' ? body.sifra.trim() : '';
    const naziv_mk = typeof body.naziv_mk === 'string' ? body.naziv_mk.trim() : '';
    const naz_mat_original =
      typeof body.naz_mat_original === 'string' ? body.naz_mat_original.trim() : '';
    const prodcenad = Number(body.prodcenad ?? 0);
    const kategorija =
      typeof body.kategorija === 'string' ? body.kategorija.trim() : '';
    const podkategorija =
      typeof body.podkategorija === 'string' ? body.podkategorija.trim() : '';
    const pod_podkategorija =
      typeof body.pod_podkategorija === 'string'
        ? body.pod_podkategorija.trim()
        : '';
    const aktiven = body.aktiven === 0 || body.aktiven === false ? 0 : 1;

    if (!sifra) return errorResponse('Внесете шифра.', 400);
    if (!naziv_mk) return errorResponse('Внесете назив на артиклот.', 400);
    if (!kategorija || !podkategorija || !pod_podkategorija) {
      return errorResponse('Изберете главна, поткатегорија и под-поткатегорија.', 400);
    }
    if (!Number.isFinite(prodcenad) || prodcenad < 0) {
      return errorResponse('Внесете валидна цена во МКД.', 400);
    }

    const rawSlika =
      typeof body.slika_kod === 'string' && body.slika_kod.trim()
        ? body.slika_kod.trim()
        : sifra;
    const slika_kod = sanitizeSlikaKod(rawSlika);
    if (!slika_kod) {
      return errorResponse('Невалиден код за слика.', 400);
    }
    const image_filename = `${slika_kod}.webp`;

    const existing = await context.env.DB.prepare(
      'SELECT id FROM products WHERE slika_kod = ?'
    )
      .bind(slika_kod)
      .first<{ id: number }>();

    if (existing) {
      return errorResponse(
        `Веќе постои артикл со код за слика „${slika_kod}“.`,
        409
      );
    }

    const parent_sku =
      typeof body.parent_sku === 'string' && body.parent_sku.trim()
        ? body.parent_sku.trim()
        : `P-${sifra}`;
    const parent_naziv =
      typeof body.parent_naziv === 'string' && body.parent_naziv.trim()
        ? body.parent_naziv.trim()
        : naziv_mk;
    const varijanta_tip =
      typeof body.varijanta_tip === 'string' ? body.varijanta_tip.trim() : '';
    const varijanta_vrednost =
      typeof body.varijanta_vrednost === 'string'
        ? body.varijanta_vrednost.trim()
        : '';

    const insert = await context.env.DB.prepare(
      `INSERT INTO products (
         parent_sku, parent_naziv, ima_varijanti, broj_varijanti,
         varijanta_tip, varijanta_vrednost, sifra, slika_kod, image_filename,
         naziv_mk, naz_mat_original, prodcenad, kategorija, podkategorija,
         pod_podkategorija, data_flag, aktiven
       ) VALUES (?, ?, 0, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?)`
    )
      .bind(
        parent_sku,
        parent_naziv,
        varijanta_tip,
        varijanta_vrednost,
        sifra,
        slika_kod,
        image_filename,
        naziv_mk,
        naz_mat_original,
        prodcenad,
        kategorija,
        podkategorija,
        pod_podkategorija,
        aktiven
      )
      .run();

    const newId = Number(insert.meta?.last_row_id ?? 0);
    const product = await context.env.DB.prepare(
      `SELECT id, parent_sku, parent_naziv, ima_varijanti, broj_varijanti,
              varijanta_tip, varijanta_vrednost, sifra, slika_kod, image_filename,
              naziv_mk, naz_mat_original, prodcenad, kategorija, podkategorija,
              pod_podkategorija, data_flag, aktiven
       FROM products WHERE id = ?`
    )
      .bind(newId)
      .first<ProductRow>();

    return jsonResponse({ ok: true, product }, 201, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    console.error('POST /api/admin/products error:', err);
    return errorResponse('Грешка при креирање на артикл.', 500);
  }
};
