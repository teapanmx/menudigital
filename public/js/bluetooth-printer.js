import { ORDER_TYPES, PAYMENT_LABELS, formatMoney, formatDateTime, escapeHtml } from './config.js';

/**
 * Known BLE GATT Service UUIDs used by 58mm / 80mm thermal ESC/POS printers
 * (Xprinter, Goojprt PT-210, Munbyn, Rongta, Epson, Star, generic SPP-over-BLE).
 */
const PRINTER_SERVICE_UUIDS = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2'
];

const state = {
  device: null,
  server: null,
  characteristic: null,
  deviceName: null,
  connected: false,
  listeners: new Set()
};

function notify() {
  const snapshot = getPrinterStatus();
  for (const fn of state.listeners) {
    try {
      fn(snapshot);
    } catch {
      // ignore
    }
  }
}

export function isWebBluetoothSupported() {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
}

export function getPrinterStatus() {
  return {
    supported: isWebBluetoothSupported(),
    connected: state.connected,
    deviceName: state.deviceName || null
  };
}

export function subscribePrinterStatus(fn) {
  state.listeners.add(fn);
  fn(getPrinterStatus());
  return () => state.listeners.delete(fn);
}

/** Transliterates Spanish accents for universal ESC/POS thermal printer compatibility */
function toAsciiSafe(str) {
  return String(str ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E\n]/g, ' ');
}

