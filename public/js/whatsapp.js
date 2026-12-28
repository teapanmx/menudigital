import { ORDER_TYPES, PAYMENT_LABELS, formatMoney, formatDateTime } from './config.js';
import { isBackendAvailable } from './db.js';

export function normalizeWhatsAppPhone(phone, countryCode = '52') {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `${countryCode}${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return digits;
  if (digits.length >= 11 && digits.startsWith(countryCode)) return digits;
  return digits;
}

export function buildCustomerOrderMessage(order, settings) {
  const sym = settings.currencySymbol || '$';
  const typeInfo = ORDER_TYPES[order.order_type] || ORDER_TYPES.pickup;
  const payInfo = PAYMENT_LABELS[order.payment_method] || PAYMENT_LABELS.cash;

  const lines = [
    settings.whatsappTemplateHeader || '🌭🔥 *¡Nuevo pedido en Los Hotchos del Rincón!*',
    `📋 *Folio:* ${order.folio}`,
    `🕒 *Hora:* ${formatDateTime(order.created_at)}`,
    '',
    `👤 *Cliente:* ${order.customer_name}`,
    order.customer_phone ? `📱 *Teléfono:* ${order.customer_phone}` : null,
    `${typeInfo.icon} *Modalidad:* ${typeInfo.label}`,
    order.order_type === 'delivery' && order.address ? `📍 *Dirección:* ${order.address}` : null,
    order.order_type === 'dine_in' && order.table_number ? `🪑 *Mesa:* ${order.table_number}` : null,
    '',
    '🧾 *Detalle del pedido:*'
  ].filter((l) => l !== null);

  for (const item of order.items || []) {
    const varTxt = item.variant_name && item.variant_name !== 'Individual' && item.variant_name !== 'Estándar'
      ? ` (${item.variant_name})`
      : '';
    lines.push(`• *${item.quantity}x ${item.item_name}${varTxt}* — ${formatMoney(item.line_total, sym)}`);
    if (item.modifiers && item.modifiers.length) {
      const modNames = item.modifiers
        .map((m) => (m.price > 0 ? `${m.name} (+${formatMoney(m.price, sym)})` : m.name))
        .join(', ');
      lines.push(`   _${modNames}_`);
    }
    if (item.note) {
      lines.push(`   💬 _${item.note}_`);
    }
  }

  lines.push('');
  lines.push(`Subtotal: ${formatMoney(order.subtotal, sym)}`);
  if (order.delivery_fee > 0) {
    lines.push(`Envío: ${formatMoney(order.delivery_fee, sym)}`);
  }
  lines.push(`*Total a pagar: ${formatMoney(order.total, sym)}*`);
  lines.push(`${payInfo.icon} *Método de pago:* ${payInfo.label}`);
  if (order.notes) {
    lines.push(`📝 *Notas:* ${order.notes}`);
  }
  if (order.loyverse_receipt_number) {
    lines.push(`🔗 *Ticket Loyverse:* ${order.loyverse_receipt_number}`);
  }
  lines.push('');
  lines.push(`⏱️ Tiempo estimado: ~${settings.estimatedPrepMinutes || 15} min`);
  lines.push('¡Confírmanos por aquí por favor! 🙌');

  return lines.join('\n');
}

export function buildKitchenStatusMessage(order, status, settings) {
  const sym = settings.currencySymbol || '$';
  const name = order.customer_name?.split(' ')[0] || 'hola';

  if (status === 'preparing') {
    return [
      `🔥 *${settings.businessName}*`,
      `¡Hola ${name}! Tu pedido *${order.folio}* ya está en la plancha. 🌭🍔`,
      `Tiempo aproximado: *${settings.estimatedPrepMinutes || 15} min*. ¡Te avisamos cuando esté listo!`
    ].join('\n');
  }
  if (status === 'ready') {
    const how =
      order.order_type === 'delivery'
        ? '¡Ya salió a reparto en camino a tu domicilio! 🛵'
        : order.order_type === 'dine_in'
          ? `¡Ya va directo a tu mesa${order.table_number ? ' #' + order.table_number : ''}! 🍽️`
          : `¡Ya puedes pasar a recogerlo en *${settings.address}*! 🛍️`;
    return [
      `✅ *${settings.businessName}*`,
      `¡${name}, tu pedido *${order.folio}* está *LISTO*!`,
      how,
      `Total: *${formatMoney(order.total, sym)}*`
    ].join('\n');
  }
  if (status === 'delivered') {
    return [
      `🙌 *¡Gracias por pedir en ${settings.businessName}!*`,
      `Esperamos que disfrutes tu pedido *${order.folio}*.`,
      '¡Buen provecho y vuelve pronto! 🌭🔥'
    ].join('\n');
  }
  return `Actualización de tu pedido *${order.folio}* en ${settings.businessName}: estado *${status}*.`;
}

export function buildWhatsAppUrl(phone, message, countryCode = '52') {
  const clean = normalizeWhatsAppPhone(phone, countryCode);
  const encoded = encodeURIComponent(message);
  if (!clean) return `https://wa.me/?text=${encoded}`;
  return `https://wa.me/${clean}?text=${encoded}`;
}

export function openWhatsApp(phone, message, countryCode = '52') {
  const url = buildWhatsAppUrl(phone, message, countryCode);
  window.open(url, '_blank', 'noopener,noreferrer');
  return url;
}

export async function sendWhatsAppCloudApi(phone, message, settings) {
  if (!isBackendAvailable() || !settings.whatsappCloudEnabled) {
    return { sent: false, fallbackUrl: buildWhatsAppUrl(phone, message, settings.whatsappCountryCode) };
  }
  const to = normalizeWhatsAppPhone(phone, settings.whatsappCountryCode);
  const res = await fetch('/api/whatsapp/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ to, message })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Error enviando por WhatsApp Cloud API');
  return { sent: true, data };
}
