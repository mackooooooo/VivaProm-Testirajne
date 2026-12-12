import {
  errorResponse,
  jsonResponse,
  type Env,
  type ProductRow,
} from './_shared/types';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  try {
    const url = new URL(context.request.url);
    const kategorija = url.searchParams.get('kategorija')?.trim() || '';
    const podkategorija = url.searchParams.get('podkategorija')?.trim() || '';
    const podPodkategorija = url.searchParams.get('pod_podkategorija')?.trim() || '';
    const q = url.searchParams.get('q')?.trim() || '';
    const sort = url.searchParams.get('sort')?.trim() || '';

    const rawPage = Number.parseInt(url.searchParams.get('page') || '1', 10);
    const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;

    const rawLimit = Number.parseInt(url.searchParams.get('limit') || '24', 10);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(60, Math.max(1, rawLimit))
      : 24;
    const offset = (page - 1) * limit;

    const whereClauses: string[] = ['aktiven = 1'];
    const bindings: (string | number)[] = [];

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
      const qUpper = q.toUpperCase();
      const qLower = q.toLowerCase();
      whereClauses.push(
        '(sifra LIKE ? OR naziv_mk LIKE ? OR naziv_mk LIKE ? OR naziv_mk LIKE ? OR naz_mat_original LIKE ?)'
      );
      bindings.push(
        `%${q}%`,
        `%${q}%`,
        `%${qUpper}%`,
        `%${qLower}%`,
        `%${q}%`
      );
    }

    const whereSql = `WHERE ${whereClauses.join(' AND ')}`;

    let orderSql =
      "ORDER BY CASE kategorija WHEN 'Наши производи' THEN 0 WHEN 'Железарија' THEN 1 ELSE 2 END ASC, id ASC";
    if (sort === 'price_asc') {
      orderSql =
        'ORDER BY CASE WHEN prodcenad > 0 THEN 0 ELSE 1 END ASC, prodcenad ASC, id ASC';
    } else if (sort === 'price_desc') {
      orderSql = 'ORDER BY prodcenad DESC, id ASC';
    } else if (sort === 'name_asc') {
      orderSql = 'ORDER BY naziv_mk ASC, id ASC';
    } else if (q) {
      // Exact sifra match first when searching
      orderSql =
        'ORDER BY CASE WHEN sifra = ? THEN 0 WHEN sifra LIKE ? THEN 1 ELSE 2 END ASC, id ASC';
    }

    const countQuery = `SELECT COUNT(*) AS total FROM products ${whereSql}`;
    const countResult = await context.env.DB.prepare(countQuery)
      .bind(...bindings)
      .first<{ total: number }>();

    const total = Number(countResult?.total ?? 0);
    const totalPages = Math.max(1, Math.ceil(total / limit));

    const dataBindings: (string | number)[] = [...bindings];
    if (!sort && q) {
      dataBindings.push(q, `${q}%`);
    }
    dataBindings.push(limit, offset);

    const dataQuery = `
      SELECT id, sifra, slika_kod, image_filename, naziv_mk, naz_mat_original,
             prodcenad, kategorija, podkategorija, pod_podkategorija, data_flag, aktiven
      FROM products
      ${whereSql}
      ${orderSql}
      LIMIT ? OFFSET ?
    `;

    const rows = await context.env.DB.prepare(dataQuery)
      .bind(...dataBindings)
      .all<ProductRow>();

    return jsonResponse(
      {
        items: rows.results ?? [],
        total,
        page,
        totalPages,
      },
      200,
      {
        'Cache-Control': 'public, s-maxage=300',
      }
    );
  } catch (err) {
    console.error('GET /api/products error:', err);
    return errorResponse('Грешка при вчитување на артиклите.', 500);
  }
};
