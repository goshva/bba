import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export const DEFAULT_DB = resolve(import.meta.dir, '../data/bba.sqlite');

export function openDatabase(filename = process.env.BBA_DB_PATH || DEFAULT_DB): Database {
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true });
  const db = new Database(filename, { create: true });
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
  migrate(db);
  return db;
}

export function migrate(db: Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS geoheat_cache(
      id INTEGER PRIMARY KEY CHECK(id=1), snapshot TEXT NOT NULL CHECK(json_valid(snapshot))
    );
    CREATE TABLE IF NOT EXISTS source_audit(
      id INTEGER PRIMARY KEY CHECK(id=1), report TEXT NOT NULL CHECK(json_valid(report))
    );
    CREATE TABLE IF NOT EXISTS spatial_audit(
      id INTEGER PRIMARY KEY CHECK(id=1), report TEXT NOT NULL CHECK(json_valid(report))
    );
    CREATE TABLE IF NOT EXISTS shops(
      shop_no TEXT PRIMARY KEY, title TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('target','benchmark'))
    );
    CREATE TABLE IF NOT EXISTS zones(
      id TEXT PRIMARY KEY, shop_no TEXT NOT NULL REFERENCES shops(shop_no),
      name TEXT NOT NULL, color TEXT NOT NULL, polygon_points TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      CHECK(json_valid(polygon_points))
    );
    CREATE TABLE IF NOT EXISTS slots(
      id TEXT PRIMARY KEY, label TEXT NOT NULL, ordinal INTEGER NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS zone_slot_facts(
      shop_no TEXT NOT NULL REFERENCES shops(shop_no),
      zone_id TEXT NOT NULL REFERENCES zones(id), date TEXT NOT NULL,
      slot_id TEXT NOT NULL REFERENCES slots(id),
      couriers_planned INTEGER, couriers_actual INTEGER,
      orders_planned INTEGER, orders_delivered INTEGER,
      orders_on_time INTEGER,
      provenance TEXT NOT NULL CHECK(provenance IN ('DEMO_SYNTHETIC','SCENARIO_EDITED','OPERATOR_IMPORT')),
      updated_at TEXT NOT NULL,
      PRIMARY KEY(shop_no,zone_id,date,slot_id),
      CHECK(couriers_planned IS NULL OR couriers_planned >= 0),
      CHECK(couriers_actual IS NULL OR couriers_actual >= 0),
      CHECK(orders_planned IS NULL OR orders_planned >= 0),
      CHECK(orders_delivered IS NULL OR orders_delivered >= 0),
      CHECK(orders_on_time IS NULL OR orders_on_time >= 0),
      CHECK(orders_on_time IS NULL OR orders_delivered IS NULL OR orders_on_time <= orders_delivered)
    );
    CREATE TABLE IF NOT EXISTS daily_observations(
      shop_no TEXT NOT NULL REFERENCES shops(shop_no), date TEXT NOT NULL,
      metric TEXT NOT NULL, value REAL NOT NULL, unit TEXT NOT NULL,
      provenance TEXT NOT NULL, semantics_status TEXT NOT NULL,
      source_ref TEXT NOT NULL, source_hash TEXT NOT NULL, imported_at TEXT NOT NULL,
      PRIMARY KEY(shop_no,date,metric,source_ref)
    );
    CREATE TABLE IF NOT EXISTS import_log(
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, source_hash TEXT NOT NULL UNIQUE,
      source_ref TEXT NOT NULL, rows_added INTEGER NOT NULL, imported_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_facts_shop_date ON zone_slot_facts(shop_no,date);
    CREATE INDEX IF NOT EXISTS idx_daily_shop_date ON daily_observations(shop_no,date);
  `);
  db.query('INSERT OR IGNORE INTO schema_migrations(version, applied_at) VALUES (1, ?)').run(new Date().toISOString());
}
