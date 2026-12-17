import {
  getClientIp,
  readBoundedJson,
  recordAdminAuditLog,
  stripControlChars,
} from '../../_security';
import {
  isD1QuotaError,
  purgeCatalogOverlayEdgeCache,
  recordProductDeleted,
  recordProductOverride,
} from '../../_shared/catalogFallback';
import { buildSearchText } from '../../_shared/search';
import {
  errorResponse,
  jsonResponse,
  type Env,
  type ProductRow,
} from '../../_shared/types';
import { requireAdminAuth } from '../_auth';

export const onRequestPatch: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    const id = Number.parseInt(String(context.params.id || ''), 10);
    if (!Number.isFinite(id) || id <= 0) {
      return errorResponse('Невалиден ID на артикл.', 400);
    }

    const parsed = await readBoundedJson<Record<string, unknown>>(
      context.request,
      50 * 1024
    );
    if (!parsed.ok) {
      return errorResponse(parsed.error, parsed.status);
    }
    const body = parsed.data;

    const updates: string[] = [];
    const bindings: (string | number)[] = [];

    if (body.prodcenad !== undefined) {
      const price =
        body.prodcenad === '' ||
        body.prodcenad === null ||
        typeof body.prodcenad === 'boolean'
          ? NaN
          : Number(body.prodcenad);
      if (!Number.isFinite(price) || price < 0 || price > 100_000_000) {
        return errorResponse('Цената мора да биде валиден ненегативен број.', 400);
      }
      updates.push('prodcenad = ?');
      bindings.push(price);
    }

    if (body.naziv_mk !== undefined) {
      const name =
        typeof body.naziv_mk === 'string' ? stripControlChars(body.naziv_mk).trim() : '';
      if (!name || name.length > 240) {
        return errorResponse('Називот мора да има 1–240 карактери.', 400);
      }
      updates.push('naziv_mk = ?');
      bindings.push(name);
    }

    if (body.parent_naziv !== undefined) {
      const pName =
        typeof body.parent_naziv === 'string'
          ? stripControlChars(body.parent_naziv).trim()
          : '';
      if (!pName || pName.length > 240) {
        return errorResponse('Основниот назив мора да има 1–240 карактери.', 400);
      }
      updates.push('parent_naziv = ?');
      bindings.push(pName);
    }

    if (body.aktiven !== undefined) {
      const active =
        body.aktiven === 1 || body.aktiven === true || body.aktiven === '1'
          ? 1
          : 0;
      updates.push('aktiven = ?');
      bindings.push(active);
    }

    if (body.kategorija !== undefined) {
      const kat = typeof body.kategorija === 'string' ? body.kategorija.trim() : '';
      if (!kat) return errorResponse('Категоријата не може да биде празна.', 400);
      updates.push('kategorija = ?');
      bindings.push(kat);
    }

    if (body.podkategorija !== undefined) {
      const pod =
        typeof body.podkategorija === 'string' ? body.podkategorija.trim() : '';
      if (!pod) return errorResponse('Поткатегоријата не може да биде празна.', 400);
      updates.push('podkategorija = ?');
      bindings.push(pod);
    }

    if (body.pod_podkategorija !== undefined) {
      const podpod =
        typeof body.pod_podkategorija === 'string'
          ? body.pod_podkategorija.trim()
          : '';
      if (!podpod) {
        return errorResponse('Под-поткатегоријата не може да биде празна.', 400);
      }
      updates.push('pod_podkategorija = ?');
      bindings.push(podpod);
    }

    if (body.sifra !== undefined) {
      const sifra =
        typeof body.sifra === 'string' ? stripControlChars(body.sifra).trim() : '';
      if (!sifra || sifra.length > 64) {
        return errorResponse('Шифрата мора да има 1–64 карактери.', 400);
      }
      updates.push('sifra = ?');
      bindings.push(sifra);
    }

    if (body.varijanta_tip !== undefined) {
      const vTip =
        typeof body.varijanta_tip === 'string'
          ? stripControlChars(body.varijanta_tip).trim().slice(0, 80)
          : '';
      updates.push('varijanta_tip = ?');
      bindings.push(vTip);
    }

    if (body.varijanta_vrednost !== undefined) {
      const vVal =
        typeof body.varijanta_vrednost === 'string'
          ? stripControlChars(body.varijanta_vrednost).trim().slice(0, 120)
          : '';
      updates.push('varijanta_vrednost = ?');
      bindings.push(vVal);
    }

    if (body.data_flag !== undefined) {
      const flag =
        typeof body.data_flag === 'string'
          ? stripControlChars(body.data_flag).trim().slice(0, 160)
          : '';
      updates.push('data_flag = ?');
      bindings.push(flag);
    }

    if (body.opis_mk !== undefined) {
      const opis =
        typeof body.opis_mk === 'string'
          ? stripControlChars(body.opis_mk).trim().slice(0, 2000)
          : '';
      updates.push('opis_mk = ?');
      bindings.push(opis);
    }

    if (updates.length === 0) {
      return errorResponse('Нема полиња за ажурирање.', 400);
    }

    bindings.push(id);
    const res = await context.env.DB.prepare(
      `UPDATE products SET ${updates.join(', ')} WHERE id = ?`
    )
      .bind(...bindings)
      .run();

    if ((res.meta?.changes ?? 0) === 0) {
      return errorResponse('Артиклот не е пронајден.', 404);
    }

    const product = await context.env.DB.prepare(
      `SELECT p.id, p.parent_sku, p.parent_naziv, p.ima_varijanti, p.broj_varijanti,
              p.varijanta_tip, p.varijanta_vrednost, p.sifra, p.slika_kod, p.image_filename,
              p.naziv_mk, p.naz_mat_original, p.prodcenad, p.kategorija, p.podkategorija,
              p.pod_podkategorija, p.data_flag, p.aktiven, p.opis_mk, p.image_status,
              COALESCE((SELECT pi.updated_at FROM product_images pi WHERE pi.slika_kod = p.slika_kod), '') AS custom_image_at,
              (SELECT p2.slika_kod FROM products p2 WHERE p2.parent_sku = p.parent_sku ORDER BY p2.id ASC LIMIT 1) AS fallback_slika_kod,
              COALESCE((SELECT pi2.updated_at FROM product_images pi2 WHERE pi2.slika_kod = (SELECT p2.slika_kod FROM products p2 WHERE p2.parent_sku = p.parent_sku ORDER BY p2.id ASC LIMIT 1)), '') AS fallback_custom_image_at
       FROM products p WHERE p.id = ?`
    )
      .bind(id)
      .first<ProductRow>();

    if (product) {
      const nextSearch = buildSearchText([
        product.sifra,
        product.parent_sku,
        product.parent_naziv,
        product.naziv_mk,
        product.naz_mat_original,
        product.varijanta_vrednost,
        product.kategorija,
        product.podkategorija,
        product.pod_podkategorija,
      ]);
      await context.env.DB.prepare('UPDATE products SET search_text = ? WHERE id = ?')
        .bind(nextSearch, id)
        .run();
      await recordProductOverride(context.env.DB, product);
      await purgeCatalogOverlayEdgeCache(context.request.url);
      await recordAdminAuditLog(
        context.env.DB,
        'product_update',
        `product:${id}:${product.sifra}`,
        getClientIp(context.request)
      );
    }

    return jsonResponse({ ok: true, product }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    if (isD1QuotaError(err)) {
      return errorResponse(
        'Дневниот бесплатен лимит на Cloudflare D1 базата е исполнет за денес (се ресетира автоматски во 01:00 по полноќ).',
        503
      );
    }
    console.error('PATCH /api/admin/products/:id error:', err);
    return errorResponse('Грешка при ажурирање на артиклот.', 500);
  }
};

