#!/usr/bin/env node
/**
 * Converts vivaprom_products_v2.csv into safe batched SQL files for Cloudflare D1
 * (50 rows per INSERT OR IGNORE statement, 1000 rows per file) and optionally
 * recreates the products table + imports all batch files via `npx wrangler d1 execute`.
 *
 * Usage:
 *   node scripts/import-d1.mjs                 # generate SQL batches only
 *   node scripts/import-d1.mjs --local         # generate + re-import to local D1
 *   node scripts/import-d1.mjs --remote        # generate + re-import to remote D1
 *   node scripts/import-d1.mjs --local --remote
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const CSV_CANDIDATES = [
  path.join(ROOT_DIR, 'vivaprom_products_v2.csv'),
  path.join(ROOT_DIR, 'articles', 'vivaprom_products_v2.csv'),
];

const BATCH_DIR = path.join(ROOT_DIR, 'scripts', 'sql-batches');
const SCHEMA_FILE = path.join(ROOT_DIR, 'schema.sql');
const DB_NAME = 'vivaprom-db';
const ROWS_PER_INSERT = 50;
const INSERTS_PER_FILE = 20; // 1,000 rows per batch SQL file

function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function sqlString(val) {
  const safe = String(val ?? '').replace(/\0/g, '').replace(/'/g, "''");
  return `'${safe}'`;
}

function sqlNumber(val) {
  const num = Number(val);
  return Number.isFinite(num) ? String(num) : '0';
}

function sqlInt(val, fallback = 0) {
  const num = Number.parseInt(String(val ?? ''), 10);
  return Number.isFinite(num) ? String(num) : String(fallback);
}

function findCsvPath() {
  for (const candidate of CSV_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    `vivaprom_products_v2.csv not found. Checked:\n${CSV_CANDIDATES.join('\n')}`
  );
}

function generateBatches() {
  const csvPath = findCsvPath();
  let raw = fs.readFileSync(csvPath, 'utf8');
  if (raw.charCodeAt(0) === 0xfeff) {
    raw = raw.slice(1);
  }

  const parsed = parseCSV(raw);
  const header = parsed[0].map((h) => h.trim());
  const expected = [
    'parent_sku',
    'parent_naziv',
    'ima_varijanti',
    'broj_varijanti',
    'varijanta_tip',
    'varijanta_vrednost',
    'sifra',
    'slika_kod',
    'image_filename',
    'naziv_mk',
    'naz_mat_original',
    'prodcenad',
    'kategorija',
    'podkategorija',
    'pod_podkategorija',
    'data_flag',
  ];

  for (const col of expected) {
    if (!header.includes(col)) {
      throw new Error(`Missing required CSV column: ${col}`);
    }
  }

  const idx = Object.fromEntries(expected.map((c) => [c, header.indexOf(c)]));
  const dataRows = parsed.slice(1).filter((r) => r.length >= expected.length);

  if (fs.existsSync(BATCH_DIR)) {
    fs.rmSync(BATCH_DIR, { recursive: true, force: true });
  }
  fs.mkdirSync(BATCH_DIR, { recursive: true });

  const insertStatements = [];
  for (let i = 0; i < dataRows.length; i += ROWS_PER_INSERT) {
    const chunk = dataRows.slice(i, i + ROWS_PER_INSERT);
    const valuesSql = chunk
      .map((r) => {
        const parent_sku = String(r[idx.parent_sku] ?? '').trim();
        const parent_naziv = String(r[idx.parent_naziv] ?? '').trim();
        const ima_varijanti = sqlInt(r[idx.ima_varijanti], 0);
        const broj_varijanti = sqlInt(r[idx.broj_varijanti], 1);
        const varijanta_tip = String(r[idx.varijanta_tip] ?? '').trim();
        const varijanta_vrednost = String(r[idx.varijanta_vrednost] ?? '').trim();
        const sifra = String(r[idx.sifra] ?? '').trim();
        const slika_kod = String(r[idx.slika_kod] ?? '').trim();
        const image_filename = String(r[idx.image_filename] ?? '').trim();
        const naziv_mk = String(r[idx.naziv_mk] ?? '').trim();
        const naz_mat_original = String(r[idx.naz_mat_original] ?? '').trim();
        const prodcenad = sqlNumber(r[idx.prodcenad]);
        const kategorija = String(r[idx.kategorija] ?? '').trim();
        const podkategorija = String(r[idx.podkategorija] ?? '').trim();
        const pod_podkategorija = String(r[idx.pod_podkategorija] ?? '').trim();
        const data_flag = String(r[idx.data_flag] ?? '').trim();

        return `(${sqlString(parent_sku)}, ${sqlString(parent_naziv)}, ${ima_varijanti}, ${broj_varijanti}, ${sqlString(varijanta_tip)}, ${sqlString(varijanta_vrednost)}, ${sqlString(sifra)}, ${sqlString(slika_kod)}, ${sqlString(image_filename)}, ${sqlString(naziv_mk)}, ${sqlString(naz_mat_original)}, ${prodcenad}, ${sqlString(kategorija)}, ${sqlString(podkategorija)}, ${sqlString(pod_podkategorija)}, ${sqlString(data_flag)}, 1)`;
      })
      .join(',\n');

    insertStatements.push(
      `INSERT OR IGNORE INTO products (parent_sku, parent_naziv, ima_varijanti, broj_varijanti, varijanta_tip, varijanta_vrednost, sifra, slika_kod, image_filename, naziv_mk, naz_mat_original, prodcenad, kategorija, podkategorija, pod_podkategorija, data_flag, aktiven) VALUES\n${valuesSql};`
    );
  }

  const batchFiles = [];
  for (let f = 0; f < insertStatements.length; f += INSERTS_PER_FILE) {
    const fileIndex = Math.floor(f / INSERTS_PER_FILE) + 1;
    const fileName = `batch_${String(fileIndex).padStart(3, '0')}.sql`;
    const filePath = path.join(BATCH_DIR, fileName);
    const content = insertStatements.slice(f, f + INSERTS_PER_FILE).join('\n\n') + '\n';
    fs.writeFileSync(filePath, content, 'utf8');
    batchFiles.push(filePath);
  }

  const combinedPath = path.join(BATCH_DIR, 'all_products_v2.sql');
  const combinedSql = insertStatements.join('\n\n') + '\n';
  fs.writeFileSync(combinedPath, combinedSql, 'utf8');
  const md5 = crypto
    .createHash('md5')
    .update(Buffer.from(combinedSql, 'utf8'))
    .digest('hex');

  console.log(
    `Generated ${batchFiles.length} SQL batch files for ${dataRows.length} v2 rows in ${path.relative(ROOT_DIR, BATCH_DIR)} (combined md5: ${md5})`
  );
  return { totalRows: dataRows.length, batchFiles, combinedPath, md5 };
}

function runWrangler(args) {
  const wranglerBin = path.join(
    ROOT_DIR,
    'node_modules',
    'wrangler',
    'bin',
    'wrangler.js'
  );
  if (fs.existsSync(wranglerBin)) {
    execFileSync(process.execPath, [wranglerBin, ...args], {
      cwd: ROOT_DIR,
      stdio: 'inherit',
    });
    return;
  }
  execFileSync('npx', ['wrangler', ...args], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
}

function executeTarget(targetFlag, batchFiles) {
  console.log(`\n=== Recreating products table + importing ${batchFiles.length} batches on ${targetFlag} D1 ===`);
  runWrangler([
    'd1',
    'execute',
    DB_NAME,
    targetFlag,
    '--yes',
    '--command',
    'DROP TABLE IF EXISTS products;',
  ]);
  runWrangler(['d1', 'execute', DB_NAME, targetFlag, '--yes', '--file', SCHEMA_FILE]);
  for (let i = 0; i < batchFiles.length; i++) {
    const file = batchFiles[i];
    console.log(`[${targetFlag}] Importing ${i + 1}/${batchFiles.length}: ${path.basename(file)}`);
    runWrangler(['d1', 'execute', DB_NAME, targetFlag, '--yes', '--file', file]);
  }
  console.log(`[${targetFlag}] Verifying v2 counts...`);
  runWrangler([
    'd1',
    'execute',
    DB_NAME,
    targetFlag,
    '--yes',
    '--command',
    'SELECT COUNT(*) AS total_skus, COUNT(DISTINCT parent_sku) AS total_parent_articles FROM products; SELECT kategorija, COUNT(DISTINCT parent_sku) AS article_count, COUNT(*) AS sku_count FROM products GROUP BY kategorija;',
  ]);
}

const args = new Set(process.argv.slice(2));
const { batchFiles } = generateBatches();

if (args.has('--local')) {
  executeTarget('--local', batchFiles);
}
if (args.has('--remote')) {
  executeTarget('--remote', batchFiles);
}