function wrapLine(text, width) {
  const words = toAsciiSafe(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length <= width) {
      current = (current + ' ' + w).trim();
    } else {
      if (current) lines.push(current);
      current = w.length > width ? w.slice(0, width) : w;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [''];
}

function twoCol(left, right, width) {
  const l = toAsciiSafe(left);
  const r = toAsciiSafe(right);
  const space = Math.max(1, width - l.length - r.length);
  if (l.length + r.length + 1 > width) {
    return `${l.slice(0, Math.max(0, width - r.length - 1))} ${r}`;
  }
  return `${l}${' '.repeat(space)}${r}`;
}

/**
 * Generates raw ESC/POS byte array (Uint8Array) for 58mm (32 cols) or 80mm (48 cols).
 */
export function buildEscPosReceipt(order, settings, mode = 'kitchen') {
  const width = Number(settings.printerPaperWidth) === 80 ? 48 : 32;
  const sym = settings.currencySymbol || '$';
  const divider = '-'.repeat(width);
  const doubleDiv = '='.repeat(width);
  const bytes = [];
  const encoder = new TextEncoder();

  const pushRaw = (...arr) => bytes.push(...arr);
  const pushText = (txt) => {
    const encoded = encoder.encode(toAsciiSafe(txt));
    for (const b of encoded) bytes.push(b);
  };
  const pushLine = (txt = '') => pushText(txt + '\n');

  // ESC @ Initialize printer
  pushRaw(0x1b, 0x40);
  // Line spacing default
  pushRaw(0x1b, 0x32);

  // Header centered + bold + double size
  pushRaw(0x1b, 0x61, 0x01); // align center
  pushRaw(0x1b, 0x45, 0x01); // bold on
  pushRaw(0x1d, 0x21, 0x11); // double width+height
  pushLine(mode === 'kitchen' ? 'COCINA' : 'TICKET');
  pushRaw(0x1d, 0x21, 0x00); // normal size
  pushLine(settings.printerHeader || settings.businessName || 'LOS HOTCHOS DEL RINCON');
  pushRaw(0x1b, 0x45, 0x00); // bold off
  if (mode === 'customer' && settings.address) {
    for (const l of wrapLine(settings.address, width)) pushLine(l);
  }
  pushLine(doubleDiv);

  // Folio large
  pushRaw(0x1d, 0x21, 0x01); // double height
  pushRaw(0x1b, 0x45, 0x01);
  pushLine(`PEDIDO ${order.folio}`);
  pushRaw(0x1d, 0x21, 0x00);
  pushRaw(0x1b, 0x45, 0x00);

  // Left align metadata
  pushRaw(0x1b, 0x61, 0x00);
  const typeLabel = ORDER_TYPES[order.order_type]?.label || order.order_type;
  const payLabel = PAYMENT_LABELS[order.payment_method]?.label || order.payment_method;
  pushLine(twoCol('Fecha:', formatDateTime(order.created_at), width));
  pushLine(twoCol('Tipo:', typeLabel.toUpperCase(), width));
  pushLine(twoCol('Cliente:', order.customer_name || 'Mostrador', width));
  if (order.customer_phone) pushLine(twoCol('Tel:', order.customer_phone, width));
  if (order.order_type === 'dine_in' && order.table_number) {
    pushRaw(0x1b, 0x45, 0x01);
    pushLine(`MESA: ${order.table_number}`);
    pushRaw(0x1b, 0x45, 0x00);
  }
  if (order.order_type === 'delivery' && order.address) {
    pushRaw(0x1b, 0x45, 0x01);
    pushLine('DIRECCION:');
    pushRaw(0x1b, 0x45, 0x00);
    for (const l of wrapLine(order.address, width)) pushLine(l);
  }
  pushLine(divider);

  // Line items
  for (const item of order.items || []) {
    pushRaw(0x1b, 0x45, 0x01);
    const label = `${item.quantity}x ${item.item_name}`;
    if (mode === 'customer') {
      pushLine(twoCol(label, formatMoney(item.line_total, sym), width));
    } else {
      for (const l of wrapLine(label, width)) pushLine(l);
    }
    pushRaw(0x1b, 0x45, 0x00);

    if (item.variant_name && item.variant_name !== 'Estándar') {
      pushLine(`  > ${toAsciiSafe(item.variant_name)}`);
    }
    for (const m of item.modifiers || []) {
      const mText = mode === 'customer' && m.price > 0
        ? `  + ${m.name} (${formatMoney(m.price, sym)})`
        : `  + ${m.name}`;
      for (const l of wrapLine(mText, width)) pushLine(l);
    }
    if (item.note) {
      pushRaw(0x1b, 0x45, 0x01);
      for (const l of wrapLine(`  NOTA: ${item.note}`, width)) pushLine(l);
      pushRaw(0x1b, 0x45, 0x00);
    }
  }

  pushLine(divider);

  if (order.notes) {
    pushRaw(0x1b, 0x45, 0x01);
    pushLine('OBSERVACIONES:');
    pushRaw(0x1b, 0x45, 0x00);
    for (const l of wrapLine(order.notes, width)) pushLine(l);
    pushLine(divider);
  }

  // Totals
  pushLine(twoCol('Subtotal:', formatMoney(order.subtotal, sym), width));
  if (order.delivery_fee > 0) {
    pushLine(twoCol('Envio:', formatMoney(order.delivery_fee, sym), width));
  }
  pushRaw(0x1b, 0x45, 0x01);
  pushRaw(0x1d, 0x21, 0x01);
  pushLine(twoCol('TOTAL:', formatMoney(order.total, sym), width));
  pushRaw(0x1d, 0x21, 0x00);
  pushRaw(0x1b, 0x45, 0x00);
  pushLine(twoCol('Pago:', payLabel, width));

  if (order.loyverse_receipt_number) {
    pushLine(twoCol('Loyverse:', order.loyverse_receipt_number, width));
  }

  // Footer
  pushLine(doubleDiv);
  pushRaw(0x1b, 0x61, 0x01);
  const footerLines = (settings.printerFooter || 'Gracias por tu preferencia!').split('\n');
  for (const fl of footerLines) pushLine(fl);

  // Feed 4 lines
  pushRaw(0x1b, 0x64, 0x04);

  // Optional cash drawer kick (pin 2)
  if (settings.printerOpenDrawer && mode === 'customer') {
    pushRaw(0x1b, 0x70, 0x00, 0x19, 0xfa);
  }
  // Optional partial cut
  if (settings.printerCutPaper) {
    pushRaw(0x1d, 0x56, 0x41, 0x10);
  }

  return new Uint8Array(bytes);
}

export async function connectBluetoothPrinter() {
  if (!isWebBluetoothSupported()) {
    throw new Error(
      'Web Bluetooth no está soportado en este navegador. Usa Google Chrome o Microsoft Edge en Android/PC/Mac (en iOS puedes usar impresión del sistema).'
    );
  }

  const device = await navigator.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: PRINTER_SERVICE_UUIDS
  });

  device.addEventListener('gattserverdisconnected', () => {
    state.connected = false;
    state.characteristic = null;
    notify();
  });

  const server = await device.gatt.connect();
  const services = await server.getPrimaryServices();

  let writableChar = null;
  for (const service of services) {
    const chars = await service.getCharacteristics().catch(() => []);
    for (const c of chars) {
      if (c.properties.writeWithoutResponse || c.properties.write) {
        writableChar = c;
        break;
      }
    }
    if (writableChar) break;
  }

  if (!writableChar) {
    device.gatt.disconnect();
    throw new Error(
      'Se emparejó el dispositivo, pero no se encontró un canal de escritura BLE ESC/POS compatible.'
    );
  }

  state.device = device;
  state.server = server;
  state.characteristic = writableChar;
  state.deviceName = device.name || 'Impresora térmica BLE';
  state.connected = true;
  notify();

  return getPrinterStatus();
}

