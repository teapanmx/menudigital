import crypto from 'node:crypto';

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

function guessIcon(name = '') {
  const n = name.toLowerCase();
  if (n.includes('hot') || n.includes('dog') || n.includes('joch') || n.includes('perro')) return '🌭';
  if (n.includes('hamb') || n.includes('burg') || n.includes('smash')) return '🍔';
  if (n.includes('papa') || n.includes('extra') || n.includes('snack') || n.includes('aro')) return '🍟';
  if (n.includes('bebid') || n.includes('refres') || n.includes('agua')) return '🥤';
  if (n.includes('combo') || n.includes('paq')) return '🔥';
  return '🍽️';
}


const REAL_IMAGES = [
  [/hotdog cl[aá]sico|jocho cl[aá]sico/i, './assets/reales/jocho-clasico.jpg'],
  [/hotdog junior|jocho junior/i, './assets/reales/jocho-junior.jpg'],
  [/pavo/i, './assets/reales/jocho-pavo.jpg'],
  [/italiano|chistorro/i, './assets/reales/jocho-italiano.jpg'],
  [/asar/i, './assets/reales/jocho-asar.jpg'],
  [/jumbo/i, './assets/reales/jocho-jumbo.jpg'],
  [/hamburguesa junior/i, './assets/reales/burger-junior.jpg'],
  [/hamburguesa cl[aá]sica|combo cl[aá]sica/i, './assets/reales/burger-clasica.jpg'],
  [/doble/i, './assets/reales/burger-doble.jpg'],
  [/m[aá]xima/i, './assets/reales/burger-maxima.jpg'],
  [/salchipapas/i, './assets/reales/salchipapas.jpg'],
  [/papas preparadas/i, './assets/reales/papas-preparadas.jpg'],
  [/combo|paquete/i, './assets/reales/burger-clasica.jpg'],
  [/hotdog|jocho/i, './assets/reales/jocho-clasico.jpg'],
  [/hamburguesa/i, './assets/reales/burger-clasica.jpg']
];
function realImageFor(name){ const hit = REAL_IMAGES.find(([re]) => re.test(name || '')); return hit ? hit[1] : ''; }

