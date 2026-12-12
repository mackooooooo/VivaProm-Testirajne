import { requireAdminAuth } from '../../_shared/auth';
import {
  errorResponse,
  jsonResponse,
  type Env,
  type ProductRow,
} from '../../_shared/types';

export const onRequestPatch: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    const id = Number.parseInt(String(context.params.id || ''), 10);
    if (!Number.isFinite(id) || id <= 0) {
      return errorResponse('Невалиден ID на артикл.', 400);
    }

    const body = (await context.request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body) {
      return errorResponse('Невалидно барање.', 400);
    }

    const updates: string[] = [];
    const bindings: (string | number)[] = [];

    if (body.prodcenad !== undefined) {
      const price = Number(body.prodcenad);
      if (!Number.isFinite(price) || price < 0) {
        return errorResponse('Цената мора да биде ненегативен број.', 400);
      }
      updates.push('prodcenad = ?');
      bindings.push(price);
    }

    if (body.naziv_mk !== undefined) {
      const name = typeof body.naziv_mk === 'string' ? body.naziv_mk.trim() : '';
      if (!name) return errorResponse('Називот не може да биде празен.', 400);
      updates.push('naziv_mk = ?');
      bindings.push(name);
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
      const sifra = typeof body.sifra === 'string' ? body.sifra.trim() : '';
      if (!sifra) return errorResponse('Шифрата не може да биде празна.', 400);
      updates.push('sifra = ?');
      bindings.push(sifra);
    }

    if (body.data_flag !== undefined) {
      const flag = typeof body.data_flag === 'string' ? body.data_flag.trim() : '';
      updates.push('data_flag = ?');
      bindings.push(flag);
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
      `SELECT id, parent_sku, parent_naziv, ima_varijanti, broj_varijanti,
              varijanta_tip, varijanta_vrednost, sifra, slika_kod, image_filename,
              naziv_mk, naz_mat_original, prodcenad, kategorija, podkategorija,
              pod_podkategorija, data_flag, aktiven
       FROM products WHERE id = ?`
    )
      .bind(id)
      .first<ProductRow>();

    return jsonResponse({ ok: true, product }, 200, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    console.error('PATCH /api/admin/products/:id error:', err);
    return errorResponse('Грешка при ажурирање на артиклот.', 500);
  }
};