export async function disconnectBluetoothPrinter() {
  if (state.device && state.device.gatt && state.device.gatt.connected) {
    state.device.gatt.disconnect();
  }
  state.connected = false;
  state.characteristic = null;
  notify();
}

async function writeChunks(characteristic, data, chunkSize = 100) {
  for (let i = 0; i < data.length; i += chunkSize) {
    const chunk = data.slice(i, i + chunkSize);
    if (characteristic.properties.writeWithoutResponse && characteristic.writeValueWithoutResponse) {
      await characteristic.writeValueWithoutResponse(chunk);
    } else {
      await characteristic.writeValue(chunk);
    }
    // Small pacing delay so printer SRAM buffer never drops bytes
    await new Promise((r) => setTimeout(r, 25));
  }
}

export async function printOrderBluetooth(order, settings, mode = 'kitchen') {
  if (!state.connected || !state.characteristic) {
    throw new Error('No hay ninguna impresora Bluetooth conectada.');
  }
  const copies = Math.max(1, Math.min(3, Number(settings.printerCopies || 1)));
  const bytes = buildEscPosReceipt(order, settings, mode);
  for (let c = 0; c < copies; c++) {
    await writeChunks(state.characteristic, bytes);
    if (c < copies - 1) await new Promise((r) => setTimeout(r, 350));
  }
  return { ok: true, copies, bytesLength: bytes.length };
}

export async function printTestTicket(settings) {
  const sample = {
    folio: 'TEST-01',
    order_type: 'pickup',
    customer_name: 'Prueba Bluetooth',
    customer_phone: '',
    payment_method: 'cash',
    notes: 'Si ves esto, tu impresora esta lista para cocina!',
    items: [
      {
        quantity: 1,
        item_name: 'Hotcho Clasico',
        variant_name: 'Individual',
        modifiers: [{ name: 'Tocino extra', price: 18 }],
        line_total: 83,
        note: ''
      }
    ],
    subtotal: 83,
    delivery_fee: 0,
    total: 83,
    created_at: new Date().toISOString()
  };
  return printOrderBluetooth(sample, settings, 'kitchen');
}

