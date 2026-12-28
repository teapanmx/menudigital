import {
  ORDER_STATUS,
  ORDER_TYPES,
  PAYMENT_LABELS,
  formatMoney,
  formatDateTime,
  escapeHtml
} from '../config.js';
import { buildLoyverseReceiptPayload } from '../loyverse.js';
import { buildCustomerOrderMessage, buildKitchenStatusMessage, openWhatsApp } from '../whatsapp.js';

let orderSearch = '';
let statusFilter = 'all';

export function renderOrdersView(container, ctx) {
  const { state, actions } = ctx;
  const { orders, settings } = state;
  const sym = settings.currencySymbol || '$';

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayOrders = orders.filter((o) => (o.created_at || '').slice(0, 10) === todayStr && o.status !== 'cancelled');
  const todaySales = todayOrders.reduce((acc, o) => acc + Number(o.total || 0), 0);
  const syncedCount = orders.filter((o) => o.loyverse_status === 'synced').length;

  const q = orderSearch.trim().toLowerCase();
  const filtered = orders.filter((o) => {
    const matchSt = statusFilter === 'all' || o.status === statusFilter;
    const matchQ =
      !q ||
      (o.folio || '').toLowerCase().includes(q) ||
      (o.customer_name || '').toLowerCase().includes(q) ||
      (o.customer_phone || '').toLowerCase().includes(q);
    return matchSt && matchQ;
  });

  container.innerHTML = `
    <div class="section-heading" style="margin-top:2px">
      <h2>🧾 Gestión de Pedidos</h2>
      <small>${orders.length} registros en BD</small>
    </div>

    <div class="stats-row">
      <div class="stat-box">
        <strong>${todayOrders.length}</strong>
        <span>Pedidos hoy</span>
      </div>
      <div class="stat-box">
        <strong>${formatMoney(todaySales, sym)}</strong>
        <span>Ventas hoy</span>
      </div>
      <div class="stat-box">
        <strong>${syncedCount}</strong>
        <span>En Loyverse</span>
      </div>
    </div>

    <div class="menu-controls">
      <div class="search-wrap">
        <span class="search-ico">🔎</span>
        <input id="ordSearch" class="search-input" type="search" placeholder="Folio, cliente o teléfono..." value="${escapeHtml(orderSearch)}" />
      </div>
      <button class="btn btn-dark btn-sm" id="btnRefreshOrders" title="Recargar pedidos">🔄</button>
    </div>

    <div class="kds-filters">
      ${[
        ['all', 'Todos'],
        ['new', 'Nuevos'],
        ['preparing', 'Preparando'],
        ['ready', 'Listos'],
        ['delivered', 'Entregados'],
        ['cancelled', 'Cancelados']
      ]
        .map(([k, l]) => `<button class="kds-pill ${statusFilter === k ? 'active' : ''}" data-osf="${k}">${l}</button>`)
        .join('')}
    </div>

    ${
      filtered.length
        ? filtered.map((o) => renderOrderCard(o, sym)).join('')
        : `<div class="empty-state">
            <div class="empty-ico">📭</div>
            <h3>No hay pedidos con este filtro</h3>
            <p>Los pedidos del menú digital se almacenan automáticamente aquí.</p>
          </div>`
    }
  `;

  container.querySelector('#ordSearch')?.addEventListener('input', (e) => {
    orderSearch = e.target.value;
    renderOrdersView(container, ctx);
    const ni = container.querySelector('#ordSearch');
    if (ni) {
      ni.focus();
      ni.setSelectionRange(orderSearch.length, orderSearch.length);
    }
  });

  container.querySelector('#btnRefreshOrders')?.addEventListener('click', () => actions.reloadOrders());

  container.querySelectorAll('[data-osf]').forEach((btn) => {
    btn.addEventListener('click', () => {
      statusFilter = btn.dataset.osf;
      renderOrdersView(container, ctx);
    });
  });

  container.querySelectorAll('[data-loyverse]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const order = orders.find((o) => o.id === btn.dataset.loyverse);
      if (order) actions.syncOrderToLoyverse(order);
    });
  });

  container.querySelectorAll('[data-payload]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const order = orders.find((o) => o.id === btn.dataset.payload);
      if (!order) return;
      const payload = buildLoyverseReceiptPayload(order, settings);
      const sheet = actions.openModal(`
        <div class="modal-grabber"></div>
        <div class="modal-body">
          <h3 class="card-title">🔗 Payload Loyverse POST /v1.0/receipts</h3>
          <p style="font-size:0.8rem;color:var(--text-dim);margin:0 0 10px">
            Folio <strong>${escapeHtml(order.folio)}</strong> · Estado: <strong>${escapeHtml(order.loyverse_status)}</strong>
            ${order.loyverse_error ? `<br><span style="color:#ff8e86">Error: ${escapeHtml(order.loyverse_error)}</span>` : ''}
          </p>
          <div class="code-preview" style="max-height:360px">${escapeHtml(JSON.stringify(payload, null, 2))}</div>
          <button class="btn btn-primary btn-block" id="mRetryLv" style="margin-top:12px">
            🚀 Enviar / Registrar venta en Loyverse
          </button>
          <button class="btn btn-ghost btn-block btn-sm" id="mCloseLv" style="margin-top:6px">Cerrar</button>
        </div>
      `);
      sheet.querySelector('#mRetryLv')?.addEventListener('click', async () => {
        actions.closeModal();
        await actions.syncOrderToLoyverse(order);
      });
      sheet.querySelector('#mCloseLv')?.addEventListener('click', actions.closeModal);
    });
  });

  container.querySelectorAll('[data-ticket]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const order = orders.find((o) => o.id === btn.dataset.ticket);
      if (order) actions.openTicketModal(order, 'customer');
    });
  });

  container.querySelectorAll('[data-ord-wa]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const order = orders.find((o) => o.id === btn.dataset.ordWa);
      if (!order) return;
      const msg =
        order.status === 'new'
          ? buildCustomerOrderMessage(order, settings)
          : buildKitchenStatusMessage(order, order.status, settings);
      openWhatsApp(order.customer_phone || settings.whatsappPhone, msg, settings.whatsappCountryCode);
    });
  });

  container.querySelectorAll('[data-cancel]').forEach((btn) => {
    btn.addEventListener('click', () => {
      actions.setOrderStatus(btn.dataset.cancel, 'cancelled');
    });
  });
}

