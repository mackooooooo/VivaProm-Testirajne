#!/usr/bin/env node
/**
 * Seeds the 20-shard Viva Prom catalog (`shards/00.json`..`19.json`,
 * `public_shards/00.json`..`19.json`, `sifra_index.json`, `catalog_meta.json`)
 * into local Wrangler R2/KV, remote Cloudflare KV (`vivaprom-data-kv`),
 * and/or remote Cloudflare R2 (`vivaprom-data`).
 *
 * Usage:
 *   node scripts/seed_r2_catalog.mjs --local [--owner-state <path>]
 *   node scripts/seed_r2_catalog.mjs --remote-kv [--owner-state <path>]
 *   node scripts/seed_r2_catalog.mjs --remote-r2 [--owner-state <path>]
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SHARD_COUNT = 20;
const ALL_SHARD_IDS = Array.from({ length: SHARD_COUNT }, (_, i) =>
  String(i).padStart(2, '0')
);
const KV_NAMESPACE_ID = '58d06eb84b684812af185bc996a545f2';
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

const mkCollator = new Intl.Collator('mk', { numeric: true, sensitivity: 'base' });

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
  if (val === 'verified' || val === 'uncertain' || val === 'universal' || val === 'missing') {
    return val;
  }
  return 'uncertain';
}

function sortVariantsNaturally(list) {
  return [...list].sort((a, b) => {
    const va = a.varijanta_vrednost || '';
    const vb = b.varijanta_vrednost || '';
    if (va && vb) {
      const cmp = mkCollator.compare(va, vb);
      if (cmp !== 0) return cmp;
    }
    if (a.prodcenad !== b.prodcenad) return a.prodcenad - b.prodcenad;
    return a.id - b.id;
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

function buildCatalogMeta(shardsMap, shardStats, version, nextId) {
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
  const mergedTree = new Map();

  for (const shardId of ALL_SHARD_IDS) {
    shardVersions[shardId] = version;
    publicShardVersions[shardId] = version;
    const st = shardStats[shardId];
    publicShardCounts[shardId] = st.activeArticles;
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
      let pMap = mergedTree.get(k);
      if (!pMap) {
        pMap = new Map();
        mergedTree.set(k, pMap);
      }
      for (const [p, ppObj] of Object.entries(pObj)) {
        let ppMap = pMap.get(p);
        if (!ppMap) {
          ppMap = new Map();
          pMap.set(p, ppMap);
        }
        for (const [pp, counts] of Object.entries(ppObj)) {
          const cur = ppMap.get(pp) || { articles: 0, skus: 0 };
          cur.articles += counts.articles;
          cur.skus += counts.skus;
          ppMap.set(pp, cur);
        }
      }
    }
  }

  const orderedMains = [
    ...MAIN_CATEGORY_ORDER.filter((k) => mergedTree.has(k)),
    ...Array.from(mergedTree.keys())
      .filter((k) => !MAIN_CATEGORY_ORDER.includes(k))
      .sort((a, b) => a.localeCompare(b, 'mk')),
  ];

  const categories = orderedMains.map((mainName) => {
    const pMap = mergedTree.get(mainName);
    let mainArticles = 0;
    let mainSkus = 0;

    const children = Array.from(pMap.entries())
      .map(([subName, ppMap]) => {
        let subArticles = 0;
        let subSkus = 0;
        const subChildren = Array.from(ppMap.entries())
          .map(([ppName, counts]) => {
            subArticles += counts.articles;
            subSkus += counts.skus;
            return {
              name: ppName,
              article_count: counts.articles,
              sku_count: counts.skus,
              count: counts.articles,
            };
          })
          .sort(
            (a, b) =>
              b.article_count - a.article_count ||
              a.name.localeCompare(b.name, 'mk')
          );

        mainArticles += subArticles;
        mainSkus += subSkus;
        return {
          name: subName,
          article_count: subArticles,
          sku_count: subSkus,
          count: subArticles,
          children: subChildren,
        };
      })
      .sort(
        (a, b) =>
          b.article_count - a.article_count ||
          a.name.localeCompare(b.name, 'mk')
      );

    return {
      name: mainName,
      article_count: mainArticles,
      sku_count: mainSkus,
      count: mainArticles,
      children,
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
    imageReviewCount:
      missingImagesCount + uncertainImagesCount + universalImagesCount,
    missingImagesCount,
    uncertainImagesCount,
    universalImagesCount,
    verifiedImagesCount,
    nextId,
    categories,
    shardStats,
  };
}

function loadBaseRecords() {
  const adminCatPath = path.resolve('public/data/admin-catalog.json');
  if (!fs.existsSync(adminCatPath)) {
    throw new Error(`Missing ${adminCatPath}. Run python scripts/build_static_catalog.py first.`);
  }
  const raw = JSON.parse(fs.readFileSync(adminCatPath, 'utf8'));
  const records = [];
  for (const t of raw.rows) {
    const [
      id,
      parent_sku,
      parentNazivRaw,
      sifra,
      slikaKodRaw,
      naziv_mk,
      prodcenad,
      kIdx,
      pIdx,
      ppIdx,
      aktiven,
      flagIdx,
      statusIdx,
      varijanta_tip,
      varijanta_vrednost,
      opis_mk,
    ] = t;
    const slika_kod = slikaKodRaw || sifra;
    records.push({
      id: Number(id),
      parent_sku,
      parent_naziv: parentNazivRaw || naziv_mk,
      ima_varijanti: 0,
      broj_varijanti: 1,
      varijanta_tip: varijanta_tip || '',
      varijanta_vrednost: varijanta_vrednost || '',
      sifra,
      slika_kod,
      image_filename: `${slika_kod}.webp`,
      naziv_mk,
      naz_mat_original: '',
      prodcenad: Number(prodcenad) || 0,
      kategorija: raw.k[kIdx] || '',
      podkategorija: raw.p[pIdx] || '',
      pod_podkategorija: raw.pp[ppIdx] || '',
      opis_mk: opis_mk || '',
      data_flag: raw.fl[flagIdx] || '',
      aktiven: Number(aktiven) === 1 ? 1 : 0,
      image_status: normalizeImageStatus(raw.st[statusIdx]),
      img_v: 0,
    });
  }
  return records;
}

function applyOwnerState(records, ownerStatePath) {
  const state = JSON.parse(fs.readFileSync(ownerStatePath, 'utf8'));
  const overrideById = new Map();
  for (const ov of state.overrides || []) {
    overrideById.set(Number(ov.id), ov);
  }
  const images = state.images || {};
  const defaultActive = state.defaultActive !== false;

  const handled = new Set();
  const out = [];

  for (const rec of records) {
    const ov = overrideById.get(rec.id);
    if (ov) {
      handled.add(rec.id);
      if (Number(ov.deleted) === 1) continue;
      const imgMeta = images[ov.slika_kod || rec.slika_kod];
      const imgV = Number(ov.img_v) || Number(imgMeta?.img_v) || 0;
      const sk = ov.slika_kod || rec.slika_kod;
      out.push({
        ...rec,
        parent_sku: ov.parent_sku || rec.parent_sku,
        parent_naziv: ov.parent_naziv || rec.parent_naziv,
        varijanta_tip: ov.varijanta_tip ?? rec.varijanta_tip,
        varijanta_vrednost: ov.varijanta_vrednost ?? rec.varijanta_vrednost,
        sifra: ov.sifra || rec.sifra,
        slika_kod: sk,
        image_filename: `${sk}.webp`,
        naziv_mk: ov.naziv_mk || rec.naziv_mk,
        prodcenad: Number(ov.prodcenad) || 0,
        kategorija: ov.kategorija || rec.kategorija,
        podkategorija: ov.podkategorija || rec.podkategorija,
        pod_podkategorija: ov.pod_podkategorija || rec.pod_podkategorija,
        opis_mk: ov.opis_mk !== undefined ? ov.opis_mk : rec.opis_mk,
        aktiven: Number(ov.aktiven) === 1 ? 1 : 0,
        img_v: imgV,
        image_status: imgV > 0 ? 'verified' : rec.image_status,
      });
      continue;
    }

    const imgMeta = images[rec.slika_kod];
    const imgV = Number(imgMeta?.img_v) || 0;
    out.push({
      ...rec,
      aktiven: defaultActive ? rec.aktiven : 0,
      img_v: imgV,
      image_status: imgV > 0 ? 'verified' : rec.image_status,
    });
  }

  for (const ov of state.overrides || []) {
    const id = Number(ov.id);
    if (handled.has(id) || Number(ov.deleted) === 1) continue;
    const imgMeta = images[ov.slika_kod || ov.sifra];
    const imgV = Number(ov.img_v) || Number(imgMeta?.img_v) || 0;
    const sk = ov.slika_kod || ov.sifra;
    out.push({
      id,
      parent_sku: ov.parent_sku,
      parent_naziv: ov.parent_naziv || ov.naziv_mk,
      ima_varijanti: 0,
      broj_varijanti: 1,
      varijanta_tip: ov.varijanta_tip || '',
      varijanta_vrednost: ov.varijanta_vrednost || '',
      sifra: ov.sifra,
      slika_kod: sk,
      image_filename: `${sk}.webp`,
      naziv_mk: ov.naziv_mk,
      naz_mat_original: '',
      prodcenad: Number(ov.prodcenad) || 0,
      kategorija: ov.kategorija,
      podkategorija: ov.podkategorija,
      pod_podkategorija: ov.pod_podkategorija,
      opis_mk: ov.opis_mk || '',
      data_flag: '',
      aktiven: Number(ov.aktiven) === 1 ? 1 : 0,
      image_status: imgV > 0 ? 'verified' : 'missing',
      img_v: imgV,
    });
  }

  return { records: out, images, ownerStateDir: path.dirname(ownerStatePath) };
}

function runWrangler(args, retries = 3) {
  const isWin = process.platform === 'win32';
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      execFileSync(isWin ? 'npx.cmd' : 'npx', ['wrangler', ...args], {
        stdio: 'inherit',
        shell: isWin,
      });
      return;
    } catch (err) {
      if (attempt === retries) throw err;
      console.warn(`Wrangler retry ${attempt}/${retries}...`);
    }
  }
}

function kvBulkPutChunked(entries, tmpDir, remoteFlag) {
  const CHUNK_SIZE = 4;
  for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
    const slice = entries.slice(i, i + CHUNK_SIZE);
    const chunkPath = path.join(tmpDir, `kv_bulk_${i}.json`);
    fs.writeFileSync(chunkPath, JSON.stringify(slice), 'utf8');
    console.log(
      `  Uploading KV batch ${Math.floor(i / CHUNK_SIZE) + 1}/${Math.ceil(entries.length / CHUNK_SIZE)} (${slice.map((e) => e.key).join(', ')})`
    );
    runWrangler([
      'kv',
      'bulk',
      'put',
      chunkPath,
      '--namespace-id',
      KV_NAMESPACE_ID,
      remoteFlag,
    ]);
  }
}

function main() {
  const argv = process.argv.slice(2);
  const doLocal = argv.includes('--local');
  const doRemoteKv = argv.includes('--remote-kv');
  const doRemoteR2 = argv.includes('--remote-r2');
  const ownerIdx = argv.indexOf('--owner-state');
  const ownerStatePath = ownerIdx >= 0 ? argv[ownerIdx + 1] : null;

  if (!doLocal && !doRemoteKv && !doRemoteR2) {
    console.error('Specify at least one target: --local, --remote-kv, or --remote-r2');
    process.exit(1);
  }

  let records = loadBaseRecords();
  let ownerImages = {};
  let ownerStateDir = '';
  if (ownerStatePath) {
    const applied = applyOwnerState(records, ownerStatePath);
    records = applied.records;
    ownerImages = applied.images;
    ownerStateDir = applied.ownerStateDir;
    console.log(`Applied owner state from ${ownerStatePath}`);
  }

  // Recompute broj_varijanti / ima_varijanti accurately per parent_sku
  const parentCounts = new Map();
  let maxId = 0;
  for (const r of records) {
    parentCounts.set(r.parent_sku, (parentCounts.get(r.parent_sku) || 0) + 1);
    if (r.id > maxId) maxId = r.id;
  }
  for (const r of records) {
    const cnt = parentCounts.get(r.parent_sku) || 1;
    r.broj_varijanti = cnt;
    r.ima_varijanti = cnt > 1 ? 1 : 0;
  }

  // Partition into 20 deterministic shards
  const shardsMap = new Map(ALL_SHARD_IDS.map((id) => [id, []]));
  const sifraIndex = {};
  for (const r of records) {
    const sid = getShardId(r.parent_sku);
    shardsMap.get(sid).push(r);
    sifraIndex[r.sifra] = sid;
    sifraIndex[r.sifra.toLowerCase()] = sid;
    sifraIndex[`sk:${r.slika_kod}`] = sid;
    sifraIndex[`id:${r.id}`] = sid;
  }

  const version = Date.now();
  const publicShardsMap = new Map();
  const shardStats = {};
  for (const sid of ALL_SHARD_IDS) {
    const rows = shardsMap.get(sid);
    rows.sort((a, b) => a.id - b.id);
    publicShardsMap.set(sid, buildPublicShardGroups(rows));
    shardStats[sid] = computeShardStats(rows);
  }

  const catalogMeta = buildCatalogMeta(shardsMap, shardStats, version, maxId + 1);

  console.log(
    `Prepared 20 shards: totalArticles=${catalogMeta.totalArticles}, totalSkus=${catalogMeta.totalSkus}, activeArticles=${catalogMeta.activeArticles}, activeSkus=${catalogMeta.activeSkus}`
  );

  // Stage files into temp directory for fast Wrangler uploads
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vivaprom-seed-'));
  const kvBulkEntries = [];

  const writeArtifact = (key, dataObj) => {
    const jsonStr = JSON.stringify(dataObj);
    const fullPath = path.join(tmpDir, key.replace(/\//g, '__'));
    fs.writeFileSync(fullPath, jsonStr, 'utf8');
    kvBulkEntries.push({ key, value: jsonStr });
    return fullPath;
  };

  const filePaths = new Map();
  for (const sid of ALL_SHARD_IDS) {
    filePaths.set(`shards/${sid}.json`, writeArtifact(`shards/${sid}.json`, shardsMap.get(sid)));
    filePaths.set(
      `public_shards/${sid}.json`,
      writeArtifact(`public_shards/${sid}.json`, publicShardsMap.get(sid))
    );
  }
  filePaths.set('sifra_index.json', writeArtifact('sifra_index.json', sifraIndex));
  filePaths.set('catalog_meta.json', writeArtifact('catalog_meta.json', catalogMeta));

  const kvBulkPath = path.join(tmpDir, 'kv_bulk.json');
  fs.writeFileSync(kvBulkPath, JSON.stringify(kvBulkEntries), 'utf8');

  try {
    if (doLocal) {
      console.log('Seeding LOCAL Wrangler KV (DATA_KV)...');
      runWrangler([
        'kv',
        'bulk',
        'put',
        kvBulkPath,
        '--namespace-id',
        KV_NAMESPACE_ID,
        '--local',
      ]);

      // Also seed owner custom images into local KV if provided
      const imgEntries = [];
      for (const [slikaKod, info] of Object.entries(ownerImages)) {
        const imgFile = path.join(ownerStateDir, info.file);
        if (!fs.existsSync(imgFile)) continue;
        const b64 = fs.readFileSync(imgFile).toString('base64');
        const metadata = { contentType: 'image/webp', img_v: info.img_v };
        imgEntries.push(
          { key: `img:${slikaKod}.webp`, value: b64, base64: true, metadata },
          {
            key: `img:${slikaKod}.v${info.img_v}.webp`,
            value: b64,
            base64: true,
            metadata,
          }
        );
      }
      if (imgEntries.length > 0) {
        const imgBulkPath = path.join(tmpDir, 'kv_images_local.json');
        fs.writeFileSync(imgBulkPath, JSON.stringify(imgEntries), 'utf8');
        runWrangler([
          'kv',
          'bulk',
          'put',
          imgBulkPath,
          '--namespace-id',
          KV_NAMESPACE_ID,
          '--local',
        ]);
      }
      console.log('LOCAL KV seeded cleanly!');
    }

    if (doRemoteKv) {
      console.log('Seeding REMOTE Cloudflare KV (vivaprom-data-kv) in 4-key chunks...');
      kvBulkPutChunked(kvBulkEntries, tmpDir, '--remote');

      const imgEntries = [];
      for (const [slikaKod, info] of Object.entries(ownerImages)) {
        const imgFile = path.join(ownerStateDir, info.file);
        if (!fs.existsSync(imgFile)) continue;
        const b64 = fs.readFileSync(imgFile).toString('base64');
        const metadata = { contentType: 'image/webp', img_v: info.img_v };
        imgEntries.push(
          { key: `img:${slikaKod}.webp`, value: b64, base64: true, metadata },
          {
            key: `img:${slikaKod}.v${info.img_v}.webp`,
            value: b64,
            base64: true,
            metadata,
          }
        );
      }
      if (imgEntries.length > 0) {
        const imgBulkPath = path.join(tmpDir, 'kv_images_remote.json');
        fs.writeFileSync(imgBulkPath, JSON.stringify(imgEntries), 'utf8');
        runWrangler([
          'kv',
          'bulk',
          'put',
          imgBulkPath,
          '--namespace-id',
          KV_NAMESPACE_ID,
          '--remote',
        ]);
      }
      console.log('REMOTE KV seeded cleanly!');
    }

    if (doRemoteR2) {
      console.log(`Seeding REMOTE Cloudflare R2 bucket (${R2_DATA_BUCKET})...`);
      for (const [key, fpath] of filePaths.entries()) {
        runWrangler([
          'r2',
          'object',
          'put',
          `${R2_DATA_BUCKET}/${key}`,
          '--file',
          fpath,
          '--content-type',
          'application/json; charset=utf-8',
          '--remote',
        ]);
      }
      for (const [slikaKod, info] of Object.entries(ownerImages)) {
        const imgFile = path.join(ownerStateDir, info.file);
        if (!fs.existsSync(imgFile)) continue;
        runWrangler([
          'r2',
          'object',
          'put',
          `${R2_IMAGES_BUCKET}/${slikaKod}.webp`,
          '--file',
          imgFile,
          '--content-type',
          'image/webp',
          '--cache-control',
          'public, max-age=31536000, immutable',
          '--remote',
        ]);
      }
      console.log('REMOTE R2 seeded cleanly!');
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main();
