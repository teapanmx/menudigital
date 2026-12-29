export const APP_VERSION = '1.0.0';

export const DEFAULT_SETTINGS = {
  businessName: 'Los Jochos del Rincón',
  tagline: 'El sabor que alegra tus noches',
  currency: 'MXN',
  currencySymbol: '$',
  address: 'Av. Palma de Senegal, Rincón de Palma Real, Veracruz, frente a Farmacia Guadalajara',
  schedule: 'Todos los días · 19:00 a 23:00',
  whatsappPhone: '5212298886839',
  whatsappCountryCode: '52',
  deliveryFee: 25,
  freeDeliveryMin: 250,
  estimatedPrepMinutes: 15,
  isOpen: 'auto', // 'auto' = por horario 19:00-23:00; true/false = manual (norte, lluvia, polvo)
  acceptDelivery: true,
  acceptPickup: true,
  acceptDineIn: true,

  // Loyverse API v1.0
  loyverseEnabled: true,
  loyverseMode: 'proxy', // 'proxy' (recomendado via backend) | 'direct' (solo pruebas con CORS)
  loyverseAccessToken: '',
  loyverseStoreId: '',
  loyverseStoreName: 'Sucursal Principal (Demo)',
  loyversePosDeviceId: '',
  loyverseAutoRegister: false, // el servidor registra el pedido en Loyverse solo
  loyversePaymentTypes: [
    { id: 'pay-cash-demo', name: 'Efectivo', type: 'CASH' },
    { id: 'pay-card-demo', name: 'Tarjeta', type: 'CARD' },
    { id: 'pay-transfer-demo', name: 'Transferencia', type: 'OTHER' }
  ],
  loyverseLastSync: null,

  // Cocina & Impresora Bluetooth ESC/POS
  kitchenAutoPrint: true,
  kitchenSoundEnabled: true,
  printerPaperWidth: 58, // 58 | 80 mm
  printerCopies: 1,
  printerHeader: 'LOS JOCHOS DEL RINCÓN',
  printerFooter: '¡Gracias por tu preferencia!\nSíguenos @losjochosdelrincon',
  printerCutPaper: true,
  printerOpenDrawer: false,

  // WhatsApp Business
  whatsappTemplateHeader: '🌭🔥 *¡Nuevo pedido en Los Jochos del Rincón!*',
  whatsappAutoPrompt: true,
  whatsappCloudEnabled: false
};

export const ORDER_STATUS = {
  new: {
    key: 'new',
    label: 'Nuevo',
    shortLabel: 'Nuevo',
    color: '#E5392B',
    bg: 'rgba(229, 57, 43, 0.16)',
    next: 'preparing',
    nextLabel: 'A la plancha'
  },
  preparing: {
    key: 'preparing',
    label: 'En preparación',
    shortLabel: 'Preparando',
    color: '#F59E0B',
    bg: 'rgba(245, 158, 11, 0.16)',
    next: 'ready',
    nextLabel: 'Marcar listo'
  },
  ready: {
    key: 'ready',
    label: 'Listo',
    shortLabel: 'Listo',
    color: '#22C55E',
    bg: 'rgba(34, 197, 94, 0.16)',
    next: 'delivered',
    nextLabel: 'Entregado'
  },
  delivered: {
    key: 'delivered',
    label: 'Entregado',
    shortLabel: 'Entregado',
    color: '#94A3B8',
    bg: 'rgba(148, 163, 184, 0.14)',
    next: null,
    nextLabel: null
  },
  cancelled: {
    key: 'cancelled',
    label: 'Cancelado',
    shortLabel: 'Cancelado',
    color: '#EF4444',
    bg: 'rgba(239, 68, 68, 0.12)',
    next: null,
    nextLabel: null
  }
};

export const ORDER_TYPES = {
  pickup: { key: 'pickup', label: 'Para llevar', icon: '🛍️' },
  delivery: { key: 'delivery', label: 'A domicilio', icon: '🛵' },
  dine_in: { key: 'dine_in', label: 'En mesa', icon: '🍽️' }
};

export const PAYMENT_LABELS = {
  cash: { key: 'cash', label: 'Efectivo', icon: '💵', loyverseType: 'CASH' },
  card: { key: 'card', label: 'Tarjeta', icon: '💳', loyverseType: 'CARD' },
  transfer: { key: 'transfer', label: 'Transferencia', icon: '📲', loyverseType: 'OTHER' }
};

export function formatMoney(amount, symbol = '$') {
  const num = Number(amount || 0);
  return `${symbol}${num.toLocaleString('es-MX', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2
  })}`;
}

export function formatTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  return d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
}

export function formatDateTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  return d.toLocaleString('es-MX', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function elapsedMinutes(isoString) {
  if (!isoString) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(isoString).getTime()) / 60000));
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function makeSvgDish(title, emoji, c1, c2) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </linearGradient>
    </defs>
    <rect width="600" height="600" fill="url(#g)"/>
    <circle cx="300" cy="270" r="165" fill="rgba(0,0,0,0.22)"/>
    <circle cx="300" cy="270" r="138" fill="none" stroke="rgba(255,232,168,0.28)" stroke-width="4" stroke-dasharray="10 10"/>
    <text x="300" y="308" text-anchor="middle" font-size="148">${emoji}</text>
    <text x="300" y="505" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="30" fill="#FFF3DF" opacity="0.92">${title}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}


// ¿Está abierta la plancha? Manual manda; en automático, 19:00 a 23:00 hora de Veracruz.
export function isOpenNow(settings = {}) {
  if (settings.isOpen === true) return true;
  if (settings.isOpen === false) return false;
  const hour = Number(new Intl.DateTimeFormat('es-MX', { hour: 'numeric', hour12: false, timeZone: 'America/Mexico_City' }).format(new Date()));
  return hour >= 19 && hour < 23;
}
