import { formatMoney, escapeHtml, isOpenNow } from '../config.js';

let selectedCategory = 'all';
let searchQuery = '';

export function renderMenuView(container, ctx) {
  const { state, actions } = ctx;
  const { categories, items, modifiers, settings } = state;
  const sym = settings.currencySymbol || '$';

  const q = searchQuery.trim().toLowerCase();
  const filtered = items.filter((item) => {
    const matchCat = selectedCategory === 'all' || item.category_id === selectedCategory;
    const matchSearch =
      !q ||
      (item.item_name || '').toLowerCase().includes(q) ||
      (item.description || '').toLowerCase().includes(q);
    return matchCat && matchSearch;
  });

  const catChips = [
    { id: 'all', name: 'Todo', icon: '🔥' },
    ...categories
  ]
    .map(
      (cat) => `
      <button class="cat-chip ${selectedCategory === cat.id ? 'active' : ''}" data-cat="${escapeHtml(cat.id)}">
        <span>${escapeHtml(cat.icon || '🍽️')}</span>
        <span>${escapeHtml(cat.name)}</span>
      </button>`
    )
    .join('');

  // Group items by category when viewing "all"
  const groupedSections =
    selectedCategory === 'all' && !q
      ? categories
          .map((cat) => {
            const catItems = filtered.filter((i) => i.category_id === cat.id);
            if (!catItems.length) return '';
            return `
              <div class="section-heading">
                <h2><span>${escapeHtml(cat.icon || '🍽️')}</span> ${escapeHtml(cat.name)}</h2>
                <small>${catItems.length} ${catItems.length === 1 ? 'opción' : 'opciones'}</small>
              </div>
              <div class="menu-grid">
                ${catItems.map((it) => renderDishCard(it, sym)).join('')}
              </div>
            `;
          })
          .join('')
      : `
        <div class="section-heading">
          <h2>${q ? `Resultados para "${escapeHtml(q)}"` : escapeHtml(categories.find((c) => c.id === selectedCategory)?.name || 'Menú')}</h2>
          <small>${filtered.length} ${filtered.length === 1 ? 'producto' : 'productos'}</small>
        </div>
        ${
          filtered.length
            ? `<div class="menu-grid">${filtered.map((it) => renderDishCard(it, sym)).join('')}</div>`
            : `<div class="empty-state">
                <div class="empty-ico">🔍</div>
                <h3>No encontramos ese platillo</h3>
                <p>Prueba otra búsqueda o cambia de categoría.</p>
              </div>`
        }
      `;

  container.innerHTML = `
    <section class="hero-card">
      <img src="./assets/reales/puesto-noche.jpg" alt="Los Jochos del Rincón" class="hero-img" />
      <div class="hero-overlay">
        <span class="hero-chip">${isOpenNow(settings) ? '🟢🔥 Plancha encendida' : '⚫ Plancha apagada · Cerrado por ahora'}</span>
        <h1 class="hero-title">${escapeHtml(settings.businessName)}</h1>
        <p class="hero-sub">${escapeHtml(settings.tagline)}</p>
        <div class="hero-meta-row">
          <span>⏱️ ~${settings.estimatedPrepMinutes || 15} min</span>
          <span>🛵 Envío ${formatMoney(settings.deliveryFee || 0, sym)}</span>
          <span>🕒 ${escapeHtml(settings.schedule || 'Hoy abierto')}</span>
        </div>
      </div>
    </section>

    <div class="menu-controls">
      <div class="search-wrap">
        <span class="search-ico">🔎</span>
        <input
          type="search"
          id="menuSearch"
          class="search-input"
          placeholder="Buscar jocho, smash, papas..."
          value="${escapeHtml(searchQuery)}"
        />
      </div>
      <button class="btn btn-dark btn-sm" id="btnQuickSync" title="Sincronizar catálogo desde Loyverse">
        🔄
      </button>
    </div>

    <div class="cat-strip" id="catStrip">${catChips}</div>

    ${groupedSections}
  `;

  // Bind search
  const searchInput = container.querySelector('#menuSearch');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderMenuView(container, ctx);
      const nextInput = container.querySelector('#menuSearch');
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange(searchQuery.length, searchQuery.length);
      }
    });
  }

  // Bind quick catalog sync
  container.querySelector('#btnQuickSync')?.addEventListener('click', () => {
    actions.syncCatalog();
  });

  // Bind categories
  container.querySelectorAll('.cat-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedCategory = btn.dataset.cat;
      renderMenuView(container, ctx);
    });
  });

  // Bind item cards
  container.querySelectorAll('.dish-card').forEach((card) => {
    card.addEventListener('click', (e) => {
      const id = card.dataset.itemId;
      const item = items.find((i) => i.id === id);
      if (!item || !item.available) return;

      // Quick add on '+' button only if single variant & no modifiers
      if (
        e.target.closest('.btn-add-mini') &&
        item.variants.length === 1 &&
        (!item.modifier_ids || item.modifier_ids.length === 0)
      ) {
        e.stopPropagation();
        actions.addToCart({
          item_id: item.id,
          variant_id: item.variants[0].variant_id,
          item_name: item.item_name,
          variant_name: item.variants[0].name,
          sku: item.variants[0].sku || '',
          unit_price: item.variants[0].price,
          quantity: 1,
          modifiers: [],
          note: ''
        });
        return;
      }
      openItemModal(item, modifiers, sym, actions.addToCart, actions.openModal, actions.closeModal);
    });
  });
}

