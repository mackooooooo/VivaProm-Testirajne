import {
  getClientIp,
  readBoundedJson,
  recordAdminAuditLog,
  stripControlChars,
} from '../../_security';
import {
  deleteUploadedProductImage,
  hasCatalogStore,
  mutateShardWithRetry,
  recalcParentVariantsInShard,
  resolveShardForIdentifier,
  shardRecordToProductRow,
  type ShardSkuRecord,
} from '../../_r2Catalog';
import {
  errorResponse,
  jsonResponse,
  type Env,
  type ProductRow,
} from '../../_shared/types';
import { requireAdminAuth } from '../_auth';

function matchRecord(r: ShardSkuRecord, rawParam: string, numericId: number): boolean {
  if (numericId > 0 && r.id === numericId) return true;
  if (r.slika_kod === rawParam || r.sifra === rawParam) return true;
  return false;
}

export const onRequestPatch: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    if (!hasCatalogStore(context.env)) {
      return errorResponse('Складиштето за каталог не е поврзано.', 503);
    }

    const rawParam = decodeURIComponent(String(context.params.id || '')).trim();
    if (!rawParam || rawParam.length > 80) {
      return errorResponse('Невалиден ID или slika_kod на артикл.', 400);
    }
    const numericId = /^\d+$/.test(rawParam) ? Number.parseInt(rawParam, 10) : 0;

    const parsed = await readBoundedJson<Record<string, unknown>>(
      context.request,
      50 * 1024
    );
    if (!parsed.ok) {
      return errorResponse(parsed.error, parsed.status);
    }
    const body = parsed.data;

    // Validate all supplied fields strictly before touching storage
    let nextPrice: number | undefined;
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
      nextPrice = price;
    }

    let nextNaziv: string | undefined;
    if (body.naziv_mk !== undefined) {
      const name =
        typeof body.naziv_mk === 'string'
          ? stripControlChars(body.naziv_mk).trim()
          : '';
      if (!name || name.length > 240) {
        return errorResponse('Називот мора да има 1–240 карактери.', 400);
      }
      nextNaziv = name;
    }

    let nextParentNaziv: string | undefined;
    if (body.parent_naziv !== undefined) {
      const pName =
        typeof body.parent_naziv === 'string'
          ? stripControlChars(body.parent_naziv).trim()
          : '';
      if (!pName || pName.length > 240) {
        return errorResponse('Основниот назив мора да има 1–240 карактери.', 400);
      }
      nextParentNaziv = pName;
    }

    let nextAktiven: number | undefined;
    if (body.aktiven !== undefined) {
      nextAktiven =
        body.aktiven === 1 || body.aktiven === true || body.aktiven === '1'
          ? 1
          : 0;
    }

    const activateAllVariants =
      body.activate_all_variants === true || body.activate_all_variants === 1;

    let nextKat: string | undefined;
    if (body.kategorija !== undefined) {
      const kat = typeof body.kategorija === 'string' ? body.kategorija.trim() : '';
      if (!kat) return errorResponse('Категоријата не може да биде празна.', 400);
      nextKat = kat;
    }

    let nextPod: string | undefined;
    if (body.podkategorija !== undefined) {
      const pod =
        typeof body.podkategorija === 'string' ? body.podkategorija.trim() : '';
      if (!pod) return errorResponse('Поткатегоријата не може да биде празна.', 400);
      nextPod = pod;
    }

    let nextPodPod: string | undefined;
    if (body.pod_podkategorija !== undefined) {
      const podpod =
        typeof body.pod_podkategorija === 'string'
          ? body.pod_podkategorija.trim()
          : '';
      if (!podpod) {
        return errorResponse('Под-поткатегоријата не може да биде празна.', 400);
      }
      nextPodPod = podpod;
    }

    let nextSifra: string | undefined;
    if (body.sifra !== undefined) {
      const sifra =
        typeof body.sifra === 'string' ? stripControlChars(body.sifra).trim() : '';
      if (!sifra || sifra.length > 64) {
        return errorResponse('Шифрата мора да има 1–64 карактери.', 400);
      }
      nextSifra = sifra;
    }

    let nextVTip: string | undefined;
    if (body.varijanta_tip !== undefined) {
      nextVTip =
        typeof body.varijanta_tip === 'string'
          ? stripControlChars(body.varijanta_tip).trim().slice(0, 80)
          : '';
    }

    let nextVVal: string | undefined;
    if (body.varijanta_vrednost !== undefined) {
      nextVVal =
        typeof body.varijanta_vrednost === 'string'
          ? stripControlChars(body.varijanta_vrednost).trim().slice(0, 120)
          : '';
    }

    let nextFlag: string | undefined;
    if (body.data_flag !== undefined) {
      nextFlag =
        typeof body.data_flag === 'string'
          ? stripControlChars(body.data_flag).trim().slice(0, 160)
          : '';
    }

    let nextOpis: string | undefined;
    if (body.opis_mk !== undefined) {
      nextOpis =
        typeof body.opis_mk === 'string'
          ? stripControlChars(body.opis_mk).trim().slice(0, 2000)
          : '';
    }

    const hasAnyUpdate =
      nextPrice !== undefined ||
      nextNaziv !== undefined ||
      nextParentNaziv !== undefined ||
      nextAktiven !== undefined ||
      activateAllVariants ||
      nextKat !== undefined ||
      nextPod !== undefined ||
      nextPodPod !== undefined ||
      nextSifra !== undefined ||
      nextVTip !== undefined ||
      nextVVal !== undefined ||
      nextFlag !== undefined ||
      nextOpis !== undefined;

    if (!hasAnyUpdate) {
      return errorResponse('Нема полиња за ажурирање.', 400);
    }

    const resolved = await resolveShardForIdentifier(context.env, rawParam);
    if (!resolved) {
      return errorResponse('Артиклот не е пронајден.', 404);
    }

    const { shardId } = resolved;

    const { result } = await mutateShardWithRetry<{
      product: ProductRow | null;
      activatedVariantsCount: number;
    }>(context.env, shardId, (rows) => {
      const target = rows.find((r) => matchRecord(r, rawParam, numericId));
      if (!target) {
        return { changed: false, result: { product: null, activatedVariantsCount: 0 } };
      }

      const oldSifra = target.sifra;
      if (nextPrice !== undefined) target.prodcenad = nextPrice;
      if (nextNaziv !== undefined) target.naziv_mk = nextNaziv;
      if (nextParentNaziv !== undefined) target.parent_naziv = nextParentNaziv;
      if (nextAktiven !== undefined) target.aktiven = nextAktiven;
      if (nextKat !== undefined) target.kategorija = nextKat;
      if (nextPod !== undefined) target.podkategorija = nextPod;
      if (nextPodPod !== undefined) target.pod_podkategorija = nextPodPod;
      if (nextSifra !== undefined) target.sifra = nextSifra;
      if (nextVTip !== undefined) target.varijanta_tip = nextVTip;
      if (nextVVal !== undefined) target.varijanta_vrednost = nextVVal;
      if (nextFlag !== undefined) target.data_flag = nextFlag;
      if (nextOpis !== undefined) target.opis_mk = nextOpis;

      let activatedVariantsCount = 0;
      if (activateAllVariants) {
        for (const sib of rows) {
          if (sib.parent_sku === target.parent_sku) {
            sib.aktiven = 1;
            activatedVariantsCount += 1;
          }
        }
      }

      const indexUpdates =
        nextSifra && nextSifra !== oldSifra
          ? {
              remove: [oldSifra, oldSifra.toLowerCase()],
              set: {
                [nextSifra]: shardId,
                [nextSifra.toLowerCase()]: shardId,
              },
            }
          : undefined;

      return {
        changed: true,
        result: {
          product: shardRecordToProductRow(target, rows),
          activatedVariantsCount,
        },
        indexUpdates,
      };
    });

    if (!result.product) {
      return errorResponse('Артиклот не е пронајден.', 404);
    }

    await recordAdminAuditLog(
      context.env.DB,
      activateAllVariants ? 'product_activate_all_variants' : 'product_update',
      `product:${result.product.id}:${result.product.sifra}`,
      getClientIp(context.request)
    ).catch(() => null);

    return jsonResponse(
      {
        ok: true,
        product: result.product,
        activatedVariantsCount: result.activatedVariantsCount,
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  } catch (err) {
    console.error('PATCH /api/admin/products/:id error:', err);
    return errorResponse('Грешка при ажурирање на артиклот.', 500);
  }
};

