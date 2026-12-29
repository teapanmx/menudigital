import { DEFAULT_SETTINGS } from './config.js';
import { SEED_CATEGORIES, SEED_MODIFIERS, SEED_ITEMS, createSampleOrders } from './seed.js';

const DB_NAME = 'hotchos_rincon_db';
const DB_VERSION = 1;

let idbPromise = null;
let backendAvailable = false;
let backendChecked = false;

export function isBackendAvailable() {
  return backendAvailable;
}

function openIDB() {
  if (idbPromise) return idbPromise;
  idbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB no está disponible en este navegador'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('categories')) {
        db.createObjectStore('categories', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('items')) {
        db.createObjectStore('items', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('modifiers')) {
        db.createObjectStore('modifiers', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('orders')) {
        const os = db.createObjectStore('orders', { keyPath: 'id' });
        os.createIndex('created_at', 'created_at', { unique: false });
        os.createIndex('status', 'status', { unique: false });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('sync_logs')) {
        db.createObjectStore('sync_logs', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return idbPromise;
}

async function idbGetAll(storeName) {
  const db = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(storeName, key) {
  const db = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(storeName, value) {
  const db = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve(value);
    tx.onerror = () => reject(tx.error);
  });
}

async function idbReplaceAll(storeName, values) {
  const db = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.clear();
    for (const v of values) store.put(v);
    tx.oncomplete = () => resolve(values);
    tx.onerror = () => reject(tx.error);
  });
}

async function apiFetch(path, options = {}, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(path, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(sessionStorage.getItem('adminPin') ? { 'x-admin-pin': sessionStorage.getItem('adminPin') } : {}),
        ...(options.headers || {})
      },
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      const err = new Error(errData.error || `HTTP ${res.status}`);
      err.status = res.status;
      err.payload = errData;
      throw err;
    }
    return await res.json();
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

export async function probeBackend() {
  if (location.protocol === 'file:') {
    backendAvailable = false;
    backendChecked = true;
    return false;
  }
  try {
    const data = await apiFetch('/api/health', {}, 2200);
    backendAvailable = Boolean(data && data.ok);
  } catch {
    backendAvailable = false;
  }
  backendChecked = true;
  return backendAvailable;
}

export async function initDatabase() {
  if (!backendChecked) await probeBackend();

  if (backendAvailable) {
    try {
      const [catalog, orders, settings] = await Promise.all([
        apiFetch('/api/catalog'),
        apiFetch('/api/orders'),
        apiFetch('/api/settings')
      ]);
      await Promise.all([
        idbReplaceAll('categories', catalog.categories || []),
        idbReplaceAll('items', catalog.items || []),
        idbReplaceAll('modifiers', catalog.modifiers || []),
        idbReplaceAll('orders', orders.orders || []),
        idbPut('meta', { key: 'settings', value: { ...DEFAULT_SETTINGS, ...(settings.settings || {}) } })
      ]);
      return {
        mode: 'backend',
        categories: catalog.categories || [],
        items: catalog.items || [],
        modifiers: catalog.modifiers || [],
        orders: (orders.orders || []).sort((a, b) => new Date(b.created_at) - new Date(a.created_at)),
        settings: { ...DEFAULT_SETTINGS, ...(settings.settings || {}) }
      };
    } catch (err) {
      console.warn('Backend unreachable during init, falling back to IndexedDB:', err);
      backendAvailable = false;
    }
  }

  // Local-first IndexedDB bootstrap
  let [categories, items, modifiers, orders, settingsRec, seededFlag] = await Promise.all([
    idbGetAll('categories'),
    idbGetAll('items'),
    idbGetAll('modifiers'),
    idbGetAll('orders'),
    idbGet('meta', 'settings'),
    idbGet('meta', 'seeded_v1')
  ]);

  if (!seededFlag || items.length === 0) {
    categories = SEED_CATEGORIES;
    modifiers = SEED_MODIFIERS;
    items = SEED_ITEMS;
    orders = orders.length ? orders : createSampleOrders();
    await Promise.all([
      idbReplaceAll('categories', categories),
      idbReplaceAll('modifiers', modifiers),
      idbReplaceAll('items', items),
      idbReplaceAll('orders', orders),
      idbPut('meta', { key: 'seeded_v1', value: true }),
      idbPut('meta', { key: 'folio_seq', value: 1002 }),
      idbPut('meta', { key: 'settings', value: DEFAULT_SETTINGS })
    ]);
    settingsRec = { value: DEFAULT_SETTINGS };
  }

  return {
    mode: 'local',
    categories: categories.sort((a, b) => (a.sort_order || 99) - (b.sort_order || 99)),
    items,
    modifiers,
    orders: orders.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)),
    settings: { ...DEFAULT_SETTINGS, ...(settingsRec?.value || {}) }
  };
}

export async function nextFolio() {
  const rec = await idbGet('meta', 'folio_seq');
  const next = (rec?.value || 1002) + 1;
  await idbPut('meta', { key: 'folio_seq', value: next });
  return `HDR-${next}`;
}

