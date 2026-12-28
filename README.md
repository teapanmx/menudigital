# 🌭🔥 Los Hotchos del Rincón — PWA Menú, Cocina, Loyverse & WhatsApp

Aplicación Web Progresiva (PWA) móvil **lista para operar** para **Los Hotchos del Rincón** (hot dogs y hamburguesas), con arquitectura *offline-first* y servidor Node.js sin dependencias externas obligatorias.

## ✨ Qué incluye

1. **Menú Digital Móvil Instalable (PWA)**
   - Manifiesto (`public/manifest.webmanifest`), íconos SVG/maskable y Service Worker (`public/sw.js`) con caché offline.
   - Búsqueda rápida, categorías deslizables, fotos editoriales y modal de detalle con **variantes** (Individual / Combo) y **modificadores** (Extras, Salsas, Preferencias/Sin) + notas para cocina.
   - Carrito persistente y botón flotante móvil.

2. **Catálogo sincronizado desde Loyverse API v1.0**
   - Sincroniza `categories`, `items`, `modifiers`, `stores` y `payment_types` con paginación por cursor (`limit=250`).
   - Catálogo inicial realista precargado para pruebas inmediatas.

3. **Gestión de pedidos con base de datos**
   - **Con servidor Node.js**: persistencia real en **SQLite nativo** (`node:sqlite` en Node 22.5+) con fallback automático a JSON atómico en disco (`data/`).
   - **Sin servidor (modo estático)**: base de datos local **IndexedDB** persistente en el navegador + exportación/importación JSON.
   - Incluye esquema PostgreSQL / Supabase listo para producción en [`database/schema.sql`](database/schema.sql).

4. **Registro de ventas en Loyverse (`POST /v1.0/receipts`)**
   - Envía recibos en el formato exacto de Loyverse v1.0 (objeto en raíz, un tipo de pago en `payments[]`, `line_items` con `variant_id` y `line_modifiers` con `modifier_option_id`).
   - Modo demo/simulado seguro cuando no hay token, inspector de payload JSON por pedido y reintento manual.

5. **Vista de Cocina en Tiempo Real (KDS) + Impresión Automática por Bluetooth**
   - Sincronización en tiempo real mediante **Server-Sent Events (SSE)** con el servidor y **BroadcastChannel** entre pestañas.
   - Estados (`Nuevo` → `En preparación` → `Listo` → `Entregado` / `Cancelado`), cronómetros con alertas de color (verde/ámbar/rojo) y campana sonora Web Audio API.
   - **Motor Web Bluetooth ESC/POS** (`public/js/bluetooth-printer.js`) compatible con impresoras térmicas BLE de **58 mm y 80 mm**, escritura en bloques seguros, corte automático, copias configurables y **auto-impresión al llegar un pedido nuevo**.
   - Vista previa térmica HTML y respaldo `window.print()` para dispositivos sin Web Bluetooth (ej. iOS Safari).

6. **Confirmación para WhatsApp Business**
   - Genera resúmenes formateados con folio, cliente, modalidad (llevar / domicilio / mesa), productos, modificadores, notas, método de pago y total.
   - Botón directo `https://wa.me/...` desde la confirmación del pedido y desde cada comanda de cocina para avisar al cliente (*"En la plancha"* / *"¡Tu pedido está listo!"*).
   - Endpoint opcional `/api/whatsapp/send` listo para **Meta WhatsApp Business Cloud API**.

---

## 🚀 Cómo arrancar localmente

> Requiere **Node.js 18+** (recomendado **Node.js 22 LTS** para SQLite nativo).  
> En Windows puedes instalarlo con: `winget install OpenJS.NodeJS.LTS`

1. Copia el archivo de entorno:
   ```powershell
   Copy-Item .env.example .env
   ```
2. (Opcional) Edita `.env` con tu token de Loyverse, `store_id` y número de WhatsApp Business.
3. Inicia el servidor (sin necesidad de `npm install`):
   ```powershell
   npm start
   ```
4. Abre en tu navegador o teléfono en la misma red Wi-Fi:
   - **Menú clientes:** `http://localhost:3000/#menu`
   - **Cocina (KDS):** `http://localhost:3000/#cocina`
   - **Pedidos:** `http://localhost:3000/#pedidos`
   - **Ajustes (Loyverse / Bluetooth / WA):** `http://localhost:3000/#admin`

---

## 🖨️ Notas importantes para Impresión Bluetooth y PWA en móvil

- **Web Bluetooth** y la **instalación PWA (Service Worker)** requieren **HTTPS** en producción (o `localhost` en pruebas).
- En **Android / Chrome / Edge**: empareja tu impresora térmica BLE de 58mm/80mm directamente desde **Cocina → Conectar BT** y activa **Auto: ON**.
- En **iOS / Safari**: Apple no expone Web Bluetooth en Safari; puedes usar el botón **Ticket → Impresión sistema** o una impresora de red/AirPrint.

## 🔑 Configuración de Loyverse API

1. Ve a **Loyverse Back Office → Integraciones → Tokens de acceso → Crear nuevo token**.
2. Scopes necesarios: `ITEMS_READ`, `STORES_READ`, `PAYMENT_TYPES_READ`, `RECEIPTS_WRITE`.
3. Colócalo en `.env` (`LOYVERSE_ACCESS_TOKEN=...`) o en la pestaña **Ajustes** y presiona **Sincronizar catálogo desde Loyverse ahora**.
4. Para evitar errores CORS del navegador, usa siempre el modo **Proxy backend Node.js**.

## 📁 Estructura del proyecto

```text
los-hotchos-del-rincon/
├── public/
│   ├── index.html              # App shell PWA
│   ├── manifest.webmanifest    # Manifiesto instalable
│   ├── sw.js                   # Service Worker offline
│   ├── icons/                  # Íconos SVG y maskable
│   ├── assets/                 # Fotografías de menú (hero, hotcho, burger)
│   ├── css/styles.css          # Sistema de diseño móvil & KDS & print
│   └── js/                     # Lógica frontend modular (ES modules)
├── server/
│   ├── server.js               # HTTP/HTTPS nativo + REST + SSE + proxy Loyverse + WA Cloud API
│   ├── db-store.js             # Persistencia SQLite nativa / JSON fallback
│   └── loyverse-client.js      # Cliente Loyverse API v1.0 con paginación
├── certs/                      # Certificados locales SSL/TLS (gitignored)
├── scripts/                    # Generadores de certificados (PowerShell y Bash)
├── deploy/nginx-hotchos.conf   # Plantilla Nginx + Certbot (Let's Encrypt)
├── database/schema.sql         # Esquema PostgreSQL / Supabase
├── Dockerfile                  # Imagen producción Node 22 LTS
├── docker-compose.yml          # App + Caddy (HTTPS automático Let's Encrypt)
├── Caddyfile                   # Proxy inverso con TLS y SSE sin buffering
├── render.yaml                 # Despliegue 1-clic en Render con HTTPS
├── DESPLIEGUE_HTTPS.md         # Guía paso a paso de certificados y HTTPS
├── .env.example
└── package.json
```

> Consulta [DESPLIEGUE_HTTPS.md](DESPLIEGUE_HTTPS.md) para desplegar con certificados SSL/TLS automáticos (Caddy + Let's Encrypt), Nginx + Certbot o certificados locales `mkcert` en tu Wi-Fi.
