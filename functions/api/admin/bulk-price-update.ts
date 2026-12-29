import {
  getClientIp,
  readBoundedJson,
  recordAdminAuditLog,
} from '../_security';
import {
  hasCatalogStore,
  isValidShardId,
  mutateShardWithRetry,
  readCatalogJson,
  type SifraShardIndex,
} from '../_r2Catalog';
import { errorResponse, jsonResponse, type Env } from '../_shared/types';
import { requireAdminAuth } from './_auth';

interface PriceUpdateEntry {
  sifra: string;
  prodcenad: number;
}

function parseCsvUpdates(csvText: string): PriceUpdateEntry[] {
  const lines = csvText.split(/\r?\n/);
  const updates: PriceUpdateEntry[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const parts = line.includes(';') ? line.split(';') : line.split(',');
    if (parts.length < 2) continue;
    const sifra = parts[0].replace(/^["']|["']$/g, '').trim();
    const rawPrice = parts[1]
      .replace(/^["']|["']$/g, '')
      .trim()
      .replace(',', '.');
    if (
      !sifra ||
      sifra.toLowerCase() === 'sifra' ||
      sifra.toLowerCase() === 'шифра'
    ) {
      continue;
    }
    const price = Number(rawPrice);
    if (!Number.isFinite(price) || price < 0 || price > 100_000_000) {
      continue;
    }
    updates.push({ sifra, prodcenad: price });
  }
  return updates;
}

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const authError = await requireAdminAuth(context.request, context.env);
  if (authError) return authError;

  try {
    if (!hasCatalogStore(context.env)) {
      return errorResponse('Складиштето за каталог не е поврзано.', 503);
    }

    const contentType = (context.request.headers.get('Content-Type') || '').toLowerCase();
    let updates: PriceUpdateEntry[] = [];

    if (contentType.includes('application/json')) {
      const parsed = await readBoundedJson<{
        csv?: unknown;
        updates?: unknown;
      }>(context.request, 2 * 1024 * 1024);
      if (!parsed.ok) {
        return errorResponse(parsed.error, parsed.status);
      }

      if (typeof parsed.data.csv === 'string') {
        updates = parseCsvUpdates(parsed.data.csv);
      } else if (Array.isArray(parsed.data.updates)) {
        for (const item of parsed.data.updates) {
          if (!item || typeof item !== 'object') continue;
          const rec = item as Record<string, unknown>;
          const sifra = typeof rec.sifra === 'string' ? rec.sifra.trim() : '';
          const price = Number(rec.prodcenad);
          if (
            sifra &&
            sifra.length <= 64 &&
            Number.isFinite(price) &&
            price >= 0 &&
            price <= 100_000_000
          ) {
            updates.push({ sifra, prodcenad: price });
          }
        }
      }
    } else {
      const text = await context.request.text();
      if (text.length > 2 * 1024 * 1024) {
        return errorResponse('Фајлот е преголем (максимум 2MB).', 413);
      }
      updates = parseCsvUpdates(text);
    }

    if (updates.length === 0) {
      return errorResponse('Нема валидни редови за ажурирање на цени.', 400);
    }

    const idxRes = await readCatalogJson<SifraShardIndex>(
      context.env,
      'sifra_index.json'
    );
    const index = idxRes?.data ?? {};

    // Group incoming updates by target shard so we only mutate affected shards
    const byShard = new Map<string, Map<string, number>>();
    let notFound = 0;

    for (const u of updates) {
      const sid = index[u.sifra] || index[u.sifra.toLowerCase()];
      if (!sid || !isValidShardId(sid)) {
        notFound += 1;
        continue;
      }
      let map = byShard.get(sid);
      if (!map) {
        map = new Map();
        byShard.set(sid, map);
      }
      map.set(u.sifra, u.prodcenad);
      map.set(u.sifra.toLowerCase(), u.prodcenad);
    }

    let updatedRows = 0;
    const touchedShards = Array.from(byShard.keys());

    for (let i = 0; i < touchedShards.length; i += 4) {
      const batch = touchedShards.slice(i, i + 4);
      const counts = await Promise.all(
        batch.map(async (shardId) => {
          const priceMap = byShard.get(shardId)!;
          const { result } = await mutateShardWithRetry<number>(
            context.env,
            shardId,
            (rows) => {
              let changedCount = 0;
              for (const r of rows) {
                const nextPrice =
                  priceMap.get(r.sifra) ?? priceMap.get(r.sifra.toLowerCase());
                if (nextPrice !== undefined && r.prodcenad !== nextPrice) {
                  r.prodcenad = nextPrice;
                  changedCount += 1;
                }
              }
              return { changed: changedCount > 0, result: changedCount };
            }
          );
          return result;
        })
      );
      for (const c of counts) updatedRows += c;
    }

    await recordAdminAuditLog(
      context.env.DB,
      'bulk_price_update',
      `updated:${updatedRows},shards:${touchedShards.length}`,
      getClientIp(context.request)
    ).catch(() => null);

    return jsonResponse(
      {
        ok: true,
        updatedRows,
        touchedShards: touchedShards.length,
        notFound,
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  } catch (err) {
    console.error('POST /api/admin/bulk-price-update error:', err);
    return errorResponse('Грешка при масовно ажурирање на цените.', 500);
  }
};
