#!/usr/bin/env node
/**
 * Converts vivaprom_products.csv into safe batched SQL files for Cloudflare D1
 * (50 rows per INSERT OR IGNORE statement, 1000 rows per file) and optionally
 * executes schema.sql + all batch files via `npx wrangler d1 execute`.
 *
 * Usage:
 *   node scripts/import-d1.mjs                 # generate SQL batches only
 *   node scripts/import-d1.mjs --local         # generate + import to local D1
 *   node scripts/import-d1.mjs --remote        # generate + import to remote D1
 *   node scripts/import-d1.mjs --local --remote
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const CSV_CANDIDATES = [
  path.join(ROOT_DIR, 'vivaprom_products.csv'),
  path.join(ROOT_DIR, 'articles', 'vivaprom_products.csv'),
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

function findCsvPath() {
  for (const candidate of CSV_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    `vivaprom_products.csv not found. Checked:\n${CSV_CANDIDATES.join('\n')}`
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

        return `(${sqlString(sifra)}, ${sqlString(slika_kod)}, ${sqlString(image_filename)}, ${sqlString(naziv_mk)}, ${sqlString(naz_mat_original)}, ${prodcenad}, ${sqlString(kategorija)}, ${sqlString(podkategorija)}, ${sqlString(pod_podkategorija)}, ${sqlString(data_flag)}, 1)`;
      })
      .join(',\n');

    insertStatements.push(
      `INSERT OR IGNORE INTO products (sifra, slika_kod, image_filename, naziv_mk, naz_mat_original, prodcenad, kategorija, podkategorija, pod_podkategorija, data_flag, aktiven) VALUES\n${valuesSql};`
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

  console.log(
    `Generated ${batchFiles.length} SQL batch files for ${dataRows.length} products in ${path.relative(ROOT_DIR, BATCH_DIR)}`
  );
  return { totalRows: dataRows.length, batchFiles };
}

function runWrangler(args) {
  const wranglerBin = path.join(ROOT_DIR, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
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
  console.log(`\n=== Executing schema + ${batchFiles.length} batches on ${targetFlag} D1 ===`);
  runWrangler(['d1', 'execute', DB_NAME, targetFlag, '--yes', '--file', SCHEMA_FILE]);
  for (let i = 0; i < batchFiles.length; i++) {
    const file = batchFiles[i];
    console.log(`[${targetFlag}] Importing ${i + 1}/${batchFiles.length}: ${path.basename(file)}`);
    runWrangler(['d1', 'execute', DB_NAME, targetFlag, '--yes', '--file', file]);
  }
  console.log(`[${targetFlag}] Verifying counts...`);
  runWrangler([
    'd1',
    'execute',
    DB_NAME,
    targetFlag,
    '--yes',
    '--command',
    'SELECT COUNT(*) AS total_products FROM products; SELECT kategorija, COUNT(*) AS cnt FROM products GROUP BY kategorija;',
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