function renderDishCard(item, sym) {
  const prices = (item.variants || []).map((v) => Number(v.price || 0));
  const minPrice = prices.length ? Math.min(...prices) : 0;
  const hasMultiple = prices.length > 1 && Math.max(...prices) !== minPrice;
  const imgSrc = item.image_url || item.fallback_image || '';

  return `
    <article class="dish-card ${item.available ? '' : 'unavailable'}" data-item-id="${escapeHtml(item.id)}">
      <div class="dish-thumb-wrap">
        <img
          src="${escapeHtml(imgSrc)}"
          alt="${escapeHtml(item.item_name)}"
          class="dish-thumb"
          loading="lazy"
          onerror="this.onerror=null;this.src='${escapeHtml(item.fallback_image || '')}'"
        />
        ${item.badge ? `<span class="dish-badge">${escapeHtml(item.badge)}</span>` : ''}
      </div>
      <div class="dish-body">
        <div>
          <h3 class="dish-name">${escapeHtml(item.item_name)}</h3>
          <p class="dish-desc">${escapeHtml(item.description || 'Preparado al momento con ingredientes frescos.')}</p>
        </div>
        <div class="dish-foot">
          <div class="dish-price">
            ${hasMultiple ? '<small>desde</small>' : ''}${formatMoney(minPrice, sym)}
          </div>
          <button class="btn-add-mini" aria-label="Agregar ${escapeHtml(item.item_name)}">
            ${item.available ? '+' : '×'}
          </button>
        </div>
      </div>
    </article>
  `;
}