function makeFallbackSvg(title, emoji, c1, c2) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="600" height="600" fill="url(#g)"/><circle cx="300" cy="270" r="160" fill="rgba(0,0,0,0.22)"/><text x="300" y="308" text-anchor="middle" font-size="146">${emoji}</text><text x="300" y="505" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="30" fill="#FFF3DF">${title.replace(/[<>&"]/g, '')}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

async function fetchPaginated(endpoint, token, listKey) {
  const results = [];
  let cursor = null;
  let guard = 0;

  do {
    const qs = new URLSearchParams({ limit: '250' });
    if (cursor) qs.set('cursor', cursor);

    const res = await fetch(`${LOYVERSE_BASE}/${endpoint}?${qs}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json'
      }
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Loyverse GET /${endpoint} respondió ${res.status}: ${txt || res.statusText}`);
    }

    const data = await res.json();
    if (Array.isArray(data[listKey])) {
      results.push(...data[listKey]);
    }
    cursor = data.cursor || null;
    guard += 1;
  } while (cursor && guard < 25);

  return results;
}


// --- Acomodo del menú para clientes (Los Jochos) ---
const MENU_CATEGORIES = [
  { id: 'cat-jochos', name: 'Jochos', color: 'RED', icon: '🌭' },
  { id: 'cat-hamburguesas', name: 'Hamburguesas', color: 'ORANGE', icon: '🍔' },
  { id: 'cat-combos', name: 'Combos', color: 'YELLOW', icon: '🔥' },
  { id: 'cat-papas', name: 'Papas', color: 'YELLOW', icon: '🍟' },
  { id: 'cat-bebidas', name: 'Bebidas', color: 'BLUE', icon: '🥤' },
  { id: 'cat-antojos', name: 'Antojos', color: 'GREEN', icon: '🌮' }
];
const HIDDEN_ITEMS = new Set(['envio', 'encargo', '+ papas', 'quesadilla', 'horchata', 'paquete baby', 'pastor']);
function normalizeName(name = '') {
  return name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}
function menuCategoryFor(itemName = '') {
  const n = normalizeName(itemName);
  if (n.startsWith('hotdog') || n.startsWith('jocho')) return 'cat-jochos';
  if (n.startsWith('hamburguesa')) return 'cat-hamburguesas';
  if (n.startsWith('combo') || n.startsWith('paquete')) return 'cat-combos';
  if (n.includes('salchipapas') || n.includes('papas preparadas')) return 'cat-papas';
  if (n.includes('coca') || n.includes('refresco') || n.includes('horchata') || n.includes('agua')) return 'cat-bebidas';
  return 'cat-antojos';
}
function arrangeForMenu(items) {
  const visible = items
    .filter((it) => !HIDDEN_ITEMS.has(normalizeName(it.item_name)))
    .map((it) => ({ ...it, category_id: menuCategoryFor(it.item_name) }));
  const used = new Set(visible.map((it) => it.category_id));
  const categories = MENU_CATEGORIES
    .filter((c) => used.has(c.id))
    .map((c, idx) => ({ ...c, sort_order: idx + 1 }));
  return { categories, items: visible };
}

export async function syncCatalogFromLoyverse(token, preferredStoreId = null) {
  if (!token) {
    throw new Error('Falta LOYVERSE_ACCESS_TOKEN. Configúralo en .env o en la pantalla de Ajustes.');
  }

  const [rawCategories, rawItems, rawModifiers, stores, paymentTypes] = await Promise.all([
    fetchPaginated('categories', token, 'categories'),
    fetchPaginated('items', token, 'items'),
    fetchPaginated('modifiers', token, 'modifiers'),
    fetchPaginated('stores', token, 'stores').catch(() => []),
    fetchPaginated('payment_types', token, 'payment_types').catch(() => [])
  ]);

  const categories = rawCategories
    .filter((c) => !c.deleted_at)
    .map((c, idx) => ({
      id: c.id,
      name: c.name,
      color: c.color || 'RED',
      sort_order: idx + 1,
      icon: guessIcon(c.name)
    }));

  const modifiers = rawModifiers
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

  const items = rawItems
    .filter((it) => !it.deleted_at)
    .map((it) => {
      const cat = categories.find((c) => c.id === it.category_id);
      const [c1, c2] = mapColorHex(it.color);
      const emoji = guessIcon(cat?.name || it.item_name);
      const fallback = makeFallbackSvg((it.item_name || 'Platillo').slice(0, 18), emoji, c1, c2);

      const variants = (it.variants || [])
        .filter((v) => !v.deleted_at)
        .map((v) => {
          const storeEntry = Array.isArray(v.stores)
            ? preferredStoreId
              ? v.stores.find((s) => s.store_id === preferredStoreId) || v.stores[0]
              : v.stores[0]
            : null;
          const price = Number(storeEntry?.price ?? v.default_price ?? v.price ?? 0);
          const name = [v.option1_value, v.option2_value, v.option3_value].filter(Boolean).join(' / ');
          return {
            variant_id: v.variant_id,
            sku: v.sku || '',
            name: name || 'Estándar',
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
        category_id: it.category_id || (categories[0]?.id ?? 'sin-categoria'),
        image_url: realImageFor(it.item_name) || it.image_url || fallback,
        fallback_image: fallback,
        badge: '',
        available,
        modifier_ids: Array.isArray(it.modifier_ids) ? it.modifier_ids : [],
        variants: variants.length
          ? variants
          : [{ variant_id: it.id, sku: '', name: 'Estándar', price: 0 }]
      };
    });

  const arranged = arrangeForMenu(items);
  return {
    categories: arranged.categories,
    items: arranged.items,
    modifiers: modifiers.filter((m) => !normalizeName(m.name).includes('pastor')),
    stores: stores.filter((s) => !s.deleted_at),
    payment_types: paymentTypes.filter((p) => !p.deleted_at)
  };
}

/**
 * Envía un recibo a POST /v1.0/receipts.
 * Importante: el objeto JSON va en la raíz (NO dentro de { receipts: [...] })
 * y Loyverse v1.0 permite solo un tipo de pago en payments[].
 */
export async function createLoyverseReceipt(payload, token) {
  if (!token) {
    throw new Error('Falta LOYVERSE_ACCESS_TOKEN para registrar el recibo real.');
  }
  if (!payload || !payload.store_id) {
    throw new Error('El recibo requiere store_id de Loyverse.');
  }

  const sanitized = {
    ...payload,
    payments: Array.isArray(payload.payments) ? payload.payments.slice(0, 1) : []
  };

  const res = await fetch(`${LOYVERSE_BASE}/receipts`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify(sanitized)
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = data?.errors?.[0]?.details || data?.errors?.[0]?.code || data?.message || res.statusText;
    throw new Error(`Loyverse POST /receipts (${res.status}): ${detail}`);
  }

  return data;
}

/** Valida la firma X-Loyverse-Signature (HMAC-SHA1 hex) para webhooks OAuth */
export function verifyLoyverseWebhookSignature(rawBody, signatureHeader, clientSecret) {
  if (!signatureHeader || !clientSecret) return false;
  const computed = crypto.createHmac('sha1', clientSecret).update(rawBody).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(signatureHeader));
  } catch {
    return false;
  }
}
