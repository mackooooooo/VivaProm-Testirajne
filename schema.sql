-- ВИВА ПРОМ (Viva Prom) D1 Database Schema (v3 — Ultra-Granular Categories + Bidirectional Search)
-- SQLite / Cloudflare D1

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  parent_sku TEXT NOT NULL,
  parent_naziv TEXT NOT NULL,
  ima_varijanti INTEGER DEFAULT 0,
  broj_varijanti INTEGER DEFAULT 1,
  varijanta_tip TEXT DEFAULT '',
  varijanta_vrednost TEXT DEFAULT '',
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
  aktiven INTEGER DEFAULT 1,
  search_text TEXT DEFAULT '',
  opis_mk TEXT NOT NULL DEFAULT '',
  image_status TEXT NOT NULL DEFAULT 'verified'
);

CREATE INDEX IF NOT EXISTS idx_products_parent_sku ON products (parent_sku);
CREATE INDEX IF NOT EXISTS idx_products_sifra ON products (sifra);
CREATE INDEX IF NOT EXISTS idx_products_naziv_mk ON products (naziv_mk);
CREATE INDEX IF NOT EXISTS idx_products_parent_naziv ON products (parent_naziv);
CREATE INDEX IF NOT EXISTS idx_products_aktiven ON products (aktiven);
CREATE INDEX IF NOT EXISTS idx_products_categories ON products (kategorija, podkategorija, pod_podkategorija);
CREATE INDEX IF NOT EXISTS idx_products_aktiven_categories ON products (aktiven, kategorija, podkategorija, pod_podkategorija);
CREATE INDEX IF NOT EXISTS idx_products_image_status ON products (image_status, parent_sku);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL DEFAULT '',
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

CREATE TABLE IF NOT EXISTS quotes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reference TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT DEFAULT '',
  delivery_place TEXT DEFAULT '',
  materials_list TEXT DEFAULT '',
  photo_key TEXT DEFAULT '',
  photo_data TEXT DEFAULT '',
  status TEXT DEFAULT 'Ново',
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_quotes_created_at ON quotes (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_quotes_status ON quotes (status);

CREATE TABLE IF NOT EXISTS admin_login_attempts (
  ip TEXT PRIMARY KEY,
  failed_count INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS product_images (
  slika_kod TEXT PRIMARY KEY,
  content_type TEXT NOT NULL DEFAULT 'image/webp',
  image_data TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS product_overrides (
  id INTEGER PRIMARY KEY,
  deleted INTEGER NOT NULL DEFAULT 0,
  parent_sku TEXT NOT NULL DEFAULT '',
  parent_naziv TEXT NOT NULL DEFAULT '',
  varijanta_tip TEXT NOT NULL DEFAULT '',
  varijanta_vrednost TEXT NOT NULL DEFAULT '',
  sifra TEXT NOT NULL DEFAULT '',
  slika_kod TEXT NOT NULL DEFAULT '',
  naziv_mk TEXT NOT NULL DEFAULT '',
  prodcenad REAL NOT NULL DEFAULT 0,
  kategorija TEXT NOT NULL DEFAULT '',
  podkategorija TEXT NOT NULL DEFAULT '',
  pod_podkategorija TEXT NOT NULL DEFAULT '',
  aktiven INTEGER NOT NULL DEFAULT 1,
  opis_mk TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS revoked_admin_tokens (
  jti TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_log_created ON admin_audit_log (created_at DESC);

CREATE TABLE IF NOT EXISTS catalog_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS image_status_overrides (
  parent_sku TEXT PRIMARY KEY,
  image_status TEXT NOT NULL DEFAULT 'verified',
  updated_at TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS blocked_contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  contact_type TEXT NOT NULL DEFAULT 'phone',
  contact_value TEXT UNIQUE NOT NULL,
  reason TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_blocked_contacts_value ON blocked_contacts (contact_value);
