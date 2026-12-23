#!/usr/bin/env node
/**
 * Complete R2 migration & seeding script for Viva Prom (0 KV, 0 D1 catalog/orders).
 *
 * Preserves 100% of live owner edits, active flags, custom descriptions, `img_v`,
 * uploaded WebP photos, and existing orders when given `--from-backup <dir>`,
 * or falls back cleanly to `vivaprom_products_v3.csv` / `vivaprom_products_v2.csv`.
 *
 * Generates and uploads to Cloudflare R2:
 *   vivaprom-data (PRIVATE):
 *     - shards/00.json .. shards/19.json
 *     - public_shards/00.json .. public_shards/19.json
 *     - sifra_index.json
 *     - catalog_meta.json
 *     - orders/items/{orderId}.json + orders/index.json
 *     - inquiries/index.json
 *     - security/blocked_contacts.json
 *   vivaprom-images (PUBLIC):
 *     - {slika_kod}.webp (all owner-uploaded photos from backup)
 *
 * Usage:
 *   node scripts/migrate_all_to_r2.mjs --local --from-backup "<backup_dir>"
 *   node scripts/migrate_all_to_r2.mjs --remote --from-backup "<backup_dir>"
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = process.cwd();
const SHARD_COUNT = 20;
const ALL_SHARD_IDS = Array.from({ length: SHARD_COUNT }, (_, i) =>
  String(i).padStart(2, '0')
);

const R2_DATA_BUCKET = 'vivaprom-data';
const R2_IMAGES_BUCKET = 'vivaprom-images';

const MAIN_CATEGORY_ORDER = [
  'Наши производи',
  'Алати и машини',
  'Градина и двор',
  'Водовод, канализација и црева',
  'Шрафовска стока и оков',
  'Електроматеријали и осветлување',
  'Бои, лепаци и молерски прибор',
  'Градежни материјали, метали и подови',
  'Бања, санитарија и греење',
  'ХТЗ опрема и скали',
  'Домаќинство и организација',
];

const STATUS_PRIORITY = {
  missing: 0,
  uncertain: 1,
  universal: 2,
  verified: 3,
};

function getShardId(parentSku) {
  const input = String(parentSku || '').trim();
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return String(hash % SHARD_COUNT).padStart(2, '0');
}

function normalizeImageStatus(val) {
  if (
    val === 'verified' ||
    val === 'uncertain' ||
    val === 'universal' ||
    val === 'missing'
  ) {
    return val;
  }
  return 'uncertain';
}

function sortVariantsNaturally(variants) {
  const collator = new Intl.Collator('mk', { numeric: true, sensitivity: 'base' });
  return [...variants].sort((a, b) => {
    const numA = parseFloat(
      (a.varijanta_vrednost || '').replace(',', '.').match(/\d+(\.\d+)?/)?.[0] ?? ''
    );
    const numB = parseFloat(
      (b.varijanta_vrednost || '').replace(',', '.').match(/\d+(\.\d+)?/)?.[0] ?? ''
    );
    if (!Number.isNaN(numA) && !Number.isNaN(numB) && numA !== numB) {
      return numA - numB;
    }
    const cmp = collator.compare(
      a.varijanta_vrednost || a.naziv_mk,
      b.varijanta_vrednost || b.naziv_mk
    );
    return cmp !== 0 ? cmp : a.id - b.id;
  });
}

function buildPublicShardGroups(rows) {
  const activeRows = rows.filter((r) => Number(r.aktiven) === 1);
  if (activeRows.length === 0) return [];

  const buckets = new Map();
  for (const r of activeRows) {
    const list = buckets.get(r.parent_sku);
    if (list) list.push(r);
    else buckets.set(r.parent_sku, [r]);
  }

  const allParentPrimary = new Map();
  for (const r of rows) {
    const iv = Number(r.img_v) || 0;
    const cur = allParentPrimary.get(r.parent_sku);
    if (!cur) {
      allParentPrimary.set(r.parent_sku, {
        minId: r.id,
        minSlikaKod: r.slika_kod,
        customSlikaKod: iv > 0 ? r.slika_kod : '',
        customImgV: iv,
      });
    } else {
      if (r.id < cur.minId) {
        cur.minId = r.id;
        cur.minSlikaKod = r.slika_kod;
      }
      if (iv > cur.customImgV) {
        cur.customImgV = iv;
        cur.customSlikaKod = r.slika_kod;
      }
    }
  }

  const groups = [];
  for (const [parentSku, list] of buckets.entries()) {
    let first = list[0];
    for (let i = 1; i < list.length; i++) {
      if (list[i].id < first.id) first = list[i];
    }

    const parentMeta = allParentPrimary.get(parentSku);
    const primarySlikaKod =
      parentMeta && parentMeta.customImgV > 0
        ? parentMeta.customSlikaKod
        : parentMeta?.minSlikaKod || first.slika_kod;
    const primaryImgV =
      parentMeta && parentMeta.customImgV > 0 ? parentMeta.customImgV : 0;

    const variants = sortVariantsNaturally(
      list.map((r) => {
        const iv = Number(r.img_v) || 0;
        return {
          id: r.id,
          sifra: r.sifra,
          slika_kod: r.slika_kod,
          image_filename: r.image_filename || `${r.slika_kod}.webp`,
          varijanta_vrednost: r.varijanta_vrednost || '',
          naziv_mk: r.naziv_mk,
          prodcenad: Number(r.prodcenad) || 0,
          ...(r.opis_mk ? { opis_mk: r.opis_mk } : {}),
          ...(iv > 0 ? { img_v: iv, custom_image_at: String(iv) } : {}),
        };
      })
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

    const kIdxRaw = MAIN_CATEGORY_ORDER.indexOf(first.kategorija);
    const kIdx = kIdxRaw === -1 ? MAIN_CATEGORY_ORDER.length : kIdxRaw;

    groups.push({
      kIdx,
      firstId: first.id,
      group: {
        parent_sku: parentSku,
        parent_naziv: first.parent_naziv || first.naziv_mk,
        ima_varijanti: variants.length > 1 ? 1 : 0,
        broj_varijanti: variants.length,
        varijanta_tip: first.varijanta_tip || '',
        min_price: minPrice,
        max_price: maxPrice,
        default_sifra: variants[0].sifra,
        default_slika_kod: variants[0].slika_kod,
        primary_slika_kod: primarySlikaKod,
        ...(primaryImgV > 0
          ? { primary_img_v: primaryImgV, primary_custom_image_at: String(primaryImgV) }
          : {}),
        kategorija: first.kategorija,
        podkategorija: first.podkategorija,
        pod_podkategorija: first.pod_podkategorija,
        ...(variants[0].opis_mk ? { opis_mk: variants[0].opis_mk } : {}),
        variants,
      },
    });
  }

  groups.sort((a, b) => a.kIdx - b.kIdx || a.firstId - b.firstId);
  return groups.map((g) => g.group);
}

function computeShardStats(rows) {
  const parentStatus = new Map();
  const activeParents = new Set();
  let activeSkus = 0;
  let flaggedCount = 0;
  const catParents = new Map();

  for (const r of rows) {
    const st = normalizeImageStatus(r.image_status);
    const prev = parentStatus.get(r.parent_sku);
    if (!prev || STATUS_PRIORITY[st] < STATUS_PRIORITY[prev]) {
      parentStatus.set(r.parent_sku, st);
    }
    if (r.data_flag && r.data_flag.trim()) flaggedCount += 1;

    if (Number(r.aktiven) === 1) {
      activeSkus += 1;
      activeParents.add(r.parent_sku);

      let pMap = catParents.get(r.kategorija);
      if (!pMap) {
        pMap = new Map();
        catParents.set(r.kategorija, pMap);
      }
      let ppMap = pMap.get(r.podkategorija);
      if (!ppMap) {
        ppMap = new Map();
        pMap.set(r.podkategorija, ppMap);
      }
      let leaf = ppMap.get(r.pod_podkategorija);
      if (!leaf) {
        leaf = { parents: new Set(), skus: 0 };
        ppMap.set(r.pod_podkategorija, leaf);
      }
      leaf.parents.add(r.parent_sku);
      leaf.skus += 1;
    }
  }

  let missingImages = 0;
  let uncertainImages = 0;
  let universalImages = 0;
  let verifiedImages = 0;
  for (const st of parentStatus.values()) {
    if (st === 'missing') missingImages += 1;
    else if (st === 'uncertain') uncertainImages += 1;
    else if (st === 'universal') universalImages += 1;
    else verifiedImages += 1;
  }

  const activeCategories = {};
  for (const [k, pMap] of catParents.entries()) {
    activeCategories[k] = {};
    for (const [p, ppMap] of pMap.entries()) {
      activeCategories[k][p] = {};
      for (const [pp, leaf] of ppMap.entries()) {
        activeCategories[k][p][pp] = {
          articles: leaf.parents.size,
          skus: leaf.skus,
        };
      }
    }
  }

  return {
    totalArticles: parentStatus.size,
    totalSkus: rows.length,
    activeArticles: activeParents.size,
    activeSkus,
    flaggedCount,
    missingImages,
    uncertainImages,
    universalImages,
    verifiedImages,
    activeCategories,
  };
}

function buildCatalogMeta(shardStats, version, nextId) {
  let totalArticles = 0;
  let totalSkus = 0;
  let activeArticles = 0;
  let activeSkus = 0;
  let flaggedCount = 0;
  let missingImagesCount = 0;
  let uncertainImagesCount = 0;
  let universalImagesCount = 0;
  let verifiedImagesCount = 0;

  const shardVersions = {};
  const publicShardVersions = {};
  const publicShardCounts = {};
  const mergedCats = new Map();

  for (const sid of ALL_SHARD_IDS) {
    const st = shardStats[sid];
    shardVersions[sid] = version;
    publicShardVersions[sid] = version;
    publicShardCounts[sid] = st.activeArticles;

    totalArticles += st.totalArticles;
    totalSkus += st.totalSkus;
    activeArticles += st.activeArticles;
    activeSkus += st.activeSkus;
    flaggedCount += st.flaggedCount;
    missingImagesCount += st.missingImages;
    uncertainImagesCount += st.uncertainImages;
    universalImagesCount += st.universalImages;
    verifiedImagesCount += st.verifiedImages;

    for (const [k, pObj] of Object.entries(st.activeCategories || {})) {
      let pMap = mergedCats.get(k);
      if (!pMap) {
        pMap = new Map();
        mergedCats.set(k, pMap);
      }
      for (const [p, ppObj] of Object.entries(pObj)) {
        let ppMap = pMap.get(p);
        if (!ppMap) {
          ppMap = new Map();
          pMap.set(p, ppMap);
        }
        for (const [pp, leaf] of Object.entries(ppObj)) {
          const prev = ppMap.get(pp) || { articles: 0, skus: 0 };
          prev.articles += leaf.articles;
          prev.skus += leaf.skus;
          ppMap.set(pp, prev);
        }
      }
    }
  }

  const collator = new Intl.Collator('mk', { numeric: true, sensitivity: 'base' });
  const mainNames = Array.from(mergedCats.keys()).sort((a, b) => {
    const ia = MAIN_CATEGORY_ORDER.indexOf(a);
    const ib = MAIN_CATEGORY_ORDER.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return collator.compare(a, b);
  });

  const categories = mainNames.map((mainName) => {
    const pMap = mergedCats.get(mainName);
    const subNodes = Array.from(pMap.entries())
      .map(([subName, ppMap]) => {
        const leaves = Array.from(ppMap.entries())
          .map(([leafName, counts]) => ({
            name: leafName,
            article_count: counts.articles,
            sku_count: counts.skus,
            count: counts.articles,
          }))
          .sort((a, b) => b.article_count - a.article_count || collator.compare(a.name, b.name));

        const subArticles = leaves.reduce((s, l) => s + l.article_count, 0);
        const subSkus = leaves.reduce((s, l) => s + l.sku_count, 0);
        return {
          name: subName,
          article_count: subArticles,
          sku_count: subSkus,
          count: subArticles,
          children: leaves,
        };
      })
      .sort((a, b) => b.article_count - a.article_count || collator.compare(a.name, b.name));

    const mainArticles = subNodes.reduce((s, n) => s + n.article_count, 0);
    const mainSkus = subNodes.reduce((s, n) => s + n.sku_count, 0);
    return {
      name: mainName,
      article_count: mainArticles,
      sku_count: mainSkus,
      count: mainArticles,
      children: subNodes,
    };
  });

  return {
    version,
    shardVersions,
    publicShardVersions,
    publicShardCounts,
    activeArticles,
    activeSkus,
    totalArticles,
    totalSkus,
    flaggedCount,
    imageReviewCount: missingImagesCount + uncertainImagesCount + universalImagesCount,
    missingImagesCount,
    uncertainImagesCount,
    universalImagesCount,
    verifiedImagesCount,
    nextId,
    categories,
    shardStats,
  };
}

function loadRowsFromBackup(backupDir) {
  const shardsDir = path.join(backupDir, 'shards');
  const allRows = [];
  for (const sid of ALL_SHARD_IDS) {
    const f = path.join(shardsDir, `${sid}.json`);
    if (!fs.existsSync(f)) {
      throw new Error(`Missing backup shard file: ${f}`);
    }
    const rows = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!Array.isArray(rows)) throw new Error(`Invalid shard JSON in ${f}`);
    for (const r of rows) {
      allRows.push({
        id: Number(r.id),
        parent_sku: String(r.parent_sku || r.slika_kod || r.sifra),
        parent_naziv: String(r.parent_naziv || r.naziv_mk || ''),
        ima_varijanti: Number(r.ima_varijanti) === 1 ? 1 : 0,
        broj_varijanti: Math.max(1, Number(r.broj_varijanti) || 1),
        varijanta_tip: String(r.varijanta_tip || ''),
        varijanta_vrednost: String(r.varijanta_vrednost || ''),
        sifra: String(r.sifra || ''),
        slika_kod: String(r.slika_kod || r.sifra || ''),
        image_filename: String(r.image_filename || `${r.slika_kod || r.sifra}.webp`),
        naziv_mk: String(r.naziv_mk || ''),
        naz_mat_original: String(r.naz_mat_original || ''),
        prodcenad: Number(r.prodcenad) || 0,
        kategorija: String(r.kategorija || ''),
        podkategorija: String(r.podkategorija || ''),
        pod_podkategorija: String(r.pod_podkategorija || ''),
        opis_mk: String(r.opis_mk || ''),
        data_flag: String(r.data_flag || ''),
        aktiven: Number(r.aktiven) === 1 ? 1 : 0,
        image_status: normalizeImageStatus(r.image_status),
        img_v: Number(r.img_v) || 0,
      });
    }
  }
  return allRows;
}

function loadRowsFromLocalCatalogJson() {
  const catalogPath = path.join(ROOT, 'public', 'data', 'admin-catalog.json');
  if (!fs.existsSync(catalogPath)) {
    throw new Error(`Missing fallback catalog source: ${catalogPath}`);
  }
  const raw = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const rows = Array.isArray(raw) ? raw : raw.items || raw.rows || [];
  return rows.map((r, idx) => ({
    id: Number(r.id) || idx + 1,
    parent_sku: String(r.parent_sku || r.slika_kod || r.sifra),
    parent_naziv: String(r.parent_naziv || r.naziv_mk || ''),
    ima_varijanti: Number(r.ima_varijanti) === 1 ? 1 : 0,
    broj_varijanti: Math.max(1, Number(r.broj_varijanti) || 1),
    varijanta_tip: String(r.varijanta_tip || ''),
    varijanta_vrednost: String(r.varijanta_vrednost || ''),
    sifra: String(r.sifra || ''),
    slika_kod: String(r.slika_kod || r.sifra || ''),
    image_filename: String(r.image_filename || `${r.slika_kod || r.sifra}.webp`),
    naziv_mk: String(r.naziv_mk || ''),
    naz_mat_original: String(r.naz_mat_original || ''),
    prodcenad: Number(r.prodcenad) || 0,
    kategorija: String(r.kategorija || ''),
    podkategorija: String(r.podkategorija || ''),
    pod_podkategorija: String(r.pod_podkategorija || ''),
    opis_mk: String(r.opis_mk || ''),
    data_flag: String(r.data_flag || ''),
    aktiven: Number(r.aktiven) === 1 ? 1 : 0,
    image_status: normalizeImageStatus(r.image_status),
    img_v: Number(r.img_v) || 0,
  }));
}

function runWranglerAsync(args, retries = 3) {
  const localWranglerBin = path.join(ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
  const useDirectNode = fs.existsSync(localWranglerBin);
  const cmd = useDirectNode
    ? process.execPath
    : process.platform === 'win32'
      ? 'npx.cmd'
      : 'npx';
  const fullArgs = useDirectNode ? [localWranglerBin, ...args] : ['wrangler', ...args];

  return new Promise((resolve, reject) => {
    const attempt = (n) => {
      const child = spawn(cmd, fullArgs, {
        cwd: ROOT,
        shell: !useDirectNode && process.platform === 'win32',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stderr = '';
      let stdout = '';
      child.stdout.on('data', (d) => (stdout += d.toString()));
      child.stderr.on('data', (d) => (stderr += d.toString()));
      child.on('close', (code) => {
        if (code === 0) {
          resolve(stdout);
          return;
        }
        if (n < retries) {
          setTimeout(() => attempt(n + 1), 1500 * n);
          return;
        }
        reject(new Error(`wrangler ${args.join(' ')} failed (${code}): ${stderr || stdout}`));
      });
    };
    attempt(1);
  });
}

async function runPool(items, concurrency, fn) {
  let idx = 0;
  let done = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (idx < items.length) {
      const cur = idx++;
      await fn(items[cur], cur);
      done++;
      if (done % 15 === 0 || done === items.length) {
        console.log(`  Progress: ${done}/${items.length} uploaded`);
      }
    }
  });
  await Promise.all(workers);
}

async function main() {
  const args = process.argv.slice(2);
  const doLocal = args.includes('--local');
  const doRemote = args.includes('--remote');
  const backupIdx = args.indexOf('--from-backup');
  const backupDir = backupIdx !== -1 ? args[backupIdx + 1] : '';
  const concIdx = args.indexOf('--concurrency');
  const concurrency = concIdx !== -1 ? Math.max(1, Number(args[concIdx + 1]) || 6) : 6;

  if (!doLocal && !doRemote) {
    console.error('Specify --local and/or --remote (optionally --from-backup <dir>).');
    process.exit(1);
  }

  let rows;
  let orders = [];
  let quotes = [];
  let imagesDir = '';
  let imageManifest = {};

  if (backupDir) {
    console.log(`Loading full live snapshot from backup: ${backupDir}`);
    rows = loadRowsFromBackup(backupDir);
    const ordersFile = path.join(backupDir, 'orders.json');
    if (fs.existsSync(ordersFile)) {
      orders = JSON.parse(fs.readFileSync(ordersFile, 'utf8'));
    }
    const quotesFile = path.join(backupDir, 'quotes.json');
    if (fs.existsSync(quotesFile)) {
      quotes = JSON.parse(fs.readFileSync(quotesFile, 'utf8'));
    }
    const manifestFile = path.join(backupDir, 'images_manifest.json');
    if (fs.existsSync(manifestFile)) {
      imageManifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
      imagesDir = path.join(backupDir, 'images');
    }
  } else {
    console.log('Loading baseline catalog from public/data/admin-catalog.json...');
    rows = loadRowsFromLocalCatalogJson();
  }

  // Deterministically partition by getShardId(parent_sku) into 20 shards
  const shardsMap = new Map();
  for (const sid of ALL_SHARD_IDS) shardsMap.set(sid, []);

  const sifraIndex = {};
  let maxId = 0;

  for (const r of rows) {
    if (r.id > maxId) maxId = r.id;
    const sid = getShardId(r.parent_sku);
    shardsMap.get(sid).push(r);
    if (r.sifra) {
      sifraIndex[r.sifra] = sid;
      sifraIndex[r.sifra.toLowerCase()] = sid;
    }
    if (r.slika_kod) sifraIndex[`sk:${r.slika_kod}`] = sid;
    if (r.id) sifraIndex[`id:${r.id}`] = sid;
  }

  const version = Date.now();
  const shardStats = {};
  const publicShardsMap = new Map();

  for (const sid of ALL_SHARD_IDS) {
    const sRows = shardsMap.get(sid);
    shardStats[sid] = computeShardStats(sRows);
    publicShardsMap.set(sid, buildPublicShardGroups(sRows));
  }

  const meta = buildCatalogMeta(shardStats, version, maxId + 1);

  // Normalize orders to R2OrderRecord format
  const normalizedOrders = (Array.isArray(orders) ? orders : []).map((o) => {
    const id = String(o.id);
    let items = Array.isArray(o.items) ? o.items : [];
    if (items.length === 0 && o.items_json) {
      try {
        items = JSON.parse(o.items_json);
      } catch {
        items = [];
      }
    }
    return {
      id,
      customer_name: String(o.customer_name || ''),
      customer_email: String(o.customer_email || ''),
      phone: String(o.phone || ''),
      address: String(o.address || ''),
      note: String(o.note || ''),
      items_json: o.items_json || JSON.stringify(items),
      items,
      total_mkd: Number(o.total_mkd) || 0,
      status: String(o.status || 'Ново'),
      created_at: String(o.created_at || ''),
    };
  });

  const normalizedQuotes = (Array.isArray(quotes) ? quotes : []).map((q) => ({
    id: String(q.id),
    reference: String(q.reference || ''),
    customer_name: String(q.customer_name || ''),
    phone: String(q.phone || ''),
    email: String(q.email || ''),
    delivery_place: String(q.delivery_place || ''),
    materials_list: String(q.materials_list || ''),
    photo_key: String(q.photo_key || ''),
    has_photo: Boolean(q.has_photo),
    photo_url: String(q.photo_url || ''),
    status: String(q.status || 'Ново'),
    created_at: String(q.created_at || ''),
  }));

  console.log(
    `Prepared 20 R2 shards: totalArticles=${meta.totalArticles}, totalSkus=${meta.totalSkus}, ` +
      `activeArticles=${meta.activeArticles}, activeSkus=${meta.activeSkus}, ` +
      `orders=${normalizedOrders.length}, inquiries=${normalizedQuotes.length}, ` +
      `ownerImages=${Object.keys(imageManifest).length}`
  );

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vivaprom-r2-migrate-'));
  try {
    const dataUploads = [];
    const writeTmpJson = (r2Key, obj) => {
      const safeFile = r2Key.replace(/[\\/]/g, '__');
      const fullPath = path.join(tmpDir, safeFile);
      fs.writeFileSync(fullPath, JSON.stringify(obj), 'utf8');
      dataUploads.push({
        bucket: R2_DATA_BUCKET,
        key: r2Key,
        file: fullPath,
        contentType: 'application/json; charset=utf-8',
      });
    };

    for (const sid of ALL_SHARD_IDS) {
      writeTmpJson(`shards/${sid}.json`, shardsMap.get(sid));
      writeTmpJson(`public_shards/${sid}.json`, publicShardsMap.get(sid));
    }
    writeTmpJson('sifra_index.json', sifraIndex);
    writeTmpJson('catalog_meta.json', meta);
    writeTmpJson('orders/index.json', normalizedOrders);
    for (const ord of normalizedOrders) {
      writeTmpJson(`orders/items/${ord.id}.json`, ord);
    }
    writeTmpJson('inquiries/index.json', normalizedQuotes);
    for (const inq of normalizedQuotes) {
      writeTmpJson(`inquiries/items/${inq.id}.json`, inq);
    }
    writeTmpJson('security/blocked_contacts.json', []);

    const imageUploads = [];
    if (imagesDir && fs.existsSync(imagesDir)) {
      for (const [slikaKod, info] of Object.entries(imageManifest)) {
        const imgPath = path.join(imagesDir, `${slikaKod}.webp`);
        if (!fs.existsSync(imgPath)) continue;
        imageUploads.push({
          bucket: R2_IMAGES_BUCKET,
          key: `${slikaKod}.webp`,
          file: imgPath,
          contentType: info?.contentType || 'image/webp',
          cacheControl: 'public, max-age=31536000, immutable',
        });
      }
    }

    const targets = [];
    if (doLocal) targets.push({ flag: '--local', label: 'LOCAL R2' });
    if (doRemote) targets.push({ flag: '--remote', label: 'REMOTE R2' });

    for (const target of targets) {
      console.log(
        `\nUploading ${dataUploads.length} data objects to ${target.label} (${R2_DATA_BUCKET})...`
      );
      await runPool(dataUploads, concurrency, async (item) => {
        await runWranglerAsync([
          'r2',
          'object',
          'put',
          `${item.bucket}/${item.key}`,
          '--file',
          item.file,
          '--content-type',
          item.contentType,
          target.flag,
        ]);
      });

      if (imageUploads.length > 0) {
        console.log(
          `Uploading ${imageUploads.length} owner WebP photos to ${target.label} (${R2_IMAGES_BUCKET})...`
        );
        await runPool(imageUploads, concurrency, async (item) => {
          await runWranglerAsync([
            'r2',
            'object',
            'put',
            `${item.bucket}/${item.key}`,
            '--file',
            item.file,
            '--content-type',
            item.contentType,
            '--cache-control',
            item.cacheControl,
            target.flag,
          ]);
        });
      }

      console.log(`${target.label} migration COMPLETE!`);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
