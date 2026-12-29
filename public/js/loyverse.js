import { PAYMENT_LABELS, makeSvgDish } from './config.js';
import { isBackendAvailable, addSyncLog } from './db.js';

const LOYVERSE_BASE = 'https://api.loyverse.com/v1.0';

function mapColorHex(colorName) {
  const map = {
    RED: ['#991B1B', '#231010'],
    ORANGE: ['#9A3412', '#23120D'],
    YELLOW: ['#92400E', '#21160B'],
    GREEN: ['#166534', '#0F1F16'],
    BLUE: ['#1E40AF', '#0F172A'],
    PURPLE: ['#6B21A8', '#1A0F26'],
    PINK: ['#9D174D', '#210F18'],
    GREY: ['#475569', '#111827']
  };
  return map[colorName] || ['#8C1D13', '#1E1512'];
}

function guessIcon(categoryName = '') {
  const n = categoryName.toLowerCase();
  if (n.includes('hot') || n.includes('perro') || n.includes('joch') || n.includes('dog')) return '🌭';
  if (n.includes('hamb') || n.includes('burg') || n.includes('smash')) return '🍔';
  if (n.includes('papa') || n.includes('extra') || n.includes('snack') || n.includes('aro')) return '🍟';
  if (n.includes('bebid') || n.includes('refres') || n.includes('agua') || n.includes('jugo')) return '🥤';
  if (n.includes('postr') || n.includes('dulce')) return '🍨';
  if (n.includes('combo') || n.includes('paq')) return '🔥';
  return '🍽️';
}

export function normalizeLoyverseCatalog({ categories = [], items = [], modifiers = [] }) {
  const normCats = categories
    .filter((c) => !c.deleted_at)
    .map((c, idx) => ({
      id: c.id,
      name: c.name,
      color: c.color || 'RED',
      sort_order: idx + 1,
      icon: guessIcon(c.name)
    }));

  const normMods = modifiers
    .filter((m) => !m.deleted_at)
    .map((m) => ({
      id: m.id,
      name: m.name,
      modifier_options: (m.modifier_options || [])
        .filter((o) => !o.deleted_at)
        .map((o) => ({
          id: o.id,
          name: o.name,
          price: Number(o.price || 0)
        }))
    }));

  const normItems = items
    .filter((it) => !it.deleted_at)
    .map((it) => {
      const [c1, c2] = mapColorHex(it.color);
      const cat = normCats.find((c) => c.id === it.category_id);
      const emoji = guessIcon(cat?.name || it.item_name);
      const fallback = makeSvgDish((it.item_name || 'Platillo').slice(0, 18), emoji, c1, c2);

      const variants = (it.variants || [])
        .filter((v) => !v.deleted_at)
        .map((v) => {
          const storePrice = Array.isArray(v.stores) && v.stores.length
            ? v.stores.find((s) => s.price != null)?.price
            : null;
          const price = Number(storePrice ?? v.default_price ?? v.price ?? 0);
          const optName = [v.option1_value, v.option2_value, v.option3_value]
            .filter(Boolean)
            .join(' / ');
          return {
            variant_id: v.variant_id,
            sku: v.sku || '',
            name: optName || 'Estándar',
            price
          };
        });

      const available =
        variants.length > 0 &&
        !(Array.isArray(it.variants) && it.variants.every((v) => v.available_for_sale === false));

      return {
        id: it.id,
        item_name: it.item_name,
        description: it.description || '',
        category_id: it.category_id || (normCats[0]?.id ?? 'sin-categoria'),
        image_url: it.image_url || fallback,
        fallback_image: fallback,
        badge: '',
        available,
        modifier_ids: Array.isArray(it.modifier_ids) ? it.modifier_ids : [],
        variants: variants.length
          ? variants
          : [{ variant_id: it.id, sku: '', name: 'Estándar', price: 0 }]
      };
    });

  return { categories: normCats, items: normItems, modifiers: normMods };
}

