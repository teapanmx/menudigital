import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  initStore,
  getDriverInfo,
  getCatalog,
  saveCatalog,
  getSettings,
  saveSettings,
  getOrders,
  createOrder,
  updateOrder,
  addSyncLog
} from './db-store.js';
import {
  syncCatalogFromLoyverse,
  createLoyverseReceipt,
  verifyLoyverseWebhookSignature
} from './loyverse-client.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

// Tiny zero-dependency .env loader
function loadEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx < 1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    if (!(key in process.env)) process.env[key] = val;
  }
}

loadEnv();

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const ENABLE_HTTPS = String(process.env.ENABLE_HTTPS || '').toLowerCase() === 'true';
const TLS_CERT_PATH = process.env.TLS_CERT_PATH || path.join(ROOT_DIR, 'certs', 'server.crt');
const TLS_KEY_PATH = process.env.TLS_KEY_PATH || path.join(ROOT_DIR, 'certs', 'server.key');
const TLS_CA_PATH = process.env.TLS_CA_PATH || '';
const HTTP_REDIRECT_PORT = Number(process.env.HTTP_REDIRECT_PORT || 0);
const TRUST_PROXY = String(process.env.TRUST_PROXY || 'true').toLowerCase() === 'true';
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');
const ADMIN_PIN = process.env.ADMIN_PIN || '';
function isAdmin(req) {
  return Boolean(ADMIN_PIN) && req.headers['x-admin-pin'] === ADMIN_PIN;
}
function requireAdmin(req, res) {
  if (isAdmin(req)) return true;
  sendJson(res, 401, { error: 'PIN de administrador requerido' });
  return false;
}

