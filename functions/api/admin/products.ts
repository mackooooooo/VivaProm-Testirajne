import {
  getClientIp,
  readBoundedJson,
  recordAdminAuditLog,
  stripControlChars,
} from '../_security';
import {
  getShardId,
  hasCatalogStore,
  mutateShardWithRetry,
  readCatalogJson,
  recalcParentVariantsInShard,
  shardRecordToProductRow,
  writeCatalogJson,
  type CatalogMeta,
  type ShardSkuRecord,
  type SifraShardIndex,
} from '../_r2Catalog';
import { generateAutoDescription } from '../_shared/description';
import {
  errorResponse,
  jsonResponse,
  type Env,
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

function generateUniqueSlikaKod(
  baseInput: string,
  index: SifraShardIndex
): string {
  const base = sanitizeSlikaKodBase(baseInput);
  if (!index[`sk:${base}`]) return base;

  for (let suffix = 2; suffix < 1000; suffix++) {
    const candidate = `${base}-${suffix}`;
    if (!index[`sk:${candidate}`]) return candidate;
  }
  return `${base}-${Date.now()}`;
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  // Admin UI loads all 20 shards directly via /api/admin/catalog/meta + /api/admin/catalog/shard/:id
  // Keep lightweight GET /api/admin/products compatible for single-SKU lookups without scanning all 20 shards!
  try {
    if (!hasCatalogStore(context.env)) {
      return errorResponse('Складиштето за каталог не е поврзано.', 503);
    }

    const url = new URL(context.request.url);
    const q = url.searchParams.get('q')?.trim() || '';
    const metaRes = await readCatalogJson<CatalogMeta>(
      context.env,
      'catalog_meta.json'
    );
    const total = metaRes?.data?.totalSkus ?? 0;

    if (q) {
      const idxRes = await readCatalogJson<SifraShardIndex>(
        context.env,
        'sifra_index.json'
      );
      const shardId =
        idxRes?.data?.[q] ||
        idxRes?.data?.[q.toLowerCase()] ||
        idxRes?.data?.[`sk:${q}`];
      if (shardId) {
        const shardRes = await readCatalogJson<ShardSkuRecord[]>(
          context.env,
          `shards/${shardId}.json`
        );
        const rows = (shardRes?.data ?? []).filter(
          (r) =>
            r.sifra.toLowerCase().includes(q.toLowerCase()) ||
            r.slika_kod.toLowerCase().includes(q.toLowerCase()) ||
            r.parent_sku.toLowerCase().includes(q.toLowerCase())
        );
        return jsonResponse(
          {
            ok: true,
            items: rows.map((r) => shardRecordToProductRow(r, shardRes?.data)),
            total: rows.length,
            page: 1,
            totalPages: 1,
          },
          200,
          { 'Cache-Control': 'no-store' }
        );
      }
    }

    return jsonResponse(
      {
        ok: true,
        items: [],
        total,
        page: 1,
        totalPages: Math.max(1, Math.ceil(total / 30)),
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
    if (!hasCatalogStore(context.env)) {
      return errorResponse('Складиштето за каталог не е поврзано.', 503);
    }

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
    const aktiven =
      body.aktiven === 0 || body.aktiven === false || body.aktiven === '0' ? 0 : 1;

    if (!sifra || sifra.length > 64) {
      return errorResponse('Внесете валидна шифра (1–64 карактери).', 400);
    }
    if (!naziv_mk || naziv_mk.length > 240) {
      return errorResponse('Внесете назив на производот (1–240 карактери).', 400);
    }
    if (!Number.isFinite(rawPrice) || rawPrice < 0 || rawPrice > 100_000_000) {
      return errorResponse('Внесете валидна ненегативна цена во МКД.', 400);
    }
    if (!kategorija || !podkategorija || !pod_podkategorija) {
      return errorResponse(
        'Изберете главна категорија, поткатегорија и под-поткатегорија.',
        400
      );
    }

    const [idxRes, metaRes] = await Promise.all([
      readCatalogJson<SifraShardIndex>(context.env, 'sifra_index.json'),
      readCatalogJson<CatalogMeta>(context.env, 'catalog_meta.json'),
    ]);

    const index = idxRes?.data ?? {};
    const slika_kod = generateUniqueSlikaKod(sifra, index);
    const image_filename = `${slika_kod}.webp`;

    const requestedParentSku =
      typeof body.parent_sku === 'string' ? body.parent_sku.trim() : '';
    const varijanta_tip =
      typeof body.varijanta_tip === 'string'
        ? stripControlChars(body.varijanta_tip).trim().slice(0, 80)
        : '';
    const varijanta_vrednost =
      typeof body.varijanta_vrednost === 'string'
        ? stripControlChars(body.varijanta_vrednost).trim().slice(0, 120)
        : '';
    const rawOpisMk =
      typeof body.opis_mk === 'string'
        ? stripControlChars(body.opis_mk).trim().slice(0, 2000)
        : '';

    const parent_sku = requestedParentSku || slika_kod;
    const shardId = getShardId(parent_sku);
    const nextId = Math.max(
      Number(metaRes?.data?.nextId ?? 0),
      (metaRes?.data?.totalSkus ?? 15000) + 20
    );

    const { result: createdProduct, meta: updatedMeta } =
      await mutateShardWithRetry(context.env, shardId, (rows) => {
        let parent_naziv = naziv_mk;
        let resolvedTip = varijanta_tip;
        let inheritedImgV = 0;

        if (requestedParentSku) {
          const existingSibling = rows.find(
            (r) => r.parent_sku === requestedParentSku
          );
          if (existingSibling) {
            parent_naziv = existingSibling.parent_naziv || existingSibling.naziv_mk;
            if (!resolvedTip && existingSibling.varijanta_tip) {
              resolvedTip = existingSibling.varijanta_tip;
            }
            if (existingSibling.img_v > 0) {
              inheritedImgV = existingSibling.img_v;
            }
          }
        }

        const opis_mk =
          rawOpisMk ||
          generateAutoDescription({
            naziv_mk,
            kategorija,
            podkategorija,
            pod_podkategorija,
            varijanta_vrednost,
          });

        const newRecord: ShardSkuRecord = {
          id: nextId,
          parent_sku,
          parent_naziv,
          ima_varijanti: 0,
          broj_varijanti: 1,
          varijanta_tip: resolvedTip,
          varijanta_vrednost,
          sifra,
          slika_kod,
          image_filename,
          naziv_mk,
          naz_mat_original,
          prodcenad: rawPrice,
          kategorija,
          podkategorija,
          pod_podkategorija,
          opis_mk,
          data_flag: '',
          aktiven,
          image_status: inheritedImgV > 0 ? 'verified' : 'missing',
          img_v: 0,
        };

        rows.push(newRecord);
        recalcParentVariantsInShard(rows, parent_sku);

        return {
          changed: true,
          result: shardRecordToProductRow(newRecord, rows),
          indexUpdates: {
            set: {
              [sifra]: shardId,
              [sifra.toLowerCase()]: shardId,
              [`sk:${slika_kod}`]: shardId,
              [`id:${nextId}`]: shardId,
            },
          },
        };
      });

    // Advance nextId in catalog_meta.json
    if (updatedMeta) {
      updatedMeta.nextId = nextId + 1;
      await writeCatalogJson(context.env, 'catalog_meta.json', updatedMeta);
    }

    // Best-effort audit log (never blocks product creation even if D1 is at quota)
    await recordAdminAuditLog(
      context.env.DB,
      'product_create',
      `product:${createdProduct.id}:${createdProduct.sifra}`,
      getClientIp(context.request)
    ).catch(() => null);

    return jsonResponse(
      { ok: true, product: createdProduct, shardId },
      201,
      { 'Cache-Control': 'no-store' }
    );
  } catch (err) {
    console.error('POST /api/admin/products error:', err);
    return errorResponse('Грешка при креирање на артикл.', 500);
  }
};