async function fetchPaginatedDirect(endpoint, token, listKey) {
  const results = [];
  let cursor = null;
  let guard = 0;
  do {
    const qs = new URLSearchParams({ limit: '250' });
    if (cursor) qs.set('cursor', cursor);
    const res = await fetch(`${LOYVERSE_BASE}/${endpoint}?${qs}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Loyverse ${endpoint} (${res.status}): ${txt || res.statusText}`);
    }
    const json = await res.json();
    if (Array.isArray(json[listKey])) results.push(...json[listKey]);
    cursor = json.cursor || null;
    guard += 1;
  } while (cursor && guard < 20);
  return results;
}

export async function syncLoyverseCatalog(settings) {
  const useProxy = isBackendAvailable() && settings.loyverseMode !== 'direct';

  if (useProxy) {
    const res = await fetch('/api/loyverse/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(sessionStorage.getItem('adminPin') ? { 'x-admin-pin': sessionStorage.getItem('adminPin') } : {}) },
      body: JSON.stringify({
        token: settings.loyverseAccessToken || undefined,
        storeId: settings.loyverseStoreId || undefined
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al sincronizar desde Loyverse');
    await addSyncLog(
      'loyverse_catalog',
      'ok',
      `Sincronizado via proxy: ${data.items.length} productos, ${data.categories.length} categorías`
    );
    return data;
  }

  // Direct browser call (works only if CORS proxy/extension is active or Loyverse enables CORS)
  if (!settings.loyverseAccessToken) {
    throw new Error('Configura tu Personal Access Token de Loyverse o inicia el servidor Node.js con LOYVERSE_ACCESS_TOKEN.');
  }

  try {
    const [categories, items, modifiers, stores, paymentTypes] = await Promise.all([
      fetchPaginatedDirect('categories', settings.loyverseAccessToken, 'categories'),
      fetchPaginatedDirect('items', settings.loyverseAccessToken, 'items'),
      fetchPaginatedDirect('modifiers', settings.loyverseAccessToken, 'modifiers'),
      fetchPaginatedDirect('stores', settings.loyverseAccessToken, 'stores').catch(() => []),
      fetchPaginatedDirect('payment_types', settings.loyverseAccessToken, 'payment_types').catch(() => [])
    ]);
    const normalized = normalizeLoyverseCatalog({ categories, items, modifiers });
    await addSyncLog(
      'loyverse_catalog',
      'ok',
      `Sincronización directa: ${normalized.items.length} productos`
    );
    return {
      ...normalized,
      stores,
      payment_types: paymentTypes
    };
  } catch (err) {
    if (err.name === 'TypeError' || /Failed to fetch|CORS/i.test(err.message)) {
      throw new Error(
        'El navegador bloqueó la conexión directa a Loyverse (CORS). Ejecuta el servidor incluido (`node server/server.js`) para sincronizar de forma segura por proxy.'
      );
    }
    throw err;
  }
}

export function resolvePaymentType(order, settings) {
  const list = settings.loyversePaymentTypes || [];
  const wanted = PAYMENT_LABELS[order.payment_method]?.loyverseType || 'CASH';
  const matchById = list.find((p) => p.id === order.payment_type_id);
  if (matchById) return matchById;
  const matchByType = list.find((p) => p.type === wanted);
  if (matchByType) return matchByType;
  return list[0] || { id: 'pay-cash-demo', name: 'Efectivo', type: 'CASH' };
}

/**
 * Construye un payload estricto para POST /v1.0/receipts de Loyverse.
 * Nota: Loyverse API v1.0 requiere el objeto en la raíz (NO envuelto en { receipts: [...] })
 * y admite un solo método de pago en payments[].
 */
export function buildLoyverseReceiptPayload(order, settings) {
  const paymentType = resolvePaymentType(order, settings);
  const lineItems = (order.items || []).map((line) => {
    const modifiers = (line.modifiers || [])
      .filter((m) => m.modifier_option_id)
      .map((m) => ({
        modifier_option_id: m.modifier_option_id
      }));

    const itemPayload = {
      item_id: line.item_id,
      variant_id: line.variant_id,
      item_name: line.item_name,
      variant_name: line.variant_name || undefined,
      sku: line.sku || undefined,
      quantity: Number(line.quantity),
      price: Number(line.unit_price),
      total_money: Number(line.line_total),
      line_note: line.note || undefined
    };
    if (modifiers.length) itemPayload.line_modifiers = modifiers;
    return itemPayload;
  });

  // If delivery fee exists, include it as an explicit note (or line item if configured)
  const noteParts = [
    `Folio: ${order.folio}`,
    `Cliente: ${order.customer_name}`,
    order.customer_phone ? `Tel: ${order.customer_phone}` : '',
    `Tipo: ${order.order_type}`,
    order.address ? `Dir: ${order.address}` : '',
    order.table_number ? `Mesa: ${order.table_number}` : '',
    order.delivery_fee > 0 ? `Envío: $${order.delivery_fee}` : '',
    order.notes ? `Nota: ${order.notes}` : ''
  ].filter(Boolean);

  return {
    store_id: settings.loyverseStoreId || 'store-demo-rincon',
    pos_device_id: settings.loyversePosDeviceId || undefined,
    source: 'Los Jochos PWA',
    receipt_date: order.created_at || new Date().toISOString(),
    line_items: lineItems,
    payments: [
      {
        payment_type_id: paymentType.id,
        name: paymentType.name,
        type: paymentType.type,
        money_amount: Number(order.total)
      }
    ],
    total_money: Number(order.total),
    note: noteParts.join(' | ').slice(0, 500)
  };
}

export async function registerSaleInLoyverse(order, settings) {
  const payload = buildLoyverseReceiptPayload(order, settings);

  // If token/integration is not enabled, record a clear simulated receipt for demo testing
  if (!settings.loyverseEnabled || (!settings.loyverseAccessToken && !isBackendAvailable())) {
    const simulatedNum = `SIM-${order.folio.replace(/\D/g, '') || Math.floor(Math.random() * 9000 + 1000)}`;
    await addSyncLog(
      'loyverse_sale',
      'simulated',
      `Pedido ${order.folio} preparado en modo demo (${simulatedNum}). Activa Loyverse en Ajustes para enviarlo real.`,
      payload
    );
    return {
      ok: true,
      simulated: true,
      receipt_number: simulatedNum,
      payload
    };
  }

  if (isBackendAvailable() && settings.loyverseMode !== 'direct') {
    const res = await fetch('/api/loyverse/receipts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(sessionStorage.getItem('adminPin') ? { 'x-admin-pin': sessionStorage.getItem('adminPin') } : {}) },
      body: JSON.stringify({
        orderId: order.id,
        payload,
        token: settings.loyverseAccessToken || undefined
      })
    });
    const data = await res.json();
    if (!res.ok) {
      await addSyncLog('loyverse_sale', 'error', `Error ${order.folio}: ${data.error}`, data);
      throw new Error(data.error || 'No se pudo registrar el recibo en Loyverse');
    }
    await addSyncLog(
      'loyverse_sale',
      data.simulated ? 'simulated' : 'ok',
      `Recibo ${data.receipt_number || order.folio} ${data.simulated ? '(demo)' : 'registrado en Loyverse'}`
    );
    return {
      ok: true,
      simulated: Boolean(data.simulated),
      receipt_number: data.receipt_number,
      receipt: data.receipt,
      payload
    };
  }

  // Direct POST /v1.0/receipts
  const res = await fetch(`${LOYVERSE_BASE}/receipts`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${settings.loyverseAccessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.errors?.[0]?.details || data?.message || `HTTP ${res.status}`;
    await addSyncLog('loyverse_sale', 'error', `Error ${order.folio}: ${msg}`, data);
    throw new Error(msg);
  }
  await addSyncLog('loyverse_sale', 'ok', `Recibo ${data.receipt_number} creado en Loyverse`);
  return {
    ok: true,
    simulated: false,
    receipt_number: data.receipt_number || data.id,
    receipt: data,
    payload
  };
}
