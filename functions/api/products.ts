import {
  fetchStaticAssetJson,
  getEdgeCachedResponse,
  putEdgeCachedResponse,
} from './_shared/catalogFallback';
import { extractSearchTokens } from './_shared/search';
import {
  errorResponse,
  jsonResponse,
  sortVariantsNaturally,
  type Env,
  type GroupedProduct,
  type ProductRow,
  type ProductVariant,
} from './_shared/types';

interface GroupedRowSummary {
  parent_sku: string;
  parent_naziv: string;
  ima_varijanti: number;
  broj_varijanti: number;
  varijanta_tip: string;
  min_pos_price: number | null;
  min_price_raw: number;
  max_price: number;
  kategorija: string;
  podkategorija: string;
  pod_podkategorija: string;
  first_id: number;
}

interface FallbackPagesFile {
  k: string[];
  p: string[];
  pp: string[];
  totalAll: number;
  totalStore: number;
  totalOwn: number;
  all: Array<
    [
      string,
      string,
      string,
      number,
      number,
      number,
      Array<[number, string, string, string, string, number]>,
    ]
  >;
  store: Array<
    [
      string,
      string,
      string,
      number,
      number,
      number,
      Array<[number, string, string, string, string, number]>,
    ]
  >;
  own: Array<
    [
      string,
      string,
      string,
      number,
      number,
      number,
      Array<[number, string, string, string, string, number]>,
    ]
  >;
}