export const onRequestDelete: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    const id = Number.parseInt(String(context.params.id || ''), 10);
    if (!Number.isFinite(id) || id <= 0) {
      return errorResponse('Невалиден ID на артикл.', 400);
    }

    const existing = await context.env.DB.prepare(
      'SELECT id, parent_sku, slika_kod FROM products WHERE id = ?'
    )
      .bind(id)
      .first<{ id: number; parent_sku: string; slika_kod: string }>();

    if (!existing) {
      return errorResponse('Артиклот не е пронајден.', 404);
    }

    await context.env.DB.prepare('DELETE FROM products WHERE id = ?')
      .bind(id)
      .run();
    await recordProductDeleted(context.env.DB, id);
    await purgeCatalogOverlayEdgeCache(context.request.url);
    await recordAdminAuditLog(
      context.env.DB,
      'product_delete',
      `product:${id}:${existing.slika_kod}`,
      getClientIp(context.request)
    );

    // Recalculate broj_varijanti / ima_varijanti for any remaining siblings sharing parent_sku
    if (existing.parent_sku) {
      const remRow = await context.env.DB.prepare(
        'SELECT COUNT(*) AS cnt FROM products WHERE parent_sku = ?'
      )
        .bind(existing.parent_sku)
        .first<{ cnt: number }>();
      const remCount = Number(remRow?.cnt ?? 0);
      if (remCount > 0) {
        await context.env.DB.prepare(
          'UPDATE products SET broj_varijanti = ?, ima_varijanti = ? WHERE parent_sku = ?'
        )
          .bind(remCount, remCount > 1 ? 1 : 0, existing.parent_sku)
          .run();
      }
    }

    // Delete custom image from D1 product_images if present
    if (existing.slika_kod) {
      try {
        await context.env.DB.prepare('DELETE FROM product_images WHERE slika_kod = ?')
          .bind(existing.slika_kod)
          .run();
      } catch (d1ImgErr) {
        console.warn('Non-fatal D1 product_images delete error:', d1ImgErr);
      }
    }

    // Delete image from R2 if bucket binding is configured
    if (context.env.IMAGES && existing.slika_kod) {
      try {
        await context.env.IMAGES.delete(`${existing.slika_kod}.webp`);
      } catch (r2Err) {
        console.warn('Non-fatal R2 delete error:', r2Err);
      }
    }

    return jsonResponse(
      {
        ok: true,
        deletedId: id,
        deletedSlikaKod: existing.slika_kod,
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
    console.error('DELETE /api/admin/products/:id error:', err);
    return errorResponse('Грешка при бришење на артиклот.', 500);
  }
};
