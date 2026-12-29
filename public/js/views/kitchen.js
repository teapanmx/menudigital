import { ORDER_STATUS, ORDER_TYPES, elapsedMinutes, formatTime, escapeHtml, isOpenNow } from '../config.js';
import { getPrinterStatus } from '../bluetooth-printer.js';
import { buildKitchenStatusMessage, openWhatsApp } from '../whatsapp.js';

let kdsFilter = 'active'; // active | new | preparing | ready | delivered
let timerInterval = null;

export function stopKitchenTimers() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

export function renderKitchenView(container, ctx) {
  const { state, actions } = ctx;
  const { orders, settings } = state;
  const bt = getPrinterStatus();

  const counts = {
    active: orders.filter((o) => ['new', 'preparing', 'ready'].includes(o.status)).length,
    new: orders.filter((o) => o.status === 'new').length,
    preparing: orders.filter((o) => o.status === 'preparing').length,
    ready: orders.filter((o) => o.status === 'ready').length,
    delivered: orders.filter((o) => o.status === 'delivered').length
  };

  const filtered = orders
    .filter((o) => {
      if (kdsFilter === 'active') return ['new', 'preparing', 'ready'].includes(o.status);
      return o.status === kdsFilter;
    })
    .sort((a, b) => {
      const rank = { new: 0, preparing: 1, ready: 2, delivered: 3, cancelled: 4 };
      if (rank[a.status] !== rank[b.status]) return (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
      return new Date(a.created_at) - new Date(b.created_at);
    });

  container.innerHTML = `
    <div class="section-heading" style="margin-top:2px">
      <h2>🔥 Cocina en Tiempo Real</h2>
      <small>${counts.new} nuevo${counts.new === 1 ? '' : 's'} · ${counts.preparing} en plancha</small>
    </div>

    <div class="kds-toolbar">
      <div class="kds-bt-status">
        <span class="dot ${bt.connected ? 'dot-ok' : 'dot-warn'}"></span>
        <span>
          ${
            bt.connected
              ? `BT: ${escapeHtml(bt.deviceName)}`
              : bt.supported
                ? 'Impresora BT desconectada'
                : 'BT no soportado (usa ticket/print)'
          }
        </span>
      </div>
      <div class="kds-actions">
        <button class="btn ${bt.connected ? 'btn-dark' : 'btn-gold'} btn-sm" id="btnKdsBtConnect">
          ${bt.connected ? '🔌 Desconectar' : '📶 Conectar BT'}
        </button>
        <button class="btn ${settings.kitchenAutoPrint ? 'btn-primary' : 'btn-dark'} btn-sm" id="btnToggleAutoPrint" title="Impresión automática al llegar nuevo pedido">
          ${settings.kitchenAutoPrint ? '🖨️ Auto: ON' : '🖨️ Auto: OFF'}
        </button>
        <button class="btn ${settings.kitchenSoundEnabled ? 'btn-dark' : 'btn-ghost'} btn-sm" id="btnToggleSound" title="Alerta sonora">
          ${settings.kitchenSoundEnabled ? '🔔' : '🔕'}
        </button>
        <button class="btn ${isOpenNow(settings) ? 'btn-primary' : 'btn-dark'} btn-sm" id="btnPlancha" title="Abrir o cerrar el menu (norte, lluvia, polvo)">${isOpenNow(settings) ? '🔥 Plancha encendida' : '⚫ Plancha apagada'}</button>
        <button class="btn btn-dark btn-sm" id="btnSimulateOrder" title="Crear pedido de prueba para probar sonido e impresión">
          🧪 Simular
        </button>
      </div>
    </div>

    <div class="kds-filters">
      ${[
        ['active', `Activos (${counts.active})`],
        ['new', `Nuevos (${counts.new})`],
        ['preparing', `Preparando (${counts.preparing})`],
        ['ready', `Listos (${counts.ready})`],
        ['delivered', `Entregados (${counts.delivered})`]
      ]
        .map(
          ([key, label]) =>
            `<button class="kds-pill ${kdsFilter === key ? 'active' : ''}" data-filter="${key}">${label}</button>`
        )
        .join('')}
    </div>

    ${
      filtered.length
        ? `<div class="kds-grid">${filtered.map((o) => renderKitchenCard(o)).join('')}</div>`
        : `<div class="empty-state">
            <div class="empty-ico">👨‍🍳</div>
            <h3>Sin comandas en esta vista</h3>
            <p>Los nuevos pedidos aparecerán aquí al instante con alerta sonora e impresión automática por Bluetooth.</p>
          </div>`
    }
  `;

  // Toolbar bindings
  container.querySelector('#btnKdsBtConnect')?.addEventListener('click', () => {
    if (bt.connected) {
      actions.disconnectPrinter();
    } else {
      actions.connectPrinter();
    }
  });

  container.querySelector('#btnToggleAutoPrint')?.addEventListener('click', () => {
    actions.updateSettings({ kitchenAutoPrint: !settings.kitchenAutoPrint });
  });

  container.querySelector('#btnToggleSound')?.addEventListener('click', () => {
    actions.updateSettings({ kitchenSoundEnabled: !settings.kitchenSoundEnabled });
  });

  container.querySelector('#btnPlancha')?.addEventListener('click', async () => { const abrir = !isOpenNow(settings); await actions.updateSettings({ isOpen: abrir }); actions.toast(abrir ? 'Plancha encendida: menu abierto' : 'Plancha apagada: menu cerrado', 'ok'); });
  container.querySelector('#btnSimulateOrder')?.addEventListener('click', () => {
    actions.simulateIncomingOrder();
  });

  // Filters
  container.querySelectorAll('.kds-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      kdsFilter = btn.dataset.filter;
      renderKitchenView(container, ctx);
    });
  });

  // Ticket actions
  container.querySelectorAll('[data-advance]').forEach((btn) => {
    btn.addEventListener('click', () => {
      actions.setOrderStatus(btn.dataset.id, btn.dataset.advance);
    });
  });

  container.querySelectorAll('[data-print]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const order = orders.find((o) => o.id === btn.dataset.print);
      if (order) actions.printOrderOrPreview(order, 'kitchen');
    });
  });

  container.querySelectorAll('[data-wa]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const order = orders.find((o) => o.id === btn.dataset.wa);
      if (!order) return;
      const msg = buildKitchenStatusMessage(order, order.status, settings);
      openWhatsApp(order.customer_phone || settings.whatsappPhone, msg, settings.whatsappCountryCode);
      actions.toast(`Mensaje de "${ORDER_STATUS[order.status]?.label}" listo en WhatsApp`, 'ok');
    });
  });

  // Live timer refresh every 30s while on Kitchen view
  stopKitchenTimers();
  timerInterval = setInterval(() => {
    if (!container.querySelector('.kds-grid')) {
      stopKitchenTimers();
      return;
    }
    container.querySelectorAll('[data-timer-iso]').forEach((el) => {
      const mins = elapsedMinutes(el.dataset.timerIso);
      el.textContent = mins === 0 ? 'Ahora' : `${mins} min`;
      el.classList.remove('warn', 'late');
      if (mins >= 15) el.classList.add('late');
      else if (mins >= 8) el.classList.add('warn');
    });
  }, 30000);
}

