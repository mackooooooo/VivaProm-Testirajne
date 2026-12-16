import {
  getEdgeCachedResponse,
  putEdgeCachedResponse,
} from '../_shared/catalogFallback';
import {
  errorResponse,
  jsonResponse,
  sortVariantsNaturally,
  type Env,
  type GroupedProduct,
  type ProductRow,
  type ProductVariant,
} from '../_shared/types';

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const cached = await getEdgeCachedResponse(context.request);
  if (cached) return cached;

  try {
    const rawParam = decodeURIComponent(String(context.params.parent_sku || '')).trim();
    if (!rawParam) {
      return errorResponse('Невалиден parent_sku параметар.', 400);
    }

    let rowsRes = await context.env.DB.prepare(
      `SELECT id, parent_sku, parent_naziv, ima_varijanti, broj_varijanti,
              varijanta_tip, varijanta_vrednost, sifra, slika_kod, image_filename,
              naziv_mk, naz_mat_original, prodcenad, kategorija, podkategorija,
              pod_podkategorija, data_flag, aktiven, opis_mk,
              COALESCE((SELECT pi.updated_at FROM product_images pi WHERE pi.slika_kod = products.slika_kod), '') AS custom_image_at
       FROM products
       WHERE aktiven = 1 AND parent_sku = ?`
    )
      .bind(rawParam)
      .all<ProductRow>();

    let rows = rowsRes.results ?? [];

    // Fallback: if someone passed a variant sifra instead of parent_sku, resolve its parent
    if (rows.length === 0) {
      const bySifra = await context.env.DB.prepare(
        'SELECT parent_sku FROM products WHERE aktiven = 1 AND sifra = ? LIMIT 1'
      )
        .bind(rawParam)
        .first<{ parent_sku: string }>();

      if (bySifra?.parent_sku) {
        rowsRes = await context.env.DB.prepare(
          `SELECT id, parent_sku, parent_naziv, ima_varijanti, broj_varijanti,
                  varijanta_tip, varijanta_vrednost, sifra, slika_kod, image_filename,
                  naziv_mk, naz_mat_original, prodcenad, kategorija, podkategorija,
                  pod_podkategorija, data_flag, aktiven, opis_mk,
                  COALESCE((SELECT pi.updated_at FROM product_images pi WHERE pi.slika_kod = products.slika_kod), '') AS custom_image_at
           FROM products
           WHERE aktiven = 1 AND parent_sku = ?`
        )
          .bind(bySifra.parent_sku)
          .all<ProductRow>();
        rows = rowsRes.results ?? [];
      }
    }

    if (rows.length === 0) {
      return errorResponse('Артиклот не е пронајден.', 404);
    }

    const first = rows.reduce((minRow, r) => (r.id < minRow.id ? r : minRow), rows[0]);
    const variants: ProductVariant[] = sortVariantsNaturally(
      rows.map((r) => ({
        id: r.id,
        sifra: r.sifra,
        slika_kod: r.slika_kod,
        image_filename: r.image_filename,
        varijanta_vrednost: r.varijanta_vrednost || '',
        naziv_mk: r.naziv_mk,
        prodcenad: Number(r.prodcenad) || 0,
        opis_mk: r.opis_mk || '',
        ...(r.custom_image_at ? { custom_image_at: r.custom_image_at } : {}),
      }))
    );

    const posPrices = variants.map((v) => v.prodcenad).filter((p) => p > 0);
    const allPrices = variants.map((v) => v.prodcenad);
    const minPrice =
      posPrices.length > 0
        ? Math.min(...posPrices)
        : allPrices.length > 0
          ? Math.min(...allPrices)
          : 0;
    const maxPrice = allPrices.length > 0 ? Math.max(...allPrices) : 0;

    const product: GroupedProduct = {
      parent_sku: first.parent_sku,
      parent_naziv: first.parent_naziv,
      ima_varijanti: variants.length > 1 ? 1 : 0,
      broj_varijanti: variants.length,
      varijanta_tip: first.varijanta_tip || '',
      min_price: minPrice,
      max_price: maxPrice,
      default_sifra: variants[0]?.sifra ?? first.sifra,
      default_slika_kod: variants[0]?.slika_kod ?? first.slika_kod,
      primary_slika_kod: first.slika_kod,
      ...(first.custom_image_at ? { primary_custom_image_at: first.custom_image_at } : {}),
      kategorija: first.kategorija,
      podkategorija: first.podkategorija,
      pod_podkategorija: first.pod_podkategorija,
      opis_mk: variants[0]?.opis_mk || first.opis_mk || '',
      variants,
    };

    const response = jsonResponse({ ok: true, product }, 200, {
      'Cache-Control': 'public, max-age=60, s-maxage=300',
    });
    putEdgeCachedResponse(context, context.request, response);
    return response;
  } catch (err) {
    console.error('GET /api/products/:parent_sku error:', err);
    return errorResponse('Грешка при вчитување на артиклот.', 500);
  }
};