function hydrateFallbackTuples(
  file: FallbackPagesFile,
  tuples: FallbackPagesFile['all'],
  limit: number
): GroupedProduct[] {
  return tuples.slice(0, limit).map(([ps, pn, vt, kIdx, pIdx, ppIdx, rawVars]) => {
    const firstVar = rawVars[0];
    const variants: ProductVariant[] = sortVariantsNaturally(
      rawVars.map(([id, sifra, sk, vv, nm, pr]) => {
        const slika = sk || sifra;
        return {
          id,
          sifra,
          slika_kod: slika,
          image_filename: `${slika}.webp`,
          varijanta_vrednost: vv,
          naziv_mk: nm || pn,
          prodcenad: Number(pr) || 0,
        };
      })
    );
    const posPrices = variants.map((v) => v.prodcenad).filter((pr) => pr > 0);
    const allPrices = variants.map((v) => v.prodcenad);
    const minPrice =
      posPrices.length > 0
        ? Math.min(...posPrices)
        : allPrices.length > 0
          ? Math.min(...allPrices)
          : 0;
    const maxPrice = allPrices.length > 0 ? Math.max(...allPrices) : 0;
    const primarySlika = firstVar ? firstVar[2] || firstVar[1] : '';
    return {
      parent_sku: ps,
      parent_naziv: pn,
      ima_varijanti: variants.length > 1 ? 1 : 0,
      broj_varijanti: variants.length || 1,
      varijanta_tip: vt,
      min_price: minPrice,
      max_price: maxPrice,
      default_sifra: variants[0]?.sifra ?? '',
      default_slika_kod: variants[0]?.slika_kod ?? primarySlika,
      primary_slika_kod: primarySlika,
      kategorija: file.k[kIdx] ?? '',
      podkategorija: file.p[pIdx] ?? '',
      pod_podkategorija: file.pp[ppIdx] ?? '',
      variants,
    };
  });
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const cached = await getEdgeCachedResponse(context.request);
  if (cached) return cached;

  const url = new URL(context.request.url);
  const kategorija = url.searchParams.get('kategorija')?.trim() || '';
  const excludeOwn = url.searchParams.get('exclude_own') === '1';
  const rawLimit = Number.parseInt(url.searchParams.get('limit') || '24', 10);
  const limit = Number.isFinite(rawLimit)
    ? Math.min(60, Math.max(1, rawLimit))
    : 24;

  try {
    const podkategorija = url.searchParams.get('podkategorija')?.trim() || '';
    const podPodkategorija = url.searchParams.get('pod_podkategorija')?.trim() || '';
    const q = (
      url.searchParams.get('q')?.trim() ||
      url.searchParams.get('search')?.trim() ||
      ''
    ).slice(0, 120);
    const rawSort = url.searchParams.get('sort')?.trim() || '';
    const sort =
      rawSort === 'price_asc' || rawSort === 'price_desc' || rawSort === 'name_asc'
        ? rawSort
        : '';

    const rawPage = Number.parseInt(url.searchParams.get('page') || '1', 10);
    const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
    const offset = (page - 1) * limit;

    const whereClauses: string[] = ['aktiven = 1'];
    const bindings: (string | number)[] = [];

    if (kategorija) {
      whereClauses.push('kategorija = ?');
      bindings.push(kategorija);
    } else if (excludeOwn) {
      whereClauses.push("kategorija != 'Наши производи'");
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
            naz_mat_original LIKE ? OR
            varijanta_vrednost LIKE ? OR
            kategorija LIKE ? OR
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
          `%${tokUpper}%`,
          `%${tok.raw}%`,
          `%${tok.raw}%`,
          `%${tok.raw}%`
        );
      }
    }

    const whereSql = `WHERE ${whereClauses.join(' AND ')}`;

    const countQuery = `SELECT COUNT(DISTINCT parent_sku) AS total FROM products ${whereSql}`;
    const countResult = await context.env.DB.prepare(countQuery)
      .bind(...bindings)
      .first<{ total: number }>();

    const total = Number(countResult?.total ?? 0);
    const totalPages = Math.max(1, Math.ceil(total / limit));

    if (total === 0) {
      return jsonResponse(
        { items: [], total: 0, page, totalPages: 1 },
        200,
        { 'Cache-Control': 'public, s-maxage=300' }
      );
    }

    let orderSql =
      "ORDER BY CASE MIN(kategorija) WHEN 'Наши производи' THEN 0 WHEN 'Алати и машини' THEN 1 WHEN 'Градина и двор' THEN 2 WHEN 'Водовод, канализација и црева' THEN 3 WHEN 'Шрафовска стока и оков' THEN 4 WHEN 'Електроматеријали и осветлување' THEN 5 WHEN 'Бои, лепаци и молерски прибор' THEN 6 WHEN 'Градежни материјали, метали и подови' THEN 7 WHEN 'Бања, санитарија и греење' THEN 8 WHEN 'ХТЗ опрема и скали' THEN 9 WHEN 'Домаќинство и организација' THEN 10 ELSE 11 END ASC, MIN(id) ASC";
    const orderBindings: (string | number)[] = [];

    if (sort === 'price_asc') {
      orderSql =
        'ORDER BY CASE WHEN MIN(CASE WHEN prodcenad > 0 THEN prodcenad ELSE NULL END) IS NOT NULL THEN 0 ELSE 1 END ASC, COALESCE(MIN(CASE WHEN prodcenad > 0 THEN prodcenad ELSE NULL END), 0) ASC, MIN(id) ASC';
    } else if (sort === 'price_desc') {
      orderSql = 'ORDER BY MAX(prodcenad) DESC, MIN(id) ASC';
    } else if (sort === 'name_asc') {
      orderSql = 'ORDER BY MIN(parent_naziv) ASC, MIN(id) ASC';
    } else if (q) {
      const qUpper = q.toUpperCase();
      orderSql =
        'ORDER BY MAX(CASE WHEN sifra = ? OR slika_kod = ? OR parent_sku = ? THEN 4 WHEN sifra LIKE ? THEN 3 WHEN parent_naziv LIKE ? OR naziv_mk LIKE ? THEN 2 ELSE 1 END) DESC, MIN(id) ASC';
      orderBindings.push(q, q, q, `${q}%`, `%${qUpper}%`, `%${qUpper}%`);
    }

    const groupQuery = `
      SELECT
        parent_sku,
        MIN(parent_naziv) AS parent_naziv,
        MAX(ima_varijanti) AS ima_varijanti,
        COUNT(*) AS broj_varijanti,
        MAX(varijanta_tip) AS varijanta_tip,
        MIN(CASE WHEN prodcenad > 0 THEN prodcenad ELSE NULL END) AS min_pos_price,
        MIN(prodcenad) AS min_price_raw,
        MAX(prodcenad) AS max_price,
        MIN(kategorija) AS kategorija,
        MIN(podkategorija) AS podkategorija,
        MIN(pod_podkategorija) AS pod_podkategorija,
        MIN(id) AS first_id
      FROM products
      ${whereSql}
      GROUP BY parent_sku
      ${orderSql}
      LIMIT ? OFFSET ?
    `;

    const groupRows = await context.env.DB.prepare(groupQuery)
      .bind(...bindings, ...orderBindings, limit, offset)
      .all<GroupedRowSummary>();

    const parents = groupRows.results ?? [];
    if (parents.length === 0) {
      return jsonResponse(
        { items: [], total, page, totalPages },
        200,
        { 'Cache-Control': 'public, s-maxage=300' }
      );
    }

    // Fetch all active variants for the returned parent_sku page in 1 indexed query
    const parentSkus = parents.map((p) => p.parent_sku);
    const placeholders = parentSkus.map(() => '?').join(', ');
    const variantsResult = await context.env.DB.prepare(
      `SELECT id, parent_sku, sifra, slika_kod, image_filename, varijanta_vrednost, naziv_mk, prodcenad,
              COALESCE((SELECT pi.updated_at FROM product_images pi WHERE pi.slika_kod = products.slika_kod), '') AS custom_image_at
       FROM products
       WHERE aktiven = 1 AND parent_sku IN (${placeholders})`
    )
      .bind(...parentSkus)
      .all<
        Pick<
          ProductRow,
          | 'id'
          | 'parent_sku'
          | 'sifra'
          | 'slika_kod'
          | 'image_filename'
          | 'varijanta_vrednost'
          | 'naziv_mk'
          | 'prodcenad'
          | 'custom_image_at'
        >
      >();

    const variantsByParent = new Map<string, ProductVariant[]>();
    for (const row of variantsResult.results ?? []) {
      const list = variantsByParent.get(row.parent_sku) ?? [];
      list.push({
        id: row.id,
        sifra: row.sifra,
        slika_kod: row.slika_kod,
        image_filename: row.image_filename,
        varijanta_vrednost: row.varijanta_vrednost || '',
        naziv_mk: row.naziv_mk,
        prodcenad: Number(row.prodcenad) || 0,
        ...(row.custom_image_at ? { custom_image_at: row.custom_image_at } : {}),
      });
      variantsByParent.set(row.parent_sku, list);
    }

    const qLower = q.toLowerCase();

    const items: GroupedProduct[] = parents.map((p) => {
      const rawVariants = variantsByParent.get(p.parent_sku) ?? [];
      let primaryVariant = rawVariants[0];
      for (const v of rawVariants) {
        if (primaryVariant && v.id < primaryVariant.id) {
          primaryVariant = v;
        }
      }
      const sortedVariants = sortVariantsNaturally(rawVariants);
      const posPrices = sortedVariants
        .map((v) => v.prodcenad)
        .filter((pr) => pr > 0);
      const allPrices = sortedVariants.map((v) => v.prodcenad);
      const minPrice =
        posPrices.length > 0
          ? Math.min(...posPrices)
          : allPrices.length > 0
            ? Math.min(...allPrices)
            : Number(p.min_price_raw) || 0;
      const maxPrice =
        allPrices.length > 0 ? Math.max(...allPrices) : Number(p.max_price) || 0;

      // If user searched a specific variant sifra, default to that variant
      const matchedVariant = qLower
        ? sortedVariants.find(
            (v) =>
              v.sifra.toLowerCase() === qLower ||
              v.sifra.toLowerCase().includes(qLower)
          ) ?? sortedVariants[0]
        : sortedVariants[0];

      return {
        parent_sku: p.parent_sku,
        parent_naziv: p.parent_naziv,
        ima_varijanti: sortedVariants.length > 1 ? 1 : 0,
        broj_varijanti: sortedVariants.length || 1,
        varijanta_tip: p.varijanta_tip || '',
        min_price: minPrice,
        max_price: maxPrice,
        default_sifra: matchedVariant?.sifra ?? '',
        default_slika_kod: matchedVariant?.slika_kod ?? '',
        primary_slika_kod: primaryVariant?.slika_kod ?? matchedVariant?.slika_kod ?? '',
        ...(primaryVariant?.custom_image_at || matchedVariant?.custom_image_at
          ? {
              primary_custom_image_at:
                primaryVariant?.custom_image_at || matchedVariant?.custom_image_at,
            }
          : {}),
        kategorija: p.kategorija,
        podkategorija: p.podkategorija,
        pod_podkategorija: p.pod_podkategorija,
        variants: sortedVariants,
      };
    });

    const response = jsonResponse(
      {
        items,
        total,
        page,
        totalPages,
      },
      200,
      {
        'Cache-Control': 'public, max-age=60, s-maxage=300',
      }
    );
    putEdgeCachedResponse(context, context.request, response);
    return response;
  } catch (err) {
    console.error('GET /api/products error:', err);
    // Graceful static fallback when D1 free-tier daily read quota is reached
    const fb = await fetchStaticAssetJson<FallbackPagesFile>(
      context.env,
      context.request.url,
      '/data/fallback-pages.json'
    );
    if (fb) {
      const isOwn = kategorija === 'Наши производи';
      const tuples = isOwn ? fb.own : excludeOwn ? fb.store : fb.all;
      const total = isOwn ? fb.totalOwn : excludeOwn ? fb.totalStore : fb.totalAll;
      return jsonResponse(
        {
          items: hydrateFallbackTuples(fb, tuples, limit),
          total,
          page: 1,
          totalPages: Math.max(1, Math.ceil(total / limit)),
          degraded: true,
        },
        200,
        { 'Cache-Control': 'public, max-age=60, s-maxage=60' }
      );
    }
    return errorResponse('Грешка при вчитување на артиклите.', 500);
  }
};
