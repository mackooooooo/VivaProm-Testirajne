import {
  getEdgeCachedResponse,
  putEdgeCachedResponse,
} from '../_shared/catalogFallback';
import { extractSearchTokens } from '../_shared/search';
import { errorResponse, jsonResponse, type Env } from '../_shared/types';

interface SearchRow {
  parent_sku: string;
  parent_naziv: string;
  ima_varijanti: number;
  broj_varijanti: number;
  default_sifra: string;
  default_slika_kod: string;
  custom_image_at: string;
  min_pos_price: number | null;
  min_price_raw: number;
  max_price: number;
  kategorija: string;
  podkategorija: string;
  pod_podkategorija: string;
}

/**
 * Fast global autocomplete & instant search endpoint across all 14,997 active SKUs.
 * GET /api/products/search?q=...&limit=8
 */
export const onRequestGet: PagesFunction<Env> = async (context) => {
  const cached = await getEdgeCachedResponse(context.request);
  if (cached) return cached;

  try {
    const url = new URL(context.request.url);
    const q = (
      url.searchParams.get('q')?.trim() ||
      url.searchParams.get('search')?.trim() ||
      ''
    ).slice(0, 120);

    const kategorija = url.searchParams.get('kategorija')?.trim() || '';
    const rawLimit = Number.parseInt(url.searchParams.get('limit') || '8', 10);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(24, Math.max(1, rawLimit))
      : 8;

    if (!q || q.length < 1) {
      return jsonResponse(
        { ok: true, query: '', total: 0, items: [] },
        200,
        { 'Cache-Control': 'public, s-maxage=60' }
      );
    }

    const tokens = extractSearchTokens(q);
    if (tokens.length === 0) {
      return jsonResponse(
        { ok: true, query: q, total: 0, items: [] },
        200,
        { 'Cache-Control': 'public, s-maxage=60' }
      );
    }

    const whereClauses: string[] = ['aktiven = 1'];
    const bindings: (string | number)[] = [];

    if (kategorija) {
      whereClauses.push('kategorija = ?');
      bindings.push(kategorija);
    }

    for (const tok of tokens) {
      const tokUpper = tok.raw.toUpperCase();
      const useStem = tok.stem && tok.stem !== tok.latin && tok.stem.length >= 4;
      whereClauses.push(
        `(
          search_text LIKE ? OR
          search_text LIKE ? OR
          ${useStem ? 'search_text LIKE ? OR' : ''}
          sifra LIKE ? OR
          slika_kod LIKE ? OR
          parent_sku LIKE ? OR
          parent_naziv LIKE ? OR
          naziv_mk LIKE ? OR
          podkategorija LIKE ? OR
          pod_podkategorija LIKE ?
        )`
      );
      bindings.push(`%${tok.raw}%`, `%${tok.latin}%`);
      if (useStem) {
        bindings.push(`%${tok.stem}%`);
      }
      bindings.push(
        `%${tok.raw}%`,
        `%${tok.raw}%`,
        `%${tok.raw}%`,
        `%${tokUpper}%`,
        `%${tokUpper}%`,
        `%${tok.raw}%`,
        `%${tok.raw}%`
      );
    }

    const whereSql = `WHERE ${whereClauses.join(' AND ')}`;
    const qUpper = q.toUpperCase();

    const [countRes, rowsRes] = await Promise.all([
      context.env.DB.prepare(
        `SELECT COUNT(DISTINCT parent_sku) AS total FROM products ${whereSql}`
      )
        .bind(...bindings)
        .first<{ total: number }>(),
      context.env.DB.prepare(
        `SELECT
           parent_sku,
           MIN(parent_naziv) AS parent_naziv,
           MAX(ima_varijanti) AS ima_varijanti,
           COUNT(*) AS broj_varijanti,
           MIN(sifra) AS default_sifra,
           (SELECT p2.slika_kod FROM products p2 WHERE p2.parent_sku = products.parent_sku AND p2.aktiven = 1 ORDER BY p2.id ASC LIMIT 1) AS default_slika_kod,
           COALESCE((SELECT pi.updated_at FROM product_images pi WHERE pi.slika_kod = (SELECT p2.slika_kod FROM products p2 WHERE p2.parent_sku = products.parent_sku AND p2.aktiven = 1 ORDER BY p2.id ASC LIMIT 1)), '') AS custom_image_at,
           MIN(CASE WHEN prodcenad > 0 THEN prodcenad ELSE NULL END) AS min_pos_price,
           MIN(prodcenad) AS min_price_raw,
           MAX(prodcenad) AS max_price,
           MIN(kategorija) AS kategorija,
           MIN(podkategorija) AS podkategorija,
           MIN(pod_podkategorija) AS pod_podkategorija
         FROM products
         ${whereSql}
         GROUP BY parent_sku
         ORDER BY
           MAX(CASE
             WHEN sifra = ? OR slika_kod = ? OR parent_sku = ? THEN 5
             WHEN sifra LIKE ? THEN 4
             WHEN parent_naziv LIKE ? OR naziv_mk LIKE ? THEN 3
             WHEN pod_podkategorija LIKE ? THEN 2
             ELSE 1
           END) DESC,
           MIN(id) ASC
         LIMIT ?`
      )
        .bind(...bindings, q, q, q, `${q}%`, `%${qUpper}%`, `%${qUpper}%`, `%${q}%`, limit)
        .all<SearchRow>(),
    ]);

    const items = (rowsRes.results ?? []).map((r) => ({
      parent_sku: r.parent_sku,
      parent_naziv: r.parent_naziv,
      ima_varijanti: Number(r.broj_varijanti) > 1 ? 1 : 0,
      broj_varijanti: Number(r.broj_varijanti) || 1,
      default_sifra: r.default_sifra,
      default_slika_kod: r.default_slika_kod,
      ...(r.custom_image_at ? { custom_image_at: r.custom_image_at } : {}),
      min_price:
        r.min_pos_price !== null && Number.isFinite(Number(r.min_pos_price))
          ? Number(r.min_pos_price)
          : Number(r.min_price_raw) || 0,
      max_price: Number(r.max_price) || 0,
      kategorija: r.kategorija,
      podkategorija: r.podkategorija,
      pod_podkategorija: r.pod_podkategorija,
    }));

    const response = jsonResponse(
      {
        ok: true,
        query: q,
        total: Number(countRes?.total ?? items.length),
        items,
      },
      200,
      { 'Cache-Control': 'public, max-age=60, s-maxage=120' }
    );
    putEdgeCachedResponse(context, context.request, response);
    return response;
  } catch (err) {
    console.error('GET /api/products/search error:', err);
    return errorResponse('Грешка при пребарување на производите.', 500);
  }
};
