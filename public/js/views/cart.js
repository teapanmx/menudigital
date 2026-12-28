import { ORDER_TYPES, PAYMENT_LABELS, formatMoney, escapeHtml } from '../config.js';
import { buildCustomerOrderMessage, openWhatsApp } from '../whatsapp.js';

const draft = {
  order_type: 'pickup',
  payment_method: 'cash',
  customer_name: '',
  customer_phone: '',
  address: '',
  table_number: '',
  notes: ''
};

export function renderCartView(container, ctx) {
  const { state, actions } = ctx;
  const { cart, settings } = state;
  const sym = settings.currencySymbol || '$';

  if (!cart.length) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-ico">🛒</div>
        <h3>Tu carrito está vacío</h3>
        <p>Agrega unos hotchos o hamburguesas al carbón para armar tu pedido.</p>
        <button class="btn btn-primary" id="btnGoMenu" style="margin-top:14px">
          🌭 Explorar el menú
        </button>
      </div>
    `;
    container.querySelector('#btnGoMenu')?.addEventListener('click', () => actions.navigate('menu'));
    return;
  }

  const subtotal = cart.reduce((acc, l) => acc + Number(l.line_total || 0), 0);
  const qualifiesFreeDelivery =
    settings.freeDeliveryMin > 0 && subtotal >= Number(settings.freeDeliveryMin);
  const deliveryFee =
    draft.order_type === 'delivery'
      ? qualifiesFreeDelivery
        ? 0
        : Number(settings.deliveryFee || 0)
      : 0;
  const total = subtotal + deliveryFee;

  const itemsHtml = cart
    .map((line, idx) => {
      const modsTxt = (line.modifiers || [])
        .map((m) => (m.price > 0 ? `${m.name} (+${formatMoney(m.price, sym)})` : m.name))
        .join(', ');
      return `
        <div class="cart-item">
          <div>
            <div class="cart-item-title">${escapeHtml(line.item_name)}</div>
            <div class="cart-item-meta">
              ${escapeHtml(line.variant_name || '')}${modsTxt ? ` · ${escapeHtml(modsTxt)}` : ''}
            </div>
            ${line.note ? `<div class="cart-item-note">“${escapeHtml(line.note)}”</div>` : ''}
          </div>
          <div class="cart-item-right">
            <strong style="color:var(--gold)">${formatMoney(line.line_total, sym)}</strong>
            <div class="qty-control">
              <button data-idx="${idx}" data-delta="-1" aria-label="Quitar uno">−</button>
              <span>${line.quantity}</span>
              <button data-idx="${idx}" data-delta="1" aria-label="Agregar uno">+</button>
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  const typeButtons = Object.values(ORDER_TYPES)
    .map(
      (t) => `
      <button type="button" class="seg-btn ${draft.order_type === t.key ? 'active' : ''}" data-type="${t.key}">
        <span class="seg-ico">${t.icon}</span>
        <span>${t.label}</span>
      </button>`
    )
    .join('');

  const payButtons = Object.values(PAYMENT_LABELS)
    .map(
      (p) => `
      <button type="button" class="seg-btn ${draft.payment_method === p.key ? 'active' : ''}" data-pay="${p.key}">
        <span class="seg-ico">${p.icon}</span>
        <span>${p.label}</span>
      </button>`
    )
    .join('');

  container.innerHTML = `
    <div class="section-heading" style="margin-top:2px">
      <h2>🛒 Tu Pedido</h2>
      <button class="btn btn-ghost btn-sm" id="btnClearCart">Vaciar</button>
    </div>

    <div class="card">
      ${itemsHtml}
    </div>

    <div class="card">
      <h3 class="card-title">🚚 ¿Cómo lo recibes?</h3>
      <div class="seg-group">${typeButtons}</div>

      <div class="grid-2">
        <div class="field">
          <label for="custName">Tu nombre *</label>
          <input id="custName" type="text" placeholder="Ej. Sofía Hernández" value="${escapeHtml(draft.customer_name)}" />
        </div>
        <div class="field">
          <label for="custPhone">WhatsApp / Teléfono *</label>
          <input id="custPhone" type="tel" placeholder="10 dígitos" value="${escapeHtml(draft.customer_phone)}" />
        </div>
      </div>

      ${
        draft.order_type === 'delivery'
          ? `
        <div class="field">
          <label for="custAddr">Dirección de entrega *</label>
          <input id="custAddr" type="text" placeholder="Calle, número, colonia y referencia" value="${escapeHtml(draft.address)}" />
          ${
            settings.freeDeliveryMin > 0
              ? `<span class="field-hint">${qualifiesFreeDelivery ? '🎉 ¡Tu pedido tiene envío gratis!' : `Envío gratis desde ${formatMoney(settings.freeDeliveryMin, sym)}`}</span>`
              : ''
          }
        </div>`
          : ''
      }

      ${
        draft.order_type === 'dine_in'
          ? `
        <div class="field">
          <label for="custTable">Número de mesa *</label>
          <input id="custTable" type="text" placeholder="Ej. 4" value="${escapeHtml(draft.table_number)}" />
        </div>`
          : ''
      }

      <div class="field" style="margin-bottom:0">
        <label for="orderNotes">Notas generales</label>
        <textarea id="orderNotes" placeholder="Cambio de $500, timbre no sirve, servilletas extra...">${escapeHtml(draft.notes)}</textarea>
      </div>
    </div>

    <div class="card">
      <h3 class="card-title">💳 Método de pago</h3>
      <div class="seg-group" style="margin-bottom:4px">${payButtons}</div>
      <span class="field-hint">
        Se registrará en Loyverse POS como un recibo único${settings.loyverseEnabled ? ' (automático).' : ' (modo demo hasta conectar tu token).'}
      </span>
    </div>

    <div class="card">
      <div class="summary-row"><span>Subtotal</span><span>${formatMoney(subtotal, sym)}</span></div>
      ${
        draft.order_type === 'delivery'
          ? `<div class="summary-row"><span>Envío</span><span>${deliveryFee === 0 ? '¡Gratis!' : formatMoney(deliveryFee, sym)}</span></div>`
          : ''
      }
      <div class="summary-row total"><span>Total</span><strong>${formatMoney(total, sym)}</strong></div>

      <button class="btn btn-primary btn-block" id="btnPlaceOrder" style="margin-top:12px">
        🔥 Enviar pedido a cocina · ${formatMoney(total, sym)}
      </button>
      <p style="text-align:center;font-size:0.74rem;color:var(--text-muted);margin:9px 0 0">
        Al confirmar podrás enviarlo directo por WhatsApp Business y llegará en tiempo real a cocina.
      </p>
    </div>
  `;

  // Bind quantity controls
  container.querySelectorAll('[data-delta]').forEach((btn) => {
    btn.addEventListener('click', () => {
      actions.updateCartQty(Number(btn.dataset.idx), Number(btn.dataset.delta));
    });
  });

  container.querySelector('#btnClearCart')?.addEventListener('click', () => actions.clearCart());

  // Bind segmented selectors
  container.querySelectorAll('[data-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      draft.order_type = btn.dataset.type;
      renderCartView(container, ctx);
    });
  });
  container.querySelectorAll('[data-pay]').forEach((btn) => {
    btn.addEventListener('click', () => {
      draft.payment_method = btn.dataset.pay;
      renderCartView(container, ctx);
    });
  });

  // Bind inputs to draft
  container.querySelector('#custName')?.addEventListener('input', (e) => (draft.customer_name = e.target.value));
  container.querySelector('#custPhone')?.addEventListener('input', (e) => (draft.customer_phone = e.target.value));
  container.querySelector('#custAddr')?.addEventListener('input', (e) => (draft.address = e.target.value));
  container.querySelector('#custTable')?.addEventListener('input', (e) => (draft.table_number = e.target.value));
  container.querySelector('#orderNotes')?.addEventListener('input', (e) => (draft.notes = e.target.value));

  // Place order
  container.querySelector('#btnPlaceOrder')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (!draft.customer_name.trim()) {
      actions.toast('Escribe tu nombre para identificar el pedido', 'warn');
      container.querySelector('#custName')?.focus();
      return;
    }
    if (!draft.customer_phone.trim() || draft.customer_phone.replace(/\D/g, '').length < 8) {
      actions.toast('Ingresa un número de WhatsApp / teléfono válido', 'warn');
      container.querySelector('#custPhone')?.focus();
      return;
    }
    if (draft.order_type === 'delivery' && !draft.address.trim()) {
      actions.toast('Agrega tu dirección para el envío a domicilio', 'warn');
      container.querySelector('#custAddr')?.focus();
      return;
    }
    if (draft.order_type === 'dine_in' && !draft.table_number.trim()) {
      actions.toast('Indica tu número de mesa', 'warn');
      container.querySelector('#custTable')?.focus();
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Enviando a cocina…';

    try {
      const order = await actions.submitOrder({
        order_type: draft.order_type,
        payment_method: draft.payment_method,
        customer_name: draft.customer_name.trim(),
        customer_phone: draft.customer_phone.trim(),
        address: draft.order_type === 'delivery' ? draft.address.trim() : '',
        table_number: draft.order_type === 'dine_in' ? draft.table_number.trim() : '',
        notes: draft.notes.trim(),
        items: cart,
        subtotal,
        delivery_fee: deliveryFee,
        total
      });

      draft.notes = '';
      openOrderConfirmationModal(order, settings, actions);
    } catch (err) {
      actions.toast(`Error al crear pedido: ${err.message}`, 'err');
      btn.disabled = false;
      btn.textContent = `🔥 Enviar pedido a cocina · ${formatMoney(total, sym)}`;
    }
  });
}

