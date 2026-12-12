import * as SQLite from "expo-sqlite";

let db: SQLite.SQLiteDatabase | null = null;

export function getOfflineDb() {
  if (!db) {
    db = SQLite.openDatabaseSync("nka_offline.db");
    db.execSync(`
      CREATE TABLE IF NOT EXISTS sync_outbox (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        entity_type TEXT NOT NULL,
        payload TEXT NOT NULL,
        idempotency_key TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL DEFAULT 'pending',
        attempts INTEGER NOT NULL DEFAULT 0,
        server_status TEXT,
        last_error TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS local_cache (
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (entity_type, entity_id)
      );
      CREATE TABLE IF NOT EXISTS price_cache (
        product_id TEXT NOT NULL,
        price_pcs INTEGER NOT NULL,
        price_carton INTEGER NOT NULL,
        effective_at TEXT NOT NULL,
        PRIMARY KEY (product_id, effective_at)
      );
      CREATE TABLE IF NOT EXISTS sync_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
    const columns = db.getAllSync<{ name: string }>("PRAGMA table_info(sync_outbox)");
    if (!columns.some((column) => column.name === "server_status")) db.execSync("ALTER TABLE sync_outbox ADD COLUMN server_status TEXT");
    if (!columns.some((column) => column.name === "last_error")) db.execSync("ALTER TABLE sync_outbox ADD COLUMN last_error TEXT");
  }
  return db;
}

export function enqueueOutbox(entityType: string, payload: object, idempotencyKey: string) {
  const database = getOfflineDb();
  database.runSync(
    `INSERT OR IGNORE INTO sync_outbox (entity_type, payload, idempotency_key) VALUES (?,?,?)`,
    entityType,
    JSON.stringify(payload),
    idempotencyKey,
  );
}

const offlineTypes = ["customer", "sale", "manifest", "visit", "biop", "return", "photo"] as const;
export type OfflineEntity = (typeof offlineTypes)[number];

export function cacheEntity(entityType: string, entityId: string, payload: object) {
  getOfflineDb().runSync(
    `INSERT INTO local_cache (entity_type, entity_id, payload, updated_at) VALUES (?,?,?,datetime('now'))
     ON CONFLICT(entity_type, entity_id) DO UPDATE SET payload=excluded.payload, updated_at=datetime('now')`,
    entityType,
    entityId,
    JSON.stringify(payload),
  );
}

export function enqueueOffline(entityType: OfflineEntity, payload: object, idempotencyKey: string) {
  enqueueOutbox(entityType, payload, idempotencyKey);
}

export function updateOutboxPayload(id: number, payload: object) {
  getOfflineDb().runSync("UPDATE sync_outbox SET payload=? WHERE id=?", JSON.stringify(payload), id);
}

export function readCachedEntities<T extends Record<string, unknown>>(entityType: string): T[] {
  return getOfflineDb().getAllSync<{ payload: string }>(
    "SELECT payload FROM local_cache WHERE entity_type=? ORDER BY updated_at DESC",
    entityType,
  ).flatMap((row) => {
    try { return [JSON.parse(row.payload) as T]; } catch { return []; }
  });
}

export function readOutboxSummary() {
  const database = getOfflineDb();
  const rows = database.getAllSync<{ status: string; count: number }>(
    "SELECT status, COUNT(*) AS count FROM sync_outbox GROUP BY status ORDER BY status",
  );
  return rows.reduce<Record<string, number>>((summary, row) => {
    summary[row.status] = row.count;
    return summary;
  }, {});
}

export type OutboxEntry = {
  id: number;
  entity_type: OfflineEntity;
  payload: string;
  idempotency_key: string;
  status: string;
  attempts: number;
  server_status: string | null;
  last_error: string | null;
};

export function listOutbox() {
  return getOfflineDb().getAllSync<OutboxEntry>(
    "SELECT id, entity_type, payload, idempotency_key, status, attempts, server_status, last_error FROM sync_outbox ORDER BY id",
  );
}

export function updateOutbox(id: number, status: string, serverStatus: string | null, error: string | null, incrementAttempts = true) {
  getOfflineDb().runSync(
    `UPDATE sync_outbox SET status=?, server_status=?, last_error=?, attempts=attempts+${incrementAttempts ? 1 : 0} WHERE id=?`,
    status,
    serverStatus,
    error,
    id,
  );
}

export function cacheBootstrap(data: { products?: Array<Record<string, unknown>>; customers?: Array<Record<string, unknown>>; expenseCategories?: Array<Record<string, unknown>>; gpsValidationRadius?: { radiusMeters?: number } | null; serverTime?: string }) {
  const database = getOfflineDb();
  database.withTransactionSync(() => {
    for (const product of data.products ?? []) {
      if (typeof product.id === "string") {
        cacheEntity("product", product.id, product);
        const effectiveAt = typeof product.effectiveAt === "string" ? product.effectiveAt : "current";
        database.runSync(`INSERT INTO price_cache(product_id,price_pcs,price_carton,effective_at) VALUES(?,?,?,?) ON CONFLICT(product_id,effective_at) DO UPDATE SET price_pcs=excluded.price_pcs,price_carton=excluded.price_carton`, product.id, Number(product.pricePcs ?? 0), Number(product.priceCarton ?? 0), effectiveAt);
      }
    }
    for (const customer of data.customers ?? []) {
      if (typeof customer.id === "string") cacheEntity("customer", customer.id, customer);
    }
    for (const category of data.expenseCategories ?? []) {
      if (typeof category.id === "string") cacheEntity("expense_category", category.id, category);
    }
    if (Object.prototype.hasOwnProperty.call(data, "gpsValidationRadius")) {
      const radiusMeters = data.gpsValidationRadius?.radiusMeters;
      if (typeof radiusMeters === "number" && Number.isFinite(radiusMeters) && radiusMeters > 0) {
        database.runSync("INSERT INTO sync_meta(key,value) VALUES('gps_validation_radius_meters',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", String(radiusMeters));
        if (data.serverTime) database.runSync("INSERT INTO sync_meta(key,value) VALUES('gps_validation_radius_server_time',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", data.serverTime);
      } else {
        // A fresh bootstrap with no configured radius must invalidate any
        // older cached value; otherwise the offline UI can enforce stale policy.
        database.runSync("DELETE FROM sync_meta WHERE key IN ('gps_validation_radius_meters','gps_validation_radius_server_time')");
      }
    }
  });
}

export function getSyncMeta(key: string) {
  return getOfflineDb().getFirstSync<{ value: string }>("SELECT value FROM sync_meta WHERE key=?", key)?.value;
}

export function getSyncCursor() {
  return getOfflineDb().getFirstSync<{ value: string }>("SELECT value FROM sync_meta WHERE key='last_sync_at'")?.value;
}

export function setSyncCursor(value: string) {
  getOfflineDb().runSync("INSERT INTO sync_meta(key,value) VALUES('last_sync_at',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", value);
}