export const onRequestDelete: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    if (!hasCatalogStore(context.env)) {
      return errorResponse('Складиштето за каталог не е поврзано.', 503);
    }

    const rawParam = decodeURIComponent(String(context.params.id || '')).trim();
    if (!rawParam || rawParam.length > 80) {
      return errorResponse('Невалиден ID или slika_kod на артикл.', 400);
    }
    const numericId = /^\d+$/.test(rawParam) ? Number.parseInt(rawParam, 10) : 0;

    const resolved = await resolveShardForIdentifier(context.env, rawParam);
    if (!resolved) {
      return errorResponse('Артиклот не е пронајден.', 404);
    }

    const { shardId } = resolved;

    const { result: deleted } = await mutateShardWithRetry<ShardSkuRecord | null>(
      context.env,
      shardId,
      (rows) => {
        const idx = rows.findIndex((r) => matchRecord(r, rawParam, numericId));
        if (idx === -1) {
          return { changed: false, result: null };
        }
        const [removed] = rows.splice(idx, 1);
        recalcParentVariantsInShard(rows, removed.parent_sku);

        return {
          changed: true,
          result: removed,
          indexUpdates: {
            remove: [
              removed.sifra,
              removed.sifra.toLowerCase(),
              `sk:${removed.slika_kod}`,
              `id:${removed.id}`,
            ],
          },
        };
      }
    );

    if (!deleted) {
      return errorResponse('Артиклот не е пронајден.', 404);
    }

    // Delete uploaded image from R2 / KV if present
    await deleteUploadedProductImage(context.env, deleted.slika_kod, deleted.img_v);

    await recordAdminAuditLog(
      context.env.DB,
      'product_delete',
      `product:${deleted.id}:${deleted.slika_kod}`,
      getClientIp(context.request)
    ).catch(() => null);

    return jsonResponse(
      {
        ok: true,
        deletedId: deleted.id,
        deletedSlikaKod: deleted.slika_kod,
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  } catch (err) {
    console.error('DELETE /api/admin/products/:id error:', err);
    return errorResponse('Грешка при бришење на артиклот.', 500);
  }
};