function renderOrderCard(order, sym) {
  const st = ORDER_STATUS[order.status] || ORDER_STATUS.new;
  const tp = ORDER_TYPES[order.order_type] || ORDER_TYPES.pickup;
  const pay = PAYMENT_LABELS[order.payment_method] || PAYMENT_LABELS.cash;

  const lvBadge =
    order.loyverse_status === 'synced'
      ? `<span class="tag tag-ok">✓ LV ${escapeHtml(order.loyverse_receipt_number || '')}</span>`
      : order.loyverse_status === 'simulated'
        ? `<span class="tag tag-warn">⚡ Demo LV ${escapeHtml(order.loyverse_receipt_number || '')}</span>`
        : order.loyverse_status === 'failed'
          ? `<span class="tag tag-err">⚠ Error LV</span>`
          : `<span class="tag tag-blue">⏳ LV pend.</span>`;

  const itemsSummary = (order.items || [])
    .map((it) => `${it.quantity}× ${it.item_name}`)
    .join(', ');

  return `
    <article class="card">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:6px">
        <div>
          <strong style="font-family:var(--font-display);font-size:1.08rem">${escapeHtml(order.folio)}</strong>
          <span style="font-size:0.74rem;color:var(--text-muted);margin-left:6px">${formatDateTime(order.created_at)}</span>
          <div style="font-weight:700;font-size:0.88rem;margin-top:2px">
            ${escapeHtml(order.customer_name)} · <span style="color:var(--text-dim)">${escapeHtml(order.customer_phone || '')}</span>
          </div>
        </div>
        <strong style="font-family:var(--font-display);font-size:1.12rem;color:var(--gold)">
          ${formatMoney(order.total, sym)}
        </strong>
      </div>

      <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px">
        <span class="tag" style="background:${st.bg};color:${st.color}">${escapeHtml(st.label)}</span>
        <span class="tag">${tp.icon} ${escapeHtml(tp.label)}</span>
        <span class="tag">${pay.icon} ${escapeHtml(pay.label)}</span>
        ${lvBadge}
      </div>

      <p style="margin:0 0 10px;font-size:0.8rem;color:var(--text-dim)">
        ${escapeHtml(itemsSummary)}
      </p>

      <div style="display:flex;flex-wrap:wrap;gap:6px">
        <button class="btn btn-dark btn-sm" data-ticket="${escapeHtml(order.id)}">🖨️ Ticket</button>
        <button class="btn btn-wa btn-sm" data-ord-wa="${escapeHtml(order.id)}">💬 WA</button>
        ${
          order.loyverse_status !== 'synced'
            ? `<button class="btn btn-gold btn-sm" data-loyverse="${escapeHtml(order.id)}">🔗 Registrar LV</button>`
            : ''
        }
        <button class="btn btn-dark btn-sm" data-payload="${escapeHtml(order.id)}">{ } JSON</button>
        ${
          order.status !== 'cancelled' && order.status !== 'delivered'
            ? `<button class="btn btn-danger-outline btn-sm" data-cancel="${escapeHtml(order.id)}">Cancelar</button>`
            : ''
        }
      </div>
    </article>
  `;
}