/** Generates visual HTML thermal receipt for preview modal or window.print() fallback */
export function renderThermalTicketHtml(order, settings, mode = 'kitchen') {
  const sym = settings.currencySymbol || '$';
  const typeLabel = ORDER_TYPES[order.order_type]?.label || order.order_type;
  const payLabel = PAYMENT_LABELS[order.payment_method]?.label || order.payment_method;
  const widthClass = Number(settings.printerPaperWidth) === 80 ? 'ticket-80' : 'ticket-58';

  const itemsHtml = (order.items || [])
    .map((it) => {
      const mods = (it.modifiers || [])
        .map(
          (m) =>
            `<div class="tk-mod">+ ${escapeHtml(m.name)}${mode === 'customer' && m.price > 0 ? ` (${formatMoney(m.price, sym)})` : ''}</div>`
        )
        .join('');
      const note = it.note ? `<div class="tk-note">★ ${escapeHtml(it.note)}</div>` : '';
      return `
        <div class="tk-item">
          <div class="tk-item-row">
            <strong>${it.quantity}× ${escapeHtml(it.item_name)}</strong>
            ${mode === 'customer' ? `<span>${formatMoney(it.line_total, sym)}</span>` : ''}
          </div>
          ${it.variant_name && it.variant_name !== 'Estándar' ? `<div class="tk-var">${escapeHtml(it.variant_name)}</div>` : ''}
          ${mods}
          ${note}
        </div>
      `;
    })
    .join('');

  return `
    <div class="thermal-ticket ${widthClass}">
      <div class="tk-center">
        <div class="tk-badge">${mode === 'kitchen' ? 'COMANDA DE COCINA' : 'TICKET DE VENTA'}</div>
        <div class="tk-brand">${escapeHtml(settings.printerHeader || settings.businessName)}</div>
        ${mode === 'customer' && settings.address ? `<div class="tk-sub">${escapeHtml(settings.address)}</div>` : ''}
      </div>
      <div class="tk-rule-double"></div>
      <div class="tk-folio">PEDIDO ${escapeHtml(order.folio)}</div>
      <div class="tk-meta">
        <div><span>Fecha:</span><span>${escapeHtml(formatDateTime(order.created_at))}</span></div>
        <div><span>Tipo:</span><strong>${escapeHtml(typeLabel.toUpperCase())}</strong></div>
        <div><span>Cliente:</span><span>${escapeHtml(order.customer_name || 'Mostrador')}</span></div>
        ${order.customer_phone ? `<div><span>Tel:</span><span>${escapeHtml(order.customer_phone)}</span></div>` : ''}
        ${order.order_type === 'dine_in' && order.table_number ? `<div><span>Mesa:</span><strong>#${escapeHtml(order.table_number)}</strong></div>` : ''}
      </div>
      ${order.order_type === 'delivery' && order.address ? `<div class="tk-address"><strong>DIR:</strong> ${escapeHtml(order.address)}</div>` : ''}
      <div class="tk-rule"></div>
      ${itemsHtml}
      <div class="tk-rule"></div>
      ${order.notes ? `<div class="tk-obs"><strong>OBS:</strong> ${escapeHtml(order.notes)}</div><div class="tk-rule"></div>` : ''}
      <div class="tk-totals">
        <div><span>Subtotal</span><span>${formatMoney(order.subtotal, sym)}</span></div>
        ${order.delivery_fee > 0 ? `<div><span>Envío</span><span>${formatMoney(order.delivery_fee, sym)}</span></div>` : ''}
        <div class="tk-grand"><span>TOTAL</span><span>${formatMoney(order.total, sym)}</span></div>
        <div><span>Pago</span><span>${escapeHtml(payLabel)}</span></div>
        ${order.loyverse_receipt_number ? `<div><span>Loyverse</span><span>${escapeHtml(order.loyverse_receipt_number)}</span></div>` : ''}
      </div>
      <div class="tk-rule-double"></div>
      <div class="tk-center tk-footer">${escapeHtml(settings.printerFooter || '¡Gracias por tu preferencia!').replace(/\n/g, '<br>')}</div>
    </div>
  `;
}