export async function saveSettings(settings) {
  const merged = { ...DEFAULT_SETTINGS, ...settings };
  await idbPut('meta', { key: 'settings', value: merged });
  if (backendAvailable) {
    try {
      const res = await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(merged)
      });
      if (res && res.settings) {
        await idbPut('meta', { key: 'settings', value: { ...merged, ...res.settings } });
        return { ...merged, ...res.settings };
      }
    } catch (err) {
      console.warn('Could not persist settings to backend:', err);
    }
  }
  return merged;
}

export async function saveCatalog({ categories, items, modifiers, source = 'manual' }) {
  await Promise.all([
    idbReplaceAll('categories', categories),
    idbReplaceAll('items', items),
    idbReplaceAll('modifiers', modifiers),
    addSyncLog('catalog', 'ok', `${items.length} productos, ${categories.length} categorías (${source})`)
  ]);
  if (backendAvailable) {
    try {
      await apiFetch('/api/catalog', {
        method: 'PUT',
        body: JSON.stringify({ categories, items, modifiers, source })
      });
    } catch (err) {
      console.warn('Could not persist catalog to backend:', err);
    }
  }
}

export async function createOrder(orderData) {
  if (backendAvailable) {
    const res = await apiFetch('/api/orders', {
      method: 'POST',
      body: JSON.stringify(orderData)
    });
    if (res && res.order) {
      await idbPut('orders', res.order);
      return res.order;
    }
  }

  const folio = orderData.folio || (await nextFolio());
  const now = new Date().toISOString();
  const order = {
    ...orderData,
    id: orderData.id || `ord-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    folio,
    status: 'new',
    printed_count: 0,
    loyverse_status: orderData.loyverse_status || 'pending',
    loyverse_receipt_number: null,
    loyverse_error: null,
    whatsapp_sent: false,
    created_at: now,
    updated_at: now
  };
  await idbPut('orders', order);
  return order;
}

export async function updateOrder(orderId, patch) {
  if (backendAvailable) {
    try {
      const res = await apiFetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        method: 'PATCH',
        body: JSON.stringify(patch)
      });
      if (res && res.order) {
        await idbPut('orders', res.order);
        return res.order;
      }
    } catch (err) {
      console.warn('Backend updateOrder failed, updating locally:', err);
    }
  }

  const existing = await idbGet('orders', orderId);
  if (!existing) throw new Error('Pedido no encontrado');
  const updated = {
    ...existing,
    ...patch,
    updated_at: new Date().toISOString()
  };
  await idbPut('orders', updated);
  return updated;
}

export async function getOrders() {
  if (backendAvailable) {
    try {
      const res = await apiFetch('/api/orders');
      if (res && Array.isArray(res.orders)) {
        await idbReplaceAll('orders', res.orders);
        return res.orders.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      }
    } catch {
      // fall through to IndexedDB
    }
  }
  const orders = await idbGetAll('orders');
  return orders.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

export async function addSyncLog(type, status, message, details = null) {
  const entry = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type,
    status,
    message,
    details,
    created_at: new Date().toISOString()
  };
  await idbPut('sync_logs', entry);
  return entry;
}

export async function getSyncLogs() {
  const logs = await idbGetAll('sync_logs');
  return logs.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 30);
}

export async function exportDatabaseJSON() {
  const [categories, items, modifiers, orders, settingsRec, logs] = await Promise.all([
    idbGetAll('categories'),
    idbGetAll('items'),
    idbGetAll('modifiers'),
    idbGetAll('orders'),
    idbGet('meta', 'settings'),
    idbGetAll('sync_logs')
  ]);
  return {
    app: 'Los Jochos del Rincón',
    exported_at: new Date().toISOString(),
    categories,
    items,
    modifiers,
    orders,
    settings: settingsRec?.value || DEFAULT_SETTINGS,
    sync_logs: logs
  };
}

export async function importDatabaseJSON(data) {
  if (!data || !Array.isArray(data.items) || !Array.isArray(data.orders)) {
    throw new Error('Archivo de respaldo inválido');
  }
  await Promise.all([
    idbReplaceAll('categories', data.categories || SEED_CATEGORIES),
    idbReplaceAll('items', data.items),
    idbReplaceAll('modifiers', data.modifiers || SEED_MODIFIERS),
    idbReplaceAll('orders', data.orders)
  ]);
  if (data.settings) await saveSettings(data.settings);
  if (backendAvailable) {
    await saveCatalog({
      categories: data.categories || SEED_CATEGORIES,
      items: data.items,
      modifiers: data.modifiers || SEED_MODIFIERS,
      source: 'import'
    });
  }
}

export async function resetDemoData() {
  await Promise.all([
    idbReplaceAll('categories', SEED_CATEGORIES),
    idbReplaceAll('modifiers', SEED_MODIFIERS),
    idbReplaceAll('items', SEED_ITEMS),
    idbReplaceAll('orders', createSampleOrders()),
    idbPut('meta', { key: 'folio_seq', value: 1002 }),
    idbPut('meta', { key: 'seeded_v1', value: true })
  ]);
}