function openOrderConfirmationModal(order, settings, actions) {
  const waMsg = buildCustomerOrderMessage(order, settings);
  const sym = settings.currencySymbol || '$';
  const loyverseBadge =
    order.loyverse_status === 'synced'
      ? `<span class="tag tag-ok">✓ Loyverse ${escapeHtml(order.loyverse_receipt_number || '')}</span>`
      : order.loyverse_status === 'simulated'
        ? `<span class="tag tag-warn">⚡ Demo Loyverse ${escapeHtml(order.loyverse_receipt_number || '')}</span>`
        : `<span class="tag tag-blue">⏳ Pendiente Loyverse</span>`;

  const html = `
    <div class="modal-grabber"></div>
    <div class="modal-body" style="padding-bottom:10px">
      <div class="confirm-hero">
        <div class="big-ico">🎉</div>
        <h2>¡Pedido recibido en cocina!</h2>
        <div class="confirm-folio">${escapeHtml(order.folio)}</div>
        <div style="display:flex;justify-content:center;gap:6px;flex-wrap:wrap;margin-bottom:10px">
          <span class="tag tag-ok">✓ Guardado en BD</span>
          ${loyverseBadge}
        </div>
        <p style="color:var(--text-dim);font-size:0.86rem;margin:0 0 12px">
          Total: <strong style="color:var(--gold)">${formatMoney(order.total, sym)}</strong> · Tiempo estimado ~${settings.estimatedPrepMinutes || 15} min.
          Envía tu confirmación por WhatsApp Business para seguimiento inmediato.
        </p>
      </div>

      <div class="code-preview" style="margin-bottom:12px;max-height:150px">${escapeHtml(waMsg)}</div>

      <button class="btn btn-wa btn-block" id="btnSendWaConfirm" style="margin-bottom:8px">
        💬 Confirmar por WhatsApp Business
      </button>
      <div class="grid-2">
        <button class="btn btn-dark btn-sm" id="btnViewKitchen">🔥 Ver en Cocina</button>
        <button class="btn btn-dark btn-sm" id="btnPrintPreview">🖨️ Ver Ticket</button>
      </div>
      <button class="btn btn-ghost btn-block btn-sm" id="btnBackMenu" style="margin-top:8px">
        Seguir viendo el menú
      </button>
    </div>
  `;

  const sheet = actions.openModal(html);

  sheet.querySelector('#btnSendWaConfirm')?.addEventListener('click', async () => {
    openWhatsApp(settings.whatsappPhone || order.customer_phone, waMsg, settings.whatsappCountryCode);
    await actions.markOrderWhatsAppSent(order.id);
    actions.toast('WhatsApp Business abierto con tu resumen', 'ok');
  });

  sheet.querySelector('#btnViewKitchen')?.addEventListener('click', () => {
    actions.closeModal();
    actions.navigate('cocina');
  });

  sheet.querySelector('#btnPrintPreview')?.addEventListener('click', () => {
    actions.closeModal();
    actions.openTicketModal(order, 'customer');
  });

  sheet.querySelector('#btnBackMenu')?.addEventListener('click', () => {
    actions.closeModal();
    actions.navigate('menu');
  });
}