// Registra el pedido en Loyverse desde el servidor (el cliente no necesita permisos)
async function registerOrderInLoyverse(order) {
  const token = process.env.LOYVERSE_ACCESS_TOKEN;
  if (!token) return;
  try {
    let settings = getSettings();
    if (!settings.loyverseStoreId || !(settings.loyversePaymentTypes || []).length) {
      const sync = await syncCatalogFromLoyverse(token, process.env.LOYVERSE_STORE_ID || null);
      saveCatalog({ categories: sync.categories, items: sync.items, modifiers: sync.modifiers });
      settings = saveSettings({
        ...settings,
        loyverseEnabled: true,
        loyverseStoreId: (sync.stores[0] || {}).id || settings.loyverseStoreId || '',
        loyverseStoreName: (sync.stores[0] || {}).name || settings.loyverseStoreName || '',
        loyversePaymentTypes: sync.payment_types || []
      });
    }
    const wanted = { cash: 'CASH', card: 'CARD', transfer: 'OTHER' }[order.payment_method] || 'CASH';
    const pay = (settings.loyversePaymentTypes || []).find((p) => p.type === wanted)
      || (settings.loyversePaymentTypes || [])[0];
    if (!settings.loyverseStoreId || !pay) throw new Error('Falta sucursal o tipo de pago de Loyverse');
    const payload = {
      store_id: settings.loyverseStoreId,
      source: 'Los Jochos PWA',
      receipt_date: order.created_at || new Date().toISOString(),
      line_items: (order.items || []).map((line) => {
        const mods = (line.modifiers || []).filter((m) => m.modifier_option_id)
          .map((m) => ({ modifier_option_id: m.modifier_option_id }));
        const li = {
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
        if (mods.length) li.line_modifiers = mods;
        return li;
      }),
      payments: [{ payment_type_id: pay.id, name: pay.name, type: pay.type, money_amount: Number(order.total) }],
      total_money: Number(order.total),
      note: ['Folio: ' + order.folio, 'Cliente: ' + order.customer_name,
        order.customer_phone ? 'Tel: ' + order.customer_phone : '',
        'Tipo: ' + order.order_type,
        order.address ? 'Dir: ' + order.address : '',
        order.delivery_fee > 0 ? 'Envio: ' + String.fromCharCode(36) + order.delivery_fee : '',
        order.notes ? 'Nota: ' + order.notes : ''].filter(Boolean).join(' | ').slice(0, 500)
    };
    const receipt = await createLoyverseReceipt(payload, token);
    const updated = updateOrder(order.id, {
      loyverse_status: 'synced',
      loyverse_receipt_number: receipt.receipt_number || receipt.id || '',
      loyverse_error: null
    });
    addSyncLog('loyverse_sale', 'ok', 'Recibo ' + (receipt.receipt_number || '') + ' registrado en Loyverse');
    if (updated) broadcast('order_updated', { order: updated });
  } catch (err) {
    const updated = updateOrder(order.id, { loyverse_status: 'failed', loyverse_error: err.message });
    addSyncLog('loyverse_sale', 'error', 'Error ' + order.folio + ': ' + err.message);
    if (updated) broadcast('order_updated', { order: updated });
  }
}

function isSecureRequest(req) {
  if (req.socket && req.socket.encrypted) return true;
  if (TRUST_PROXY) {
    const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    if (proto === 'https') return true;
  }
  return false;
}

function applySecurityHeaders(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  // Permite Web Bluetooth en el mismo origen para la impresora térmica de cocina
  res.setHeader('Permissions-Policy', 'bluetooth=(self), geolocation=()');
  if (isSecureRequest(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

function getLanIPv4s() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) ips.push(net.address);
    }
  }
  return ips;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

// Active SSE clients for real-time Kitchen Display System
const sseClients = new Set();

function broadcast(type, payload = {}) {
  const data = JSON.stringify({ type, payload, ts: Date.now() });
  const frame = `data: ${data}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(frame);
    } catch {
      sseClients.delete(res);
    }
  }
}

function sendJson(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 5 * 1024 * 1024) {
        reject(new Error('Payload demasiado grande'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  rel = path.normalize(rel).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(PUBLIC_DIR, rel);

  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(fullPath, (err, stat) => {
    if (err || !stat.isFile()) {
      const indexFile = path.join(PUBLIC_DIR, 'index.html');
      if (fs.existsSync(indexFile) && !path.extname(pathname)) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        fs.createReadStream(indexFile).pipe(res);
      } else {
        res.writeHead(404);
        res.end('Not Found');
      }
      return;
    }

    const ext = path.extname(fullPath).toLowerCase();
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' || pathname === '/sw.js' ? 'no-cache' : 'public, max-age=3600'
    };
    if (pathname === '/sw.js') headers['Service-Worker-Allowed'] = '/';
    res.writeHead(200, headers);
    fs.createReadStream(fullPath).pipe(res);
  });
}

async function handleApi(req, res, url) {
  const { pathname } = url;
  const method = req.method || 'GET';

  if (pathname === '/api/health' && method === 'GET') {
    return sendJson(res, 200, {
      ok: true,
      app: 'Los Jochos del Rincón',
      protocol: isSecureRequest(req) ? 'https' : 'http',
      database: getDriverInfo(),
      loyverseConfigured: Boolean(process.env.LOYVERSE_ACCESS_TOKEN),
      whatsappCloudConfigured: Boolean(process.env.WHATSAPP_CLOUD_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
      sseClients: sseClients.size
    });
  }

  // Real-time Server-Sent Events stream
  if (pathname === '/api/events' && method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    res.write(`data: ${JSON.stringify({ type: 'hello', ts: Date.now() })}\n\n`);
    sseClients.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
    return;
  }

  if (pathname === '/api/catalog' && method === 'GET') {
    return sendJson(res, 200, getCatalog());
  }

  if (pathname === '/api/admin/login' && method === 'POST') {
    const body = JSON.parse((await readBody(req)) || '{}');
    if (!ADMIN_PIN) return sendJson(res, 503, { error: 'Falta configurar ADMIN_PIN en Render' });
    if (String(body.pin || '') !== ADMIN_PIN) return sendJson(res, 401, { error: 'PIN incorrecto' });
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/catalog' && method === 'PUT') {
    if (!requireAdmin(req, res)) return;
    const body = JSON.parse((await readBody(req)) || '{}');
    saveCatalog({
      categories: body.categories || [],
      items: body.items || [],
      modifiers: body.modifiers || []
    });
    addSyncLog('catalog', 'ok', `Catálogo actualizado (${body.source || 'api'})`);
    broadcast('catalog_updated', { count: (body.items || []).length });
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/settings' && method === 'GET') {
    const stored = getSettings();
    return sendJson(res, 200, {
      settings: {
        ...stored,
        // Never leak server env token back to browser
        loyverseAccessToken: stored.loyverseAccessToken || '',
        loyverseStoreId: stored.loyverseStoreId || process.env.LOYVERSE_STORE_ID || '',
        whatsappPhone: stored.whatsappPhone || process.env.WHATSAPP_BUSINESS_PHONE || '5212298886839'
      }
    });
  }

  if (pathname === '/api/settings' && method === 'PUT') {
    if (!requireAdmin(req, res)) return;
    const body = JSON.parse((await readBody(req)) || '{}');
    const saved = saveSettings(body);
    broadcast('settings_updated', { settings: saved });
    return sendJson(res, 200, { ok: true, settings: saved });
  }

  if (pathname === '/api/orders' && method === 'GET') {
    return sendJson(res, 200, { orders: isAdmin(req) ? getOrders() : [] });
  }

  if (pathname === '/api/orders' && method === 'POST') {
    const body = JSON.parse((await readBody(req)) || '{}');
    const order = createOrder(body);
    broadcast('order_created', { order });
    registerOrderInLoyverse(order);
    return sendJson(res, 201, { order });
  }

  const orderMatch = pathname.match(/^\/api\/orders\/([^/]+)$/);
  if (orderMatch && method === 'PATCH') {
    if (!requireAdmin(req, res)) return;
    const orderId = decodeURIComponent(orderMatch[1]);
    const patch = JSON.parse((await readBody(req)) || '{}');
    const updated = updateOrder(orderId, patch);
    if (!updated) return sendJson(res, 404, { error: 'Pedido no encontrado' });
    broadcast('order_updated', { order: updated });
    return sendJson(res, 200, { order: updated });
  }

  // Loyverse Catalog Sync Proxy (GET items, categories, modifiers, stores, payment_types)
  if (pathname === '/api/loyverse/sync' && method === 'POST') {
    if (!requireAdmin(req, res)) return;
    const body = JSON.parse((await readBody(req)) || '{}');
    const stored = getSettings();
    const token = body.token || stored.loyverseAccessToken || process.env.LOYVERSE_ACCESS_TOKEN;
    const storeId = body.storeId || stored.loyverseStoreId || process.env.LOYVERSE_STORE_ID || null;

    const result = await syncCatalogFromLoyverse(token, storeId);
    saveCatalog({
      categories: result.categories,
      items: result.items,
      modifiers: result.modifiers
    });
    addSyncLog('loyverse_sync', 'ok', `${result.items.length} productos sincronizados`);
    broadcast('catalog_updated', { count: result.items.length });
    return sendJson(res, 200, result);
  }

  // Loyverse Receipt Registration Proxy (POST /v1.0/receipts)
  if (pathname === '/api/loyverse/receipts' && method === 'POST') {
    if (!requireAdmin(req, res)) return;
    const body = JSON.parse((await readBody(req)) || '{}');
    const stored = getSettings();
    const token = body.token || stored.loyverseAccessToken || process.env.LOYVERSE_ACCESS_TOKEN;
    const payload = body.payload || {};

    if (!payload.store_id && process.env.LOYVERSE_STORE_ID) {
      payload.store_id = process.env.LOYVERSE_STORE_ID;
    }

    if (!token) {
      const simNum = `SIM-${String(Date.now()).slice(-4)}`;
      if (body.orderId) {
        const updated = updateOrder(body.orderId, {
          loyverse_status: 'simulated',
          loyverse_receipt_number: simNum
        });
        if (updated) broadcast('order_updated', { order: updated });
      }
      return sendJson(res, 200, { ok: true, simulated: true, receipt_number: simNum });
    }

    const receipt = await createLoyverseReceipt(payload, token);
    const receiptNum = receipt.receipt_number || receipt.id;
    if (body.orderId) {
      const updated = updateOrder(body.orderId, {
        loyverse_status: 'synced',
        loyverse_receipt_number: receiptNum,
        loyverse_error: null
      });
      if (updated) broadcast('order_updated', { order: updated });
    }
    addSyncLog('loyverse_sale', 'ok', `Recibo ${receiptNum} creado en Loyverse`);
    return sendJson(res, 200, { ok: true, simulated: false, receipt_number: receiptNum, receipt });
  }

  // Loyverse Webhook Receiver (HMAC-SHA1 verified if secret configured)
  if (pathname === '/api/loyverse/webhook' && method === 'POST') {
    const raw = await readBody(req);
    const secret = process.env.LOYVERSE_CLIENT_SECRET;
    if (secret) {
      const sig = req.headers['x-loyverse-signature'];
      if (!verifyLoyverseWebhookSignature(raw, sig, secret)) {
        return sendJson(res, 401, { error: 'Firma X-Loyverse-Signature inválida' });
      }
    }
    const event = JSON.parse(raw || '{}');
    addSyncLog('loyverse_webhook', 'ok', event.type || 'webhook recibido');
    if (event.type && String(event.type).includes('items')) {
      broadcast('catalog_updated', { source: 'webhook' });
    }
    return sendJson(res, 200, { received: true });
  }

  // WhatsApp Business Cloud API Sender (optional production integration)
  if (pathname === '/api/whatsapp/send' && method === 'POST') {
    if (!requireAdmin(req, res)) return;
    const body = JSON.parse((await readBody(req)) || '{}');
    const waToken = process.env.WHATSAPP_CLOUD_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    if (!waToken || !phoneNumberId) {
      return sendJson(res, 400, {
        error: 'Configura WHATSAPP_CLOUD_TOKEN y WHATSAPP_PHONE_NUMBER_ID en .env para envío automático.'
      });
    }

    const waRes = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${waToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: body.to,
        type: 'text',
        text: { body: body.message }
      })
    });
    const waData = await waRes.json().catch(() => ({}));
    if (!waRes.ok) {
      return sendJson(res, waRes.status, {
        error: waData?.error?.message || 'Error enviando mensaje por WhatsApp Cloud API',
        details: waData
      });
    }
    return sendJson(res, 200, { ok: true, data: waData });
  }

  return sendJson(res, 404, { error: `Ruta API no encontrada: ${method} ${pathname}` });
}

async function start() {
  // Dynamically load seed data so the first DB bootstrap is ready out of the box
  const seed = await import('../public/js/seed.js').catch(() => ({}));
  const dbInfo = await initStore({
    categories: seed.SEED_CATEGORIES || [],
    items: seed.SEED_ITEMS || [],
    modifiers: seed.SEED_MODIFIERS || [],
    orders: typeof seed.createSampleOrders === 'function' ? seed.createSampleOrders() : []
  });

  const requestHandler = async (req, res) => {
    try {
      applySecurityHeaders(req, res);
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url);
      } else {
        serveStatic(req, res, url.pathname);
      }
    } catch (err) {
      console.error('Server error:', err);
      sendJson(res, 500, { error: err.message || 'Error interno del servidor' });
    }
  };

  const hasCertFiles = fs.existsSync(TLS_CERT_PATH) && fs.existsSync(TLS_KEY_PATH);
  const useHttps = ENABLE_HTTPS || (process.env.ENABLE_HTTPS !== 'false' && hasCertFiles);

  if (ENABLE_HTTPS && !hasCertFiles) {
    throw new Error(
      `ENABLE_HTTPS=true pero no se encontraron certificados en:\n` +
      `  Cert: ${TLS_CERT_PATH}\n  Key:  ${TLS_KEY_PATH}\n` +
      `Ejecuta scripts/generate-local-certs.ps1 (Windows) o scripts/generate-local-certs.sh (Linux/macOS), o usa Caddy/Docker en producción.`
    );
  }

  let server;
  let scheme = 'http';
  if (useHttps) {
    const tlsOptions = {
      cert: fs.readFileSync(TLS_CERT_PATH),
      key: fs.readFileSync(TLS_KEY_PATH),
      minVersion: 'TLSv1.2'
    };
    if (TLS_CA_PATH && fs.existsSync(TLS_CA_PATH)) {
      tlsOptions.ca = fs.readFileSync(TLS_CA_PATH);
    }
    server = https.createServer(tlsOptions, requestHandler);
    scheme = 'https';
  } else {
    server = http.createServer(requestHandler);
  }

  server.listen(PORT, HOST, () => {
    const baseUrl = PUBLIC_URL || `${scheme}://localhost:${PORT}`;
    const lanIps = getLanIPv4s();
    console.log('');
    console.log('🌭🔥 Los Jochos del Rincón — Servidor PWA activo');
    console.log(`   Protocolo:  ${scheme.toUpperCase()}${scheme === 'https' ? ' (TLSv1.2+ ✓ Web Bluetooth y PWA listos)' : ' (usa proxy HTTPS/Caddy o certificados locales para móvil)'}`);
    console.log(`   URL local:  ${baseUrl}`);
    if (lanIps.length) {
      console.log(`   Red Wi-Fi:  ${scheme}://${lanIps[0]}:${PORT}`);
    }
    console.log(`   Cocina KDS: ${baseUrl}/#cocina`);
    console.log(`   Base datos: ${dbInfo.driver.toUpperCase()} (${dbInfo.file})`);
    console.log(`   Loyverse:   ${process.env.LOYVERSE_ACCESS_TOKEN ? 'Token configurado ✓' : 'Modo demo (configura LOYVERSE_ACCESS_TOKEN en .env)'}`);
    console.log('');
    if (process.env.LOYVERSE_ACCESS_TOKEN) {
      (async () => {
        try {
          console.log('   Loyverse:   Sincronizando catalogo al arrancar...');
          const result = await syncCatalogFromLoyverse(process.env.LOYVERSE_ACCESS_TOKEN, process.env.LOYVERSE_STORE_ID || null);
          saveCatalog({ categories: result.categories, items: result.items, modifiers: result.modifiers });
          saveSettings({ ...getSettings(), loyverseEnabled: true, loyverseLastSync: new Date().toISOString(), loyverseStoreId: (result.stores[0] || {}).id || getSettings().loyverseStoreId || '', loyverseStoreName: (result.stores[0] || {}).name || '', loyversePaymentTypes: result.payment_types || [] });
          addSyncLog('loyverse_sync', 'ok', result.items.length + ' productos sincronizados al arrancar');
          broadcast('catalog_updated', { count: result.items.length });
          console.log('   Loyverse:   Catalogo actualizado (' + result.items.length + ' productos)');
        } catch (err) {
          console.log('   Loyverse:   No se pudo sincronizar al arrancar: ' + err.message);
        }
      })();
    }
  });

  // Servidor opcional HTTP -> HTTPS redirect (ej. HTTP_REDIRECT_PORT=80)
  if (useHttps && HTTP_REDIRECT_PORT > 0 && HTTP_REDIRECT_PORT !== PORT) {
    const redirectServer = http.createServer((req, res) => {
      const hostHeader = String(req.headers.host || 'localhost').split(':')[0];
      const portSuffix = PORT === 443 ? '' : `:${PORT}`;
      const target = `https://${hostHeader}${portSuffix}${req.url || '/'}`;
      res.writeHead(301, { Location: target });
      res.end();
    });
    redirectServer.listen(HTTP_REDIRECT_PORT, HOST, () => {
      console.log(`   Redirect:   http://localhost:${HTTP_REDIRECT_PORT} -> ${scheme.toUpperCase()}:${PORT}`);
    });
  }
}

start().catch((err) => {
  console.error('No se pudo iniciar el servidor:', err);
  process.exit(1);
});
