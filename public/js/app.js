import { DEFAULT_SETTINGS, formatMoney, escapeHtml, isOpenNow } from './config.js';
import {
  initDatabase,
  saveSettings,
  saveCatalog,
  createOrder,
  updateOrder,
  getOrders,
  isBackendAvailable
} from './db.js';
import { syncLoyverseCatalog, registerSaleInLoyverse, resolvePaymentType } from './loyverse.js';
import {
  connectBluetoothPrinter,
  disconnectBluetoothPrinter,
  getPrinterStatus,
  printOrderBluetooth,
  renderThermalTicketHtml,
  subscribePrinterStatus
} from './bluetooth-printer.js';
import { playNewOrderChime, playSuccessDing, playStatusTick, playErrorBuzz } from './audio.js';
import { startRealtime, emitRealtime, subscribeRealtime } from './realtime.js';

import { renderMenuView } from './views/menu.js';
import { renderCartView } from './views/cart.js';
import { renderKitchenView, stopKitchenTimers } from './views/kitchen.js';
import { renderOrdersView } from './views/orders.js';
import { renderAdminView } from './views/admin.js';

const CART_STORAGE_KEY = 'hotchos_cart_v1';

const state = {
  route: 'menu',
  categories: [],
  items: [],
  modifiers: [],
  orders: [],
  cart: loadCartFromStorage(),
  settings: { ...DEFAULT_SETTINGS },
  dbMode: 'local'
};

let deferredInstallPrompt = null;
const notifiedOrderIds = new Set();

function loadCartFromStorage() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function persistCart() {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(state.cart));
  } catch {
    // ignore
  }
}

function toast(message, type = 'ok') {
  const stack = document.getElementById('toastStack');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const ico = type === 'ok' ? '✅' : type === 'err' ? '⚠️' : type === 'warn' ? '⚡' : 'ℹ️';
  el.innerHTML = `<span>${ico}</span><span>${escapeHtml(message)}</span>`;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, 3200);
}

function openModal(html) {
  const root = document.getElementById('modalRoot');
  const sheet = document.getElementById('modalSheet');
  sheet.innerHTML = html;
  root.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  return sheet;
}

function closeModal() {
  const root = document.getElementById('modalRoot');
  root.classList.add('hidden');
  document.body.style.overflow = '';
}

function updateChrome() {
  // Brand subtitle
  const sub = document.getElementById('brandSub');
  if (sub) {
    sub.textContent = `${isOpenNow(state.settings) ? 'del Rincón · Abierto' : 'del Rincón · Cerrado'}`;
  }

  // Connection pill
  const connDot = document.getElementById('connDot');
  const connLabel = document.getElementById('connLabel');
  if (connDot && connLabel) {
    if (isBackendAvailable()) {
      connDot.className = 'dot dot-ok';
      connLabel.textContent = 'En línea';
    } else {
      connDot.className = 'dot dot-warn';
      connLabel.textContent = 'Local';
    }
  }

  // Nav active state
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.route === state.route);
  });

  // Cart badges & floating CTA
  const cartQty = state.cart.reduce((acc, l) => acc + Number(l.quantity || 0), 0);
  const cartTotal = state.cart.reduce((acc, l) => acc + Number(l.line_total || 0), 0);
  const navCart = document.getElementById('navCartBadge');
  if (navCart) {
    navCart.textContent = String(cartQty);
    navCart.classList.toggle('hidden', cartQty === 0);
  }
  const fc = document.getElementById('floatingCartBtn');
  if (fc) {
    document.getElementById('fcCount').textContent = String(cartQty);
    document.getElementById('fcTotal').textContent = formatMoney(cartTotal, state.settings.currencySymbol);
    fc.classList.toggle('hidden', state.route !== 'menu' || cartQty === 0);
  }

  // Kitchen badge (new + preparing)
  const kCount = state.orders.filter((o) => o.status === 'new').length;
  const navK = document.getElementById('navKitchenBadge');
  if (navK) {
    navK.textContent = String(kCount);
    navK.classList.toggle('hidden', kCount === 0);
  }
}

function renderCurrentRoute() {
  stopKitchenTimers();
  const main = document.getElementById('mainView');
  if (!main) return;
  const ctx = { state, actions };

  if (state.route === 'menu') renderMenuView(main, ctx);
  else if (state.route === 'cart') renderCartView(main, ctx);
  else if (state.route === 'cocina') renderKitchenView(main, ctx);
  else if (state.route === 'pedidos') renderOrdersView(main, ctx);
  else if (state.route === 'admin') renderAdminView(main, ctx);
  else renderMenuView(main, ctx);

  updateChrome();
}