function renderKitchenCard(order) {
  const st = ORDER_STATUS[order.status] || ORDER_STATUS.new;
  const typeInfo = ORDER_TYPES[order.order_type] || ORDER_TYPES.pickup;
  const mins = elapsedMinutes(order.created_at);
  const timerCls = mins >= 15 ? 'late' : mins >= 8 ? 'warn' : '';

  const itemsHtml = (order.items || [])
    .map((it) => {
      const modsTxt = (it.modifiers || []).map((m) => m.name).join(' · ');
      return `
        <div class="kds-item-line">
          <div class="kds-item-main">
            <span class="kds-qty">${it.quantity}×</span>
            <span>${escapeHtml(it.item_name)}${it.variant_name && it.variant_name !== 'Individual' && it.variant_name !== 'Estándar' ? ` <small style="color:var(--text-muted)">(${escapeHtml(it.variant_name)})</small>` : ''}</span>
          </div>
          ${modsTxt ? `<div class="kds-mods">+ ${escapeHtml(modsTxt)}</div>` : ''}
          ${it.note ? `<div class="kds-note">★ ${escapeHtml(it.note)}</div>` : ''}
        </div>
      `;
    })
    .join('');

  return `
    <article class="kds-ticket status-${escapeHtml(order.status)}">
      <div class="kds-head">
        <div>
          <span class="kds-folio">${escapeHtml(order.folio)}</span>
          <span style="font-size:0.75rem;color:var(--text-muted);margin-left:6px">${formatTime(order.created_at)}</span>
        </div>
        <span class="kds-timer ${timerCls}" data-timer-iso="${escapeHtml(order.created_at)}">
          ${mins === 0 ? 'Ahora' : `${mins} min`}
        </span>
      </div>

      <div class="kds-meta">
        <span class="tag">${typeInfo.icon} ${escapeHtml(typeInfo.label)}</span>
        <span class="tag" style="background:${st.bg};color:${st.color}">${escapeHtml(st.label)}</span>
        <strong style="color:var(--text)">${escapeHtml(order.customer_name)}</strong>
        ${order.table_number ? `<span class="tag tag-warn">Mesa #${escapeHtml(order.table_number)}</span>` : ''}
        ${order.printed_count > 0 ? `<span class="tag tag-ok">🖨️ ×${order.printed_count}</span>` : ''}
      </div>

      <div class="kds-items">
        ${itemsHtml}
      </div>

      ${order.notes ? `<div class="kds-order-note">📝 ${escapeHtml(order.notes)}</div>` : ''}

      <div class="kds-foot">
        ${
          st.next
            ? `<button class="btn ${order.status === 'new' ? 'btn-primary' : order.status === 'preparing' ? 'btn-gold' : 'btn-wa'} btn-sm btn-main" data-id="${escapeHtml(order.id)}" data-advance="${st.next}">
                ${st.next === 'preparing' ? '🔥' : st.next === 'ready' ? '✅' : '🏁'} ${escapeHtml(st.nextLabel)}
              </button>`
            : ''
        }
        <button class="btn btn-dark btn-sm" data-print="${escapeHtml(order.id)}" title="Imprimir comanda por Bluetooth o vista previa">
          🖨️ Ticket
        </button>
        <button class="btn btn-dark btn-sm" data-wa="${escapeHtml(order.id)}" title="Avisar al cliente por WhatsApp">
          💬 WA
        </button>
      </div>
    </article>
  `;
}
