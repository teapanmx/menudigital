import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SQLITE_FILE = path.join(DATA_DIR, 'hotchos.sqlite');
const JSON_FILE = path.join(DATA_DIR, 'hotchos-db.json');

let driver = 'json';
let sqliteDb = null;

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function emptyState() {
  return {
    folio_seq: 1002,
    categories: [],
    items: [],
    modifiers: [],
    orders: [],
    settings: {},
    sync_logs: []
  };
}

function readJsonState() {
  ensureDataDir();
  if (!fs.existsSync(JSON_FILE)) {
    const init = emptyState();
    fs.writeFileSync(JSON_FILE, JSON.stringify(init, null, 2));
    return init;
  }
  try {
    return { ...emptyState(), ...JSON.parse(fs.readFileSync(JSON_FILE, 'utf8')) };
  } catch {
    return emptyState();
  }
}

function writeJsonState(state) {
  ensureDataDir();
  const tmp = `${JSON_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, JSON_FILE);
}

export async function initStore(seedData = {}) {
  ensureDataDir();

  // Prefer native node:sqlite (Node 22.5+) with zero external deps
  try {
    const mod = await import('node:sqlite');
    if (mod && mod.DatabaseSync) {
      sqliteDb = new mod.DatabaseSync(SQLITE_FILE);
      sqliteDb.exec(`
        CREATE TABLE IF NOT EXISTS kv_store (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS orders (
          id TEXT PRIMARY KEY,
          folio TEXT NOT NULL,
          status TEXT NOT NULL,
          order_type TEXT NOT NULL,
          customer_name TEXT NOT NULL,
          customer_phone TEXT,
          total REAL NOT NULL,
          loyverse_status TEXT,
          loyverse_receipt_number TEXT,
          payload TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
        CREATE TABLE IF NOT EXISTS sync_logs (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL,
          status TEXT NOT NULL,
          message TEXT NOT NULL,
          details TEXT,
          created_at TEXT NOT NULL
        );
      `);
      driver = 'sqlite';

      if (!kvGet('catalog') && seedData.items?.length) {
        saveCatalog({
          categories: seedData.categories || [],
          items: seedData.items || [],
          modifiers: seedData.modifiers || []
        });
      }
      if (!kvGet('folio_seq')) {
        kvSet('folio_seq', 1002);
      }
      if (getOrders().length === 0 && seedData.orders?.length) {
        for (const o of seedData.orders) upsertOrderSqlite(o);
      }
      return { driver, file: SQLITE_FILE };
    }
  } catch {
    // Node < 22.5 falls back cleanly to atomic JSON file persistence
  }

  driver = 'json';
  const state = readJsonState();
  if ((!state.items || state.items.length === 0) && seedData.items?.length) {
    state.categories = seedData.categories || [];
    state.items = seedData.items || [];
    state.modifiers = seedData.modifiers || [];
    if (!state.orders.length && seedData.orders?.length) state.orders = seedData.orders;
    writeJsonState(state);
  }
  return { driver, file: JSON_FILE };
}

export function getDriverInfo() {
  return { driver, file: driver === 'sqlite' ? SQLITE_FILE : JSON_FILE };
}

function kvGet(key) {
  if (driver === 'sqlite') {
    const row = sqliteDb.prepare('SELECT value FROM kv_store WHERE key = ?').get(key);
    return row ? JSON.parse(row.value) : null;
  }
  const st = readJsonState();
  return st[key] ?? null;
}

function kvSet(key, value) {
  const now = new Date().toISOString();
  if (driver === 'sqlite') {
    sqliteDb
      .prepare(
        `INSERT INTO kv_store (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      )
      .run(key, JSON.stringify(value), now);
    return;
  }
  const st = readJsonState();
  st[key] = value;
  writeJsonState(st);
}

export function getCatalog() {
  if (driver === 'sqlite') {
    return kvGet('catalog') || { categories: [], items: [], modifiers: [] };
  }
  const st = readJsonState();
  return {
    categories: st.categories || [],
    items: st.items || [],
    modifiers: st.modifiers || []
  };
}

export function saveCatalog({ categories = [], items = [], modifiers = [] }) {
  if (driver === 'sqlite') {
    kvSet('catalog', { categories, items, modifiers });
    return;
  }
  const st = readJsonState();
  st.categories = categories;
  st.items = items;
  st.modifiers = modifiers;
  writeJsonState(st);
}

export function getSettings() {
  return kvGet('settings') || {};
}

export function saveSettings(settings) {
  kvSet('settings', settings);
  return settings;
}

export function nextFolio() {
  const current = Number(kvGet('folio_seq') || 1002) + 1;
  kvSet('folio_seq', current);
  return `HDR-${current}`;
}

function upsertOrderSqlite(order) {
  sqliteDb
    .prepare(
      `INSERT INTO orders (id, folio, status, order_type, customer_name, customer_phone, total, loyverse_status, loyverse_receipt_number, payload, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         status = excluded.status,
         loyverse_status = excluded.loyverse_status,
         loyverse_receipt_number = excluded.loyverse_receipt_number,
         payload = excluded.payload,
         updated_at = excluded.updated_at`
    )
    .run(
      order.id,
      order.folio,
      order.status,
      order.order_type,
      order.customer_name || 'Cliente',
      order.customer_phone || '',
      Number(order.total || 0),
      order.loyverse_status || 'pending',
      order.loyverse_receipt_number || null,
      JSON.stringify(order),
      order.created_at,
      order.updated_at
    );
}

export function getOrders() {
  if (driver === 'sqlite') {
    const rows = sqliteDb.prepare('SELECT payload FROM orders ORDER BY created_at DESC LIMIT 500').all();
    return rows.map((r) => JSON.parse(r.payload));
  }
  const st = readJsonState();
  return [...(st.orders || [])].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

export function getOrderById(id) {
  if (driver === 'sqlite') {
    const row = sqliteDb.prepare('SELECT payload FROM orders WHERE id = ?').get(id);
    return row ? JSON.parse(row.payload) : null;
  }
  const st = readJsonState();
  return (st.orders || []).find((o) => o.id === id) || null;
}

export function createOrder(orderData) {
  const now = new Date().toISOString();
  const order = {
    ...orderData,
    id: orderData.id || `ord-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    folio: orderData.folio || nextFolio(),
    status: orderData.status || 'new',
    printed_count: 0,
    loyverse_status: orderData.loyverse_status || 'pending',
    loyverse_receipt_number: null,
    loyverse_error: null,
    whatsapp_sent: false,
    created_at: now,
    updated_at: now
  };

  if (driver === 'sqlite') {
    upsertOrderSqlite(order);
    return order;
  }
  const st = readJsonState();
  st.orders.unshift(order);
  writeJsonState(st);
  return order;
}

export function updateOrder(id, patch) {
  const existing = getOrderById(id);
  if (!existing) return null;
  const updated = {
    ...existing,
    ...patch,
    updated_at: new Date().toISOString()
  };

  if (driver === 'sqlite') {
    upsertOrderSqlite(updated);
    return updated;
  }
  const st = readJsonState();
  const idx = st.orders.findIndex((o) => o.id === id);
  if (idx >= 0) st.orders[idx] = updated;
  writeJsonState(st);
  return updated;
}

export function addSyncLog(type, status, message, details = null) {
  const entry = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type,
    status,
    message,
    details,
    created_at: new Date().toISOString()
  };
  if (driver === 'sqlite') {
    sqliteDb
      .prepare('INSERT INTO sync_logs (id, type, status, message, details, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(entry.id, entry.type, entry.status, entry.message, details ? JSON.stringify(details) : null, entry.created_at);
    return entry;
  }
  const st = readJsonState();
  st.sync_logs.unshift(entry);
  st.sync_logs = st.sync_logs.slice(0, 100);
  writeJsonState(st);
  return entry;
}