function isAdminUnlocked() { return Boolean(sessionStorage.getItem('adminPin')); }
function applyAdminNav() {
  document.querySelectorAll('.admin-only').forEach((b) => b.classList.toggle('hidden', !isAdminUnlocked()));
  const lock = document.getElementById('navLock');
  if (lock) lock.querySelector('.nav-lbl').textContent = isAdminUnlocked() ? 'Salir' : 'Equipo';
}
async function toggleAdminLock() {
  if (isAdminUnlocked()) {
    sessionStorage.removeItem('adminPin');
    applyAdminNav();
    navigate('menu');
    toast('Sesión de equipo cerrada', 'ok');
    return;
  }
  const pin = prompt('PIN del equipo Los Jochos:');
  if (!pin) return;
  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin })
    });
    if (!res.ok) throw new Error('PIN incorrecto');
    sessionStorage.setItem('adminPin', pin);
    applyAdminNav();
    await actions.reloadAll();
    navigate('cocina');
    toast('Bienvenido, equipo 🔥', 'ok');
  } catch (err) {
    toast(err.message, 'err');
  }
}

function navigate(route) {
  if (['cocina', 'pedidos', 'admin'].includes(route) && !isAdminUnlocked()) route = 'menu';
  const valid = ['menu', 'cart', 'cocina', 'pedidos', 'admin'];
  state.route = valid.includes(route) ? route : 'menu';
  if (location.hash.replace('#', '') !== state.route) {
    history.replaceState(null, '', `#${state.route}`);
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
  renderCurrentRoute();
}

async function handleIncomingNewOrder(order) {
  if (!order || !order.id || notifiedOrderIds.has(order.id)) return;
  notifiedOrderIds.add(order.id);
  // Play chime in kitchen
  if (state.settings.kitchenSoundEnabled) {
    playNewOrderChime();
  }
  toast(`Nuevo pedido ${order.folio} (${order.customer_name})`, 'ok');

  // Auto-print via Bluetooth if connected and enabled
  const bt = getPrinterStatus();
  if (state.settings.kitchenAutoPrint && bt.connected) {
    try {
      await printOrderBluetooth(order, state.settings, 'kitchen');
      const updated = await updateOrder(order.id, {
        printed_count: Number(order.printed_count || 0) + 1
      });
      upsertOrderInState(updated);
      toast(`Ticket ${order.folio} impreso por Bluetooth`, 'ok');
    } catch (err) {
      playErrorBuzz();
      toast(`Auto-impresión falló: ${err.message}`, 'err');
    }
  }
}

function upsertOrderInState(order) {
  const idx = state.orders.findIndex((o) => o.id === order.id);
  if (idx >= 0) state.orders[idx] = order;
  else state.orders.unshift(order);
  state.orders.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

function openTicketModal(order, mode = 'kitchen') {
  const ticketHtml = renderThermalTicketHtml(order, state.settings, mode);
  const bt = getPrinterStatus();
  const sheet = openModal(`
    <div class="modal-grabber"></div>
    <div class="modal-body">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
        <h3 style="margin:0;font-family:var(--font-display)">Vista previa térmica (${state.settings.printerPaperWidth}mm)</h3>
        <button class="btn btn-ghost btn-sm" id="tkSwitchMode">${mode === 'kitchen' ? 'Ver venta' : 'Ver comanda'}</button>
      </div>
      <div style="background:#181411;padding:14px;border-radius:14px;margin-bottom:12px">
        ${ticketHtml}
      </div>
      <div class="grid-2" style="margin-bottom:8px">
        <button class="btn btn-gold btn-sm" id="tkPrintBt">${bt.connected ? '📶 Imprimir Bluetooth' : '📶 Conectar BT'}</button>
        <button class="btn btn-dark btn-sm" id="tkPrintSys">🖨️ Impresión sistema</button>
      </div>
      <button class="btn btn-ghost btn-block btn-sm" id="tkClose">Cerrar</button>
    </div>
  `);

  sheet.querySelector('#tkSwitchMode')?.addEventListener('click', () => {
    openTicketModal(order, mode === 'kitchen' ? 'customer' : 'kitchen');
  });

  sheet.querySelector('#tkPrintBt')?.addEventListener('click', async () => {
    try {
      if (!getPrinterStatus().connected) {
        await actions.connectPrinter();
      }
      await printOrderBluetooth(order, state.settings, mode);
      const updated = await updateOrder(order.id, {
        printed_count: Number(order.printed_count || 0) + 1
      });
      upsertOrderInState(updated);
      toast(`Ticket ${order.folio} enviado por Bluetooth`, 'ok');
      renderCurrentRoute();
    } catch (err) {
      toast(`No se pudo imprimir por BT: ${err.message}`, 'err');
    }
  });

  sheet.querySelector('#tkPrintSys')?.addEventListener('click', () => {
    const printArea = document.getElementById('printArea');
    printArea.innerHTML = ticketHtml;
    window.print();
  });

  sheet.querySelector('#tkClose')?.addEventListener('click', closeModal);
}

const actions = {
  navigate,
  toast,
  openModal,
  closeModal,
  openTicketModal,

  addToCart(item) {
    const modsTotal = (item.modifiers || []).reduce((acc, m) => acc + Number(m.price || 0), 0);
    const sig = `${item.variant_id}|${(item.modifiers || []).map((m) => m.modifier_option_id).sort().join(',')}|${item.note || ''}`;
    const existing = state.cart.find((l) => l.signature === sig);

    if (existing) {
      existing.quantity += Number(item.quantity || 1);
      existing.line_total = (Number(existing.unit_price) + modsTotal) * existing.quantity;
    } else {
      const qty = Number(item.quantity || 1);
      state.cart.push({
        ...item,
        signature: sig,
        quantity: qty,
        line_total: (Number(item.unit_price) + modsTotal) * qty
      });
    }
    persistCart();
    playStatusTick();
    toast(`Agregado: ${item.item_name}`, 'ok');
    updateChrome();
  },

  updateCartQty(idx, delta) {
    const line = state.cart[idx];
    if (!line) return;
    const modsTotal = (line.modifiers || []).reduce((acc, m) => acc + Number(m.price || 0), 0);
    line.quantity += delta;
    if (line.quantity <= 0) state.cart.splice(idx, 1);
    else line.line_total = (Number(line.unit_price) + modsTotal) * line.quantity;
    persistCart();
    renderCurrentRoute();
  },

  clearCart() {
    state.cart = [];
    persistCart();
    renderCurrentRoute();
  },

  async submitOrder(orderDraft) {
    const payType = resolvePaymentType(orderDraft, state.settings);
    let order = await createOrder({
      ...orderDraft,
      payment_type_id: payType.id,
      source: 'PWA'
    });

    // Clear cart
    state.cart = [];
    persistCart();
    upsertOrderInState(order);

    // Optional auto-register sale in Loyverse
    if (state.settings.loyverseAutoRegister) {
      try {
        const res = await registerSaleInLoyverse(order, state.settings);
        order = await updateOrder(order.id, {
          loyverse_status: res.simulated ? 'simulated' : 'synced',
          loyverse_receipt_number: res.receipt_number,
          loyverse_error: null
        });
        upsertOrderInState(order);
      } catch (err) {
        order = await updateOrder(order.id, {
          loyverse_status: 'failed',
          loyverse_error: err.message
        });
        upsertOrderInState(order);
        toast(`Pedido guardado, pero falló Loyverse: ${err.message}`, 'warn');
      }
    }

    // Notify other tabs (Cocina KDS) + handle local chime/auto-print
    notifiedOrderIds.add(order.id);
    emitRealtime('order_created', { order });
    playSuccessDing();
    // Auto-print directly if running in single-tab mode with printer attached
    const bt = getPrinterStatus();
    if (state.settings.kitchenAutoPrint && bt.connected) {
      try {
        await printOrderBluetooth(order, state.settings, 'kitchen');
        const printed = await updateOrder(order.id, {
          printed_count: Number(order.printed_count || 0) + 1
        });
        upsertOrderInState(printed);
        order = printed;
        toast(`Ticket ${order.folio} impreso por Bluetooth`, 'ok');
      } catch (err) {
        playErrorBuzz();
        toast(`Auto-impresión falló: ${err.message}`, 'err');
      }
    }

    renderCurrentRoute();
    return order;
  },

  async markOrderWhatsAppSent(orderId) {
    const updated = await updateOrder(orderId, { whatsapp_sent: true });
    upsertOrderInState(updated);
    emitRealtime('order_updated', { order: updated });
    updateChrome();
  },

  async setOrderStatus(orderId, status) {
    const updated = await updateOrder(orderId, { status });
    upsertOrderInState(updated);
    emitRealtime('order_updated', { order: updated });
    playStatusTick();
    toast(`Pedido ${updated.folio} → ${status}`, 'ok');
    renderCurrentRoute();
  },

  async syncOrderToLoyverse(order) {
    try {
      const res = await registerSaleInLoyverse(order, state.settings);
      const updated = await updateOrder(order.id, {
        loyverse_status: res.simulated ? 'simulated' : 'synced',
        loyverse_receipt_number: res.receipt_number,
        loyverse_error: null
      });
      upsertOrderInState(updated);
      emitRealtime('order_updated', { order: updated });
      toast(
        res.simulated
          ? `Simulado en Loyverse (${res.receipt_number}). Activa tu token para envío real.`
          : `Venta registrada en Loyverse: ${res.receipt_number}`,
        res.simulated ? 'warn' : 'ok'
      );
      renderCurrentRoute();
    } catch (err) {
      const updated = await updateOrder(order.id, {
        loyverse_status: 'failed',
        loyverse_error: err.message
      });
      upsertOrderInState(updated);
      toast(`Error Loyverse: ${err.message}`, 'err');
      renderCurrentRoute();
    }
  },

  async syncCatalog() {
    toast('Sincronizando catálogo desde Loyverse…', 'info');
    try {
      const res = await syncLoyverseCatalog(state.settings);
      state.categories = res.categories;
      state.items = res.items;
      state.modifiers = res.modifiers;
      await saveCatalog({
        categories: res.categories,
        items: res.items,
        modifiers: res.modifiers,
        source: 'loyverse'
      });

      const settingsPatch = { loyverseLastSync: new Date().toISOString() };
      if (Array.isArray(res.stores) && res.stores.length && !state.settings.loyverseStoreId) {
        settingsPatch.loyverseStoreId = res.stores[0].id;
        settingsPatch.loyverseStoreName = res.stores[0].name;
      }
      if (Array.isArray(res.payment_types) && res.payment_types.length) {
        settingsPatch.loyversePaymentTypes = res.payment_types.filter((p) => !p.deleted_at);
      }
      state.settings = await saveSettings({ ...state.settings, ...settingsPatch });
      toast(`Catálogo actualizado: ${res.items.length} productos`, 'ok');
      renderCurrentRoute();
    } catch (err) {
      toast(err.message, 'warn');
    }
  },

  async updateSettings(patch) {
    state.settings = await saveSettings({ ...state.settings, ...patch });
    emitRealtime('settings_updated', { settings: state.settings });
    renderCurrentRoute();
  },

  async connectPrinter() {
    try {
      const status = await connectBluetoothPrinter();
      toast(`Impresora conectada: ${status.deviceName}`, 'ok');
      renderCurrentRoute();
    } catch (err) {
      toast(err.message || 'Cancelado', 'warn');
    }
  },

  async disconnectPrinter() {
    await disconnectBluetoothPrinter();
    toast('Impresora desconectada', 'info');
    renderCurrentRoute();
  },

  async printOrderOrPreview(order, mode = 'kitchen') {
    const bt = getPrinterStatus();
    if (bt.connected) {
      try {
        await printOrderBluetooth(order, state.settings, mode);
        const updated = await updateOrder(order.id, {
          printed_count: Number(order.printed_count || 0) + 1
        });
        upsertOrderInState(updated);
        toast(`Ticket ${order.folio} impreso por Bluetooth`, 'ok');
        renderCurrentRoute();
        return;
      } catch (err) {
        toast(`Fallo BT (${err.message}). Abriendo vista previa.`, 'warn');
      }
    }
    openTicketModal(order, mode);
  },

  async simulateIncomingOrder() {
    const sampleItem = state.items[0] || {
      id: 'item-hotcho-clasico',
      item_name: 'Jocho del Rincón Clásico',
      variants: [{ variant_id: 'var-hc-ind', sku: 'HC-IND', name: 'Individual', price: 65 }]
    };
    const v = sampleItem.variants[0];
    const order = await createOrder({
      order_type: ['pickup', 'delivery', 'dine_in'][Math.floor(Math.random() * 3)],
      payment_method: ['cash', 'card', 'transfer'][Math.floor(Math.random() * 3)],
      payment_type_id: resolvePaymentType({ payment_method: 'cash' }, state.settings).id,
      customer_name: ['Luis Ramírez', 'Ana Torres', 'Diego Cruz', 'Fernanda Ruiz'][Math.floor(Math.random() * 4)],
      customer_phone: '5511223344',
      address: 'Calle Morelos #102, Col. Rincón',
      table_number: '3',
      notes: 'Pedido de prueba KDS + Bluetooth',
      items: [
        {
          item_id: sampleItem.id,
          variant_id: v.variant_id,
          item_name: sampleItem.item_name,
          variant_name: v.name,
          sku: v.sku || '',
          unit_price: Number(v.price),
          quantity: 2,
          modifiers: [{ modifier_option_id: 'opt-h-tocino', name: 'Tocino extra crujiente', price: 18 }],
          line_total: (Number(v.price) + 18) * 2,
          note: 'Bien caliente'
        }
      ],
      subtotal: (Number(v.price) + 18) * 2,
      delivery_fee: 0,
      total: (Number(v.price) + 18) * 2,
      source: 'KDS-SIM'
    });
    upsertOrderInState(order);
    emitRealtime('order_created', { order });
    await handleIncomingNewOrder(order);
    renderCurrentRoute();
    return order;
  },

  async reloadOrders() {
    state.orders = await getOrders();
    renderCurrentRoute();
    toast('Pedidos actualizados', 'ok');
  },

  async reloadAll() {
    const data = await initDatabase();
    state.categories = data.categories;
    state.items = data.items;
    state.modifiers = data.modifiers;
    state.orders = data.orders;
    state.settings = data.settings;
    state.dbMode = data.mode;
    renderCurrentRoute();
  }
};

function setupPWA() {
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker
      .register('./sw.js')
      .catch((err) => console.warn('SW registration skipped:', err));
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    document.getElementById('btnInstallPwa')?.classList.remove('hidden');
  });

  document.getElementById('btnInstallPwa')?.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    document.getElementById('btnInstallPwa')?.classList.add('hidden');
  });
}

