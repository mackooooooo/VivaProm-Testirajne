-- ВИВА ПРОМ (Viva Prom) D1 Database Schema
-- SQLite / Cloudflare D1

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sifra TEXT NOT NULL,
  slika_kod TEXT UNIQUE NOT NULL,
  image_filename TEXT NOT NULL,
  naziv_mk TEXT NOT NULL,
  naz_mat_original TEXT DEFAULT '',
  prodcenad REAL DEFAULT 0,
  kategorija TEXT NOT NULL,
  podkategorija TEXT NOT NULL,
  pod_podkategorija TEXT NOT NULL,
  data_flag TEXT DEFAULT '',
  aktiven INTEGER DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_products_sifra ON products (sifra);
CREATE INDEX IF NOT EXISTS idx_products_naziv_mk ON products (naziv_mk);
CREATE INDEX IF NOT EXISTS idx_products_aktiven ON products (aktiven);
CREATE INDEX IF NOT EXISTS idx_products_categories ON products (kategorija, podkategorija, pod_podkategorija);
CREATE INDEX IF NOT EXISTS idx_products_aktiven_categories ON products (aktiven, kategorija, podkategorija, pod_podkategorija);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  note TEXT DEFAULT '',
  items_json TEXT NOT NULL,
  total_mkd REAL NOT NULL,
  status TEXT DEFAULT 'Ново',
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status);