function openItemModal(item, allModifiers, sym, onAdd, openModal, closeModal) {
  let selectedVariantIdx = 0;
  const selectedModMap = new Map(); // option_id -> { modifier_option_id, name, price }
  let qty = 1;
  let note = '';

  const itemModifiers = (item.modifier_ids || [])
    .map((mid) => allModifiers.find((m) => m.id === mid))
    .filter(Boolean);

  function computeTotal() {
    const v = item.variants[selectedVariantIdx] || item.variants[0];
    const modsSum = [...selectedModMap.values()].reduce((acc, m) => acc + Number(m.price || 0), 0);
    return (Number(v.price || 0) + modsSum) * qty;
  }

  function render() {
    const variantHtml =
      item.variants.length > 1
        ? `
          <div class="mod-group">
            <div class="mod-group-title">Elige presentación</div>
            ${item.variants
              .map(
                (v, idx) => `
                  <div class="option-row radio ${idx === selectedVariantIdx ? 'selected' : ''}" data-variant-idx="${idx}">
                    <div class="option-row-left">
                      <span class="option-check">${idx === selectedVariantIdx ? '✓' : ''}</span>
                      <span>${escapeHtml(v.name)}</span>
                    </div>
                    <strong>${formatMoney(v.price, sym)}</strong>
                  </div>`
              )
              .join('')}
          </div>`
        : '';

    const modifiersHtml = itemModifiers
      .map(
        (group) => `
          <div class="mod-group">
            <div class="mod-group-title">${escapeHtml(group.name)}</div>
            ${(group.modifier_options || [])
              .map((opt) => {
                const isSel = selectedModMap.has(opt.id);
                return `
                  <div class="option-row ${isSel ? 'selected' : ''}" data-mod-id="${escapeHtml(opt.id)}" data-mod-name="${escapeHtml(opt.name)}" data-mod-price="${Number(opt.price || 0)}">
                    <div class="option-row-left">
                      <span class="option-check">${isSel ? '✓' : ''}</span>
                      <span>${escapeHtml(opt.name)}</span>
                    </div>
                    <span>${Number(opt.price) > 0 ? `+${formatMoney(opt.price, sym)}` : 'Gratis'}</span>
                  </div>`;
              })
              .join('')}
          </div>`
      )
      .join('');

    const html = `
      <div class="modal-grabber"></div>
      <div class="modal-hero">
        <img
          src="${escapeHtml(item.image_url || item.fallback_image || '')}"
          alt="${escapeHtml(item.item_name)}"
          onerror="this.onerror=null;this.src='${escapeHtml(item.fallback_image || '')}'"
        />
        <button class="modal-close" id="mClose" aria-label="Cerrar">✕</button>
      </div>
      <div class="modal-body">
        <h2 style="margin:0;font-family:var(--font-display);font-size:1.38rem">${escapeHtml(item.item_name)}</h2>
        <p style="margin:6px 0 8px;color:var(--text-dim);font-size:0.86rem">${escapeHtml(item.description || '')}</p>
        ${variantHtml}
        ${modifiersHtml}
        <div class="field" style="margin-top:12px">
          <label for="itemNote">Instrucciones especiales para cocina</label>
          <textarea id="itemNote" placeholder="Ej. bien dorado, salsas aparte, sin picante...">${escapeHtml(note)}</textarea>
        </div>
      </div>
      <div class="modal-footer-sticky">
        <div class="qty-control">
          <button type="button" id="mQtyMinus">−</button>
          <span id="mQtyVal">${qty}</span>
          <button type="button" id="mQtyPlus">+</button>
        </div>
        <button type="button" class="btn btn-primary" style="flex:1" id="mAddBtn">
          Agregar · ${formatMoney(computeTotal(), sym)}
        </button>
      </div>
    `;

    const sheet = openModal(html);

    sheet.querySelector('#mClose')?.addEventListener('click', closeModal);

    sheet.querySelectorAll('[data-variant-idx]').forEach((row) => {
      row.addEventListener('click', () => {
        selectedVariantIdx = Number(row.dataset.variantIdx);
        render();
      });
    });

    sheet.querySelectorAll('[data-mod-id]').forEach((row) => {
      row.addEventListener('click', () => {
        const id = row.dataset.modId;
        if (selectedModMap.has(id)) {
          selectedModMap.delete(id);
        } else {
          selectedModMap.set(id, {
            modifier_option_id: id,
            name: row.dataset.modName,
            price: Number(row.dataset.modPrice || 0)
          });
        }
        render();
      });
    });

    const noteEl = sheet.querySelector('#itemNote');
    noteEl?.addEventListener('input', (e) => {
      note = e.target.value;
    });

    sheet.querySelector('#mQtyMinus')?.addEventListener('click', () => {
      if (qty > 1) {
        qty -= 1;
        render();
      }
    });
    sheet.querySelector('#mQtyPlus')?.addEventListener('click', () => {
      if (qty < 30) {
        qty += 1;
        render();
      }
    });

    sheet.querySelector('#mAddBtn')?.addEventListener('click', () => {
      const v = item.variants[selectedVariantIdx] || item.variants[0];
      onAdd({
        item_id: item.id,
        variant_id: v.variant_id,
        item_name: item.item_name,
        variant_name: v.name,
        sku: v.sku || '',
        unit_price: Number(v.price || 0),
        quantity: qty,
        modifiers: [...selectedModMap.values()],
        note: note.trim()
      });
      closeModal();
    });
  }

  render();
}
