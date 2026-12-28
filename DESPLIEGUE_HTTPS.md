# 🔒 Guía de Despliegue HTTPS y Certificados SSL/TLS

**Los Hotchos del Rincón** necesita **HTTPS** para habilitar en celulares y tablets:
- Instalación de la **PWA** (*Agregar a pantalla de inicio* y Service Worker offline)
- **Web Bluetooth ESC/POS** para impresión automática en cocina
- Comunicación segura del **Personal Access Token de Loyverse** y **WhatsApp Business**

Este proyecto incluye **3 opciones listas para usar**:

---

## Opción 1 (Recomendada en producción): Docker + Caddy con Let's Encrypt automático

**Caddy** solicita, instala y renueva certificados SSL/TLS oficiales de **Let's Encrypt** automáticamente sin usar `certbot` manualmente.

1. En tu proveedor DNS, crea un registro **A** apuntando tu dominio (ej. `hotchos.tudominio.com`) a la IP pública de tu VPS.
2. Abre los puertos **80** y **443** (TCP/UDP) en el firewall del servidor.
3. Configura `.env`:
   ```powershell
   Copy-Item .env.example .env
   ```
   Edita `.env`:
   ```env
   DOMAIN=hotchos.tudominio.com
   ACME_EMAIL=tu-correo@tudominio.com
   PUBLIC_URL=https://hotchos.tudominio.com
   ENABLE_HTTPS=false
   TRUST_PROXY=true
   LOYVERSE_ACCESS_TOKEN=tu_token_loyverse
   LOYVERSE_STORE_ID=tu_store_id
   WHATSAPP_BUSINESS_PHONE=521XXXXXXXXXX
   ```
4. Levanta los contenedores:
   ```bash
   docker compose up -d --build
   ```
5. Verifica salud y protocolo HTTPS:
   ```bash
   curl https://hotchos.tudominio.com/api/health
   ```
   Debe responder `"protocol":"https"` y `"ok":true`.

> **Tip SSE Cocina:** [`Caddyfile`](Caddyfile) incluye `flush_interval -1` en `/api/events*` para que las comandas lleguen al instante sin buffering.

---

## Opción 2 (Pruebas en Wi-Fi local): HTTPS nativo en Node.js con `mkcert`

Ideal para probar en el celular/tablet de cocina **dentro de la misma red Wi-Fi** con impresora térmica Bluetooth real.

1. Instala las herramientas (Windows PowerShell):
   ```powershell
   winget install OpenJS.NodeJS.LTS
   winget install FiloSottile.mkcert
   ```
   *(Cierra y vuelve a abrir PowerShell después de instalar).*
2. Genera los certificados con SAN (`localhost`, `127.0.0.1` e IP LAN Wi-Fi):
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\generate-local-certs.ps1
   ```
   En Linux/macOS:
   ```bash
   bash scripts/generate-local-certs.sh
   ```
   Esto creará:
   - `certs/server.crt`
   - `certs/server.key` *(ignorado por `.gitignore`)*
3. En `.env`, activa:
   ```env
   ENABLE_HTTPS=true
   TLS_CERT_PATH=./certs/server.crt
   TLS_KEY_PATH=./certs/server.key
   HTTP_REDIRECT_PORT=3080
   ```
4. Inicia el servidor:
   ```powershell
   npm start
   ```
5. En el celular/tablet (Android o iOS), instala el archivo **`rootCA.pem`** que imprimió `mkcert` como certificado CA de confianza para que Chrome/Safari no muestren advertencia y habiliten PWA + Web Bluetooth.

---

## Opción 3: VPS con Nginx + Certbot o Cloud (Render)

### A) Nginx + Certbot (Let's Encrypt)
Usa la plantilla lista en [`deploy/nginx-hotchos.conf`](deploy/nginx-hotchos.conf):
```bash
sudo cp deploy/nginx-hotchos.conf /etc/nginx/sites-available/los-hotchos
sudo sed -i 's/hotchos.tudominio.com/TU_DOMINIO_REAL/g' /etc/nginx/sites-available/los-hotchos
sudo ln -s /etc/nginx/sites-available/los-hotchos /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d TU_DOMINIO_REAL
sudo certbot renew --dry-run
```

### B) Render.com (HTTPS gestionado + disco persistente para SQLite)
Sube el repositorio a GitHub y conéctalo a Render; detectará automáticamente [`render.yaml`](render.yaml) y [`Dockerfile`](Dockerfile), creando el certificado TLS automáticamente y montando el disco `/app/data`.

---

## ✅ Lista rápida de verificación de seguridad

- [ ] `.env` y `certs/server.key` están excluidos de Git (verificado en [`.gitignore`](.gitignore)).
- [ ] `https://tu-dominio/api/health` responde `"protocol": "https"`.
- [ ] Las cabeceras `Strict-Transport-Security`, `X-Content-Type-Options` y `Permissions-Policy: bluetooth=(self)` están presentes.
- [ ] En Android Chrome se muestra el botón **Instalar** y **Cocina → Conectar BT** abre el selector de impresoras Bluetooth.
- [ ] En **Loyverse** los recibos se envían vía servidor proxy (el token nunca se expone en el cliente).