async function bootstrap() {
  // Bind static shell events
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.route));
  });
  document.getElementById('brandHome')?.addEventListener('click', () => navigate('menu'));
  document.getElementById('navLock')?.addEventListener('click', toggleAdminLock);
  applyAdminNav();
  document.getElementById('floatingCartBtn')?.addEventListener('click', () => navigate('cart'));
  document.getElementById('btnSyncBadge')?.addEventListener('click', () => navigate('admin'));
  document.getElementById('modalRoot')?.addEventListener('click', (e) => {
    if (e.target.id === 'modalRoot') closeModal();
  });

  window.addEventListener('hashchange', () => {
    const h = location.hash.replace('#', '');
    if (h && h !== state.route) {
      state.route = h;
      renderCurrentRoute();
    }
  });

  subscribePrinterStatus(() => {
    if (state.route === 'cocina' || state.route === 'admin') {
      renderCurrentRoute();
    }
  });

  // Load DB (backend or IndexedDB fallback)
  const initial = await initDatabase();
  state.categories = initial.categories;
  state.items = initial.items;
  state.modifiers = initial.modifiers;
  state.orders = initial.orders;
  state.settings = initial.settings;
  state.dbMode = initial.mode;

  // Initial route from hash
  const hashRoute = location.hash.replace('#', '');
  state.route = ['menu', 'cart', 'cocina', 'pedidos', 'admin'].includes(hashRoute) ? hashRoute : 'menu';
  renderCurrentRoute();

  // Start real-time sync (SSE + BroadcastChannel)
  startRealtime((status) => {
    const dot = document.getElementById('connDot');
    const lbl = document.getElementById('connLabel');
    if (!dot || !lbl) return;
    if (status === 'connected') {
      dot.className = 'dot dot-ok';
      lbl.textContent = 'Tiempo real';
    } else if (status === 'reconnecting') {
      dot.className = 'dot dot-warn';
      lbl.textContent = 'Reconectando';
    } else {
      dot.className = 'dot dot-warn';
      lbl.textContent = 'Local';
    }
  });

  subscribeRealtime(async (event) => {
    if (event.type === 'order_created' && event.payload?.order) {
      const incoming = event.payload.order;
      const alreadyExists = state.orders.some((o) => o.id === incoming.id);
      upsertOrderInState(incoming);
      if (!alreadyExists) {
        await handleIncomingNewOrder(incoming);
      }
      if (state.route === 'cocina' || state.route === 'pedidos') renderCurrentRoute();
      else updateChrome();
    } else if (event.type === 'order_updated' && event.payload?.order) {
      upsertOrderInState(event.payload.order);
      if (state.route === 'cocina' || state.route === 'pedidos') renderCurrentRoute();
      else updateChrome();
    } else if (event.type === 'settings_updated' && event.payload?.settings) {
      state.settings = { ...state.settings, ...event.payload.settings };
      updateChrome();
    } else if (event.type === 'catalog_updated') {
      await actions.reloadAll();
    }
  });

  setupPWA();
}

bootstrap().catch((err) => {
  console.error('Fatal bootstrap error:', err);
  toast('Error al iniciar la aplicación', 'err');
});
