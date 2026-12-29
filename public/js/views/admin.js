import { escapeHtml, formatDateTime, isOpenNow } from '../config.js';
import { getPrinterStatus, printTestTicket } from '../bluetooth-printer.js';
import { isBackendAvailable, getSyncLogs, exportDatabaseJSON, importDatabaseJSON, resetDemoData } from '../db.js';

export async function renderAdminView(container, ctx) {
  const { state, actions } = ctx;
  const { settings, items, categories, orders } = state;
  const bt = getPrinterStatus();
  const backendUp = isBackendAvailable();
  const logs = await getSyncLogs();

  container.innerHTML = `
    <div class="section-heading" style="margin-top:2px">
      <h2>⚙️ Configuración</h2>
      <small>${backendUp ? '🟢 Servidor + BD' : '🟡 Modo Local IndexedDB'}</small>
    </div>


    <!-- PLANCHA -->
    <section class="card">
      <h3 class="card-title">${isOpenNow(settings) ? '🟢🔥 Plancha encendida' : '⚫ Plancha apagada'}</h3>
      <p style="margin:0 0 10px;font-size:0.82rem;color:var(--text-dim)">Normalmente se enciende sola de 7 a 11 pm todos los días. Si hay norte, lluvia o mucho polvo, apágala aquí y el menú avisa que está cerrado.</p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
        <button class="btn btn-primary" data-plancha="abrir">🔥 Abrir ahora</button>
        <button class="btn" data-plancha="cerrar">⚫ Cerrar (norte/lluvia)</button>
      </div>
      <button class="btn" data-plancha="auto" style="width:100%;margin-top:8px">🕒 Automático por horario</button>
    </section>

    <!-- BUSINESS -->
    <section class="card">
      <h3 class="card-title">🌭 Datos del Negocio</h3>
      <div class="field">
        <label for="sName">Nombre comercial</label>
        <input id="sName" value="${escapeHtml(settings.businessName)}" />
      </div>
      <div class="field">
        <label for="sTagline">Eslogan</label>
        <input id="sTagline" value="${escapeHtml(settings.tagline)}" />
      </div>
      <div class="grid-2">
        <div class="field">
          <label for="sAddr">Dirección</label>
          <input id="sAddr" value="${escapeHtml(settings.address)}" />
        </div>
        <div class="field">
          <label for="sSched">Horario</label>
          <input id="sSched" value="${escapeHtml(settings.schedule)}" />
        </div>
      </div>
      <div class="grid-2">
        <div class="field">
          <label for="sFee">Costo de envío ($)</label>
          <input id="sFee" type="number" min="0" value="${Number(settings.deliveryFee || 0)}" />
        </div>
        <div class="field">
          <label for="sFreeMin">Envío gratis desde ($)</label>
          <input id="sFreeMin" type="number" min="0" value="${Number(settings.freeDeliveryMin || 0)}" />
        </div>
      </div>
      <div class="switch-row">
        <div class="sw-info">
          <strong>Local abierto para pedidos</strong>
          <small>Muestra el estado "Plancha encendida" en el menú</small>
        </div>
        <label class="switch">
          <input type="checkbox" id="sOpen" ${isOpenNow(settings) ? 'checked' : ''} />
          <span class="slider"></span>
        </label>
      </div>
    </section>

    <!-- LOYVERSE API -->
    <section class="card">
      <h3 class="card-title">🔗 Integración Loyverse API v1.0</h3>
      <p style="margin:0 0 10px;font-size:0.78rem;color:var(--text-dim)">
        Catálogo actual: <strong>${items.length} productos</strong> en <strong>${categories.length} categorías</strong>.
        ${settings.loyverseLastSync ? `Última sincronización: ${formatDateTime(settings.loyverseLastSync)}.` : 'Usando catálogo inicial de demostración.'}
      </p>

      <div class="switch-row" style="padding-top:0;margin-bottom:10px">
        <div class="sw-info">
          <strong>Activar envío real a Loyverse</strong>
          <small>Si está apagado, las ventas se simulan sin afectar tu POS</small>
        </div>
        <label class="switch">
          <input type="checkbox" id="sLvEnabled" ${settings.loyverseEnabled ? 'checked' : ''} />
          <span class="slider"></span>
        </label>
      </div>

      <div class="field">
        <label for="sLvMode">Modo de conexión</label>
        <select id="sLvMode">
          <option value="proxy" ${settings.loyverseMode === 'proxy' ? 'selected' : ''}>Proxy backend Node.js (Recomendado · sin CORS)</option>
          <option value="direct" ${settings.loyverseMode === 'direct' ? 'selected' : ''}>Directo desde navegador (requiere CORS)</option>
        </select>
      </div>

      <div class="field">
        <label for="sLvToken">Personal Access Token</label>
        <input id="sLvToken" type="password" placeholder="Pega tu token de Back Office Loyverse..." value="${escapeHtml(settings.loyverseAccessToken)}" />
        <span class="field-hint">Scopes requeridos: <code>ITEMS_READ</code>, <code>STORES_READ</code>, <code>PAYMENT_TYPES_READ</code>, <code>RECEIPTS_WRITE</code>.</span>
      </div>

      <div class="grid-2">
        <div class="field">
          <label for="sLvStore">Store ID</label>
          <input id="sLvStore" placeholder="UUID de sucursal" value="${escapeHtml(settings.loyverseStoreId)}" />
        </div>
        <div class="field">
          <label for="sLvPos">POS Device ID (opcional)</label>
          <input id="sLvPos" placeholder="UUID de caja" value="${escapeHtml(settings.loyversePosDeviceId)}" />
        </div>
      </div>

      <div class="switch-row" style="margin-bottom:10px">
        <div class="sw-info">
          <strong>Registrar venta al confirmar pedido</strong>
          <small>Ejecuta <code>POST /v1.0/receipts</code> automáticamente</small>
        </div>
        <label class="switch">
          <input type="checkbox" id="sLvAutoReg" ${settings.loyverseAutoRegister ? 'checked' : ''} />
          <span class="slider"></span>
        </label>
      </div>

      <button class="btn btn-gold btn-block" id="btnAdminSyncLv">
        🔄 Sincronizar catálogo desde Loyverse ahora
      </button>
    </section>

    <!-- BLUETOOTH PRINTER -->
    <section class="card">
      <h3 class="card-title">🖨️ Impresora Térmica Bluetooth (ESC/POS)</h3>
      <p style="margin:0 0 10px;font-size:0.78rem;color:var(--text-dim)">
        Estado: <strong style="color:${bt.connected ? 'var(--green)' : 'var(--gold)'}">${bt.connected ? `Conectada (${escapeHtml(bt.deviceName)})` : 'Desconectada'}</strong>
        ${bt.supported ? '' : '<br><span style="color:#ff8e86">Usa Chrome/Edge en Android o escritorio para Web Bluetooth.</span>'}
      </p>

      <div class="grid-2">
        <div class="field">
          <label for="sPaperWidth">Ancho de papel</label>
          <select id="sPaperWidth">
            <option value="58" ${Number(settings.printerPaperWidth) === 58 ? 'selected' : ''}>58 mm (32 columnas)</option>
            <option value="80" ${Number(settings.printerPaperWidth) === 80 ? 'selected' : ''}>80 mm (48 columnas)</option>
          </select>
        </div>
        <div class="field">
          <label for="sCopies">Copias por comanda</label>
          <input id="sCopies" type="number" min="1" max="3" value="${Number(settings.printerCopies || 1)}" />
        </div>
      </div>

      <div class="field">
        <label for="sPrHeader">Encabezado del ticket</label>
        <input id="sPrHeader" value="${escapeHtml(settings.printerHeader)}" />
      </div>
      <div class="field">
        <label for="sPrFooter">Pie de ticket</label>
        <textarea id="sPrFooter">${escapeHtml(settings.printerFooter)}</textarea>
      </div>

      <div class="switch-row">
        <div class="sw-info">
          <strong>Impresión automática en Cocina</strong>
          <small>Imprime ticket al recibir un nuevo pedido</small>
        </div>
        <label class="switch">
          <input type="checkbox" id="sAutoPrint" ${settings.kitchenAutoPrint ? 'checked' : ''} />
          <span class="slider"></span>
        </label>
      </div>

      <div class="switch-row" style="margin-bottom:12px">
        <div class="sw-info">
          <strong>Corte automático de papel</strong>
          <small>Envía comando ESC/POS GS V al terminar</small>
        </div>
        <label class="switch">
          <input type="checkbox" id="sCutPaper" ${settings.printerCutPaper ? 'checked' : ''} />
          <span class="slider"></span>
        </label>
      </div>

      <div class="grid-2">
        <button class="btn ${bt.connected ? 'btn-dark' : 'btn-primary'} btn-sm" id="btnAdminBt">
          ${bt.connected ? '🔌 Desconectar' : '📶 Emparejar BT'}
        </button>
        <button class="btn btn-dark btn-sm" id="btnAdminTestPrint">
          🧾 Ticket de prueba
        </button>
      </div>
    </section>

    <!-- WHATSAPP BUSINESS -->
    <section class="card">
      <h3 class="card-title">💬 WhatsApp Business</h3>
      <div class="grid-2">
        <div class="field">
          <label for="sWaPhone">Número WhatsApp Business</label>
          <input id="sWaPhone" placeholder="5215512345678" value="${escapeHtml(settings.whatsappPhone)}" />
        </div>
        <div class="field">
          <label for="sWaCode">Lada país</label>
          <input id="sWaCode" placeholder="52" value="${escapeHtml(settings.whatsappCountryCode)}" />
        </div>
      </div>
      <div class="field">
        <label for="sWaHeader">Encabezado del mensaje</label>
        <input id="sWaHeader" value="${escapeHtml(settings.whatsappTemplateHeader)}" />
      </div>
      <div class="switch-row">
        <div class="sw-info">
          <strong>Envío por WhatsApp Cloud API (backend)</strong>
          <small>Opcional: requiere configurar WHATSAPP_TOKEN en <code>.env</code></small>
        </div>
        <label class="switch">
          <input type="checkbox" id="sWaCloud" ${settings.whatsappCloudEnabled ? 'checked' : ''} />
          <span class="slider"></span>
        </label>
      </div>
    </section>

    <button class="btn btn-primary btn-block" id="btnSaveSettings" style="margin-bottom:14px">
      💾 Guardar toda la configuración
    </button>

    <!-- DATABASE & BACKUP -->
    <section class="card">
      <h3 class="card-title">🗄️ Base de Datos &amp; Respaldo</h3>
      <p style="margin:0 0 10px;font-size:0.78rem;color:var(--text-dim)">
        Motor activo: <strong>${backendUp ? 'SQLite / Archivo en servidor + caché IndexedDB' : 'IndexedDB persistente local'}</strong>.
        Pedidos guardados: <strong>${orders.length}</strong>.
      </p>
      <div class="grid-2" style="margin-bottom:8px">
        <button class="btn btn-dark btn-sm" id="btnExportDb">⬇️ Exportar JSON</button>
        <label class="btn btn-dark btn-sm" style="cursor:pointer;margin:0">
          ⬆️ Importar JSON
          <input type="file" id="inpImportDb" accept="application/json" style="display:none" />
        </label>
      </div>
      <button class="btn btn-danger-outline btn-block btn-sm" id="btnResetDemo">
        ♻️ Restaurar catálogo y pedidos de demostración
      </button>
    </section>

    <!-- SYNC LOGS -->
    <section class="card">
      <h3 class="card-title">📜 Registro de Sincronización</h3>
      ${
        logs.length
          ? logs
              .slice(0, 10)
              .map(
                (l) => `
              <div class="log-item">
                <div style="display:flex;justify-content:space-between;gap:6px">
                  <strong style="color:${l.status === 'ok' ? 'var(--green)' : l.status === 'error' ? '#ff8e86' : 'var(--gold)'}">
                    ${escapeHtml(l.type)} · ${escapeHtml(l.status)}
                  </strong>
                  <span style="color:var(--text-muted)">${formatDateTime(l.created_at)}</span>
                </div>
                <div style="color:var(--text-dim)">${escapeHtml(l.message)}</div>
              </div>`
              )
              .join('')
          : '<p style="font-size:0.8rem;color:var(--text-muted);margin:0">Aún no hay eventos registrados.</p>'
      }
    </section>
  `;

  container.querySelectorAll('[data-plancha]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const v = btn.dataset.plancha;
      await actions.updateSettings({ isOpen: v === 'auto' ? 'auto' : v === 'abrir' });
      actions.toast(v === 'cerrar' ? 'Plancha apagada: menú cerrado' : v === 'abrir' ? 'Plancha encendida: menú abierto' : 'Plancha en automático 7 a 11 pm', 'ok');
    });
  });

  // Save settings handler
  container.querySelector('#btnSaveSettings')?.addEventListener('click', async () => {
    const patch = {
      businessName: container.querySelector('#sName').value.trim() || settings.businessName,
      tagline: container.querySelector('#sTagline').value.trim(),
      address: container.querySelector('#sAddr').value.trim(),
      schedule: container.querySelector('#sSched').value.trim(),
      deliveryFee: Number(container.querySelector('#sFee').value || 0),
      freeDeliveryMin: Number(container.querySelector('#sFreeMin').value || 0),
      loyverseEnabled: container.querySelector('#sLvEnabled').checked,
      loyverseMode: container.querySelector('#sLvMode').value,
      loyverseAccessToken: container.querySelector('#sLvToken').value.trim(),
      loyverseStoreId: container.querySelector('#sLvStore').value.trim(),
      loyversePosDeviceId: container.querySelector('#sLvPos').value.trim(),
      loyverseAutoRegister: container.querySelector('#sLvAutoReg').checked,
      printerPaperWidth: Number(container.querySelector('#sPaperWidth').value),
      printerCopies: Math.max(1, Math.min(3, Number(container.querySelector('#sCopies').value || 1))),
      printerHeader: container.querySelector('#sPrHeader').value.trim() || 'LOS JOCHOS DEL RINCÓN',
      printerFooter: container.querySelector('#sPrFooter').value,
      kitchenAutoPrint: container.querySelector('#sAutoPrint').checked,
      printerCutPaper: container.querySelector('#sCutPaper').checked,
      whatsappPhone: container.querySelector('#sWaPhone').value.trim(),
      whatsappCountryCode: container.querySelector('#sWaCode').value.trim() || '52',
      whatsappTemplateHeader: container.querySelector('#sWaHeader').value.trim(),
      whatsappCloudEnabled: container.querySelector('#sWaCloud').checked
    };
    await actions.updateSettings(patch);
    actions.toast('Configuración guardada correctamente', 'ok');
  });

  // Sync Loyverse
  container.querySelector('#btnAdminSyncLv')?.addEventListener('click', async () => {
    const token = container.querySelector('#sLvToken').value.trim();
    const mode = container.querySelector('#sLvMode').value;
    const storeId = container.querySelector('#sLvStore').value.trim();
    await actions.updateSettings({ loyverseAccessToken: token, loyverseMode: mode, loyverseStoreId: storeId });
    await actions.syncCatalog();
  });

  // Bluetooth controls
  container.querySelector('#btnAdminBt')?.addEventListener('click', () => {
    if (bt.connected) actions.disconnectPrinter();
    else actions.connectPrinter();
  });

  container.querySelector('#btnAdminTestPrint')?.addEventListener('click', async () => {
    if (!bt.connected) {
      actions.toast('Conecta primero una impresora BT o usa la vista previa desde Cocina', 'warn');
      return;
    }
    try {
      await printTestTicket(settings);
      actions.toast('Ticket de prueba enviado a la impresora', 'ok');
    } catch (err) {
      actions.toast(`Error al imprimir prueba: ${err.message}`, 'err');
    }
  });

  // Export JSON
  container.querySelector('#btnExportDb')?.addEventListener('click', async () => {
    const data = await exportDatabaseJSON();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `los-hotchos-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    actions.toast('Respaldo JSON descargado', 'ok');
  });

  // Import JSON
  container.querySelector('#inpImportDb')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      await importDatabaseJSON(json);
      await actions.reloadAll();
      actions.toast('Respaldo importado con éxito', 'ok');
    } catch (err) {
      actions.toast(`Error al importar: ${err.message}`, 'err');
    }
  });

  // Reset demo
  container.querySelector('#btnResetDemo')?.addEventListener('click', async () => {
    await resetDemoData();
    await actions.reloadAll();
    actions.toast('Datos de demostración restaurados', 'ok');
  });
}
