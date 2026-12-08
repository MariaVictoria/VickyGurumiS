/* ==========================================================================
   Vicky GurumiS — Accesorios para Mascotas
   Catálogo, precios, packs, fotos y stock 100% dinámicos desde Google Sheets
   ========================================================================== */
(function () {
  'use strict';

  const CONFIG = {
    WHATSAPP_NUMBER: '5493512182548',
    APPS_SCRIPT_WEBHOOK_URL: 'https://script.google.com/macros/s/AKfycbwzAdBw4So-kSncXfNlMBEcXie7hCNIReiDzltiZQeSd-xPmz43D3preihaV6HGJpJD/exec',
  };

  const LIMITES = {
    MAX_PER_ITEM: 50,
    MAX_TOTAL_ORDER: 100,
    COOLDOWN_SECONDS: 60,
  };

  const SVG_KNOWN = {
    P: 'assets/img/pequeno.svg',
    M: 'assets/img/mediano.svg',
    G: 'assets/img/grande.svg',
    GG: 'assets/img/gigante.svg',
    pelotaChica: 'assets/img/pelota-chica.svg',
    pelotaGrande: 'assets/img/pelota-grande.svg',
  };

  const PLACEHOLDER_SVG_URI =
    'data:image/svg+xml;charset=UTF-8,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 220">' +
        '<rect width="320" height="220" rx="18" fill="#e4fff9"/>' +
        '<circle cx="160" cy="96" r="38" fill="#12A37A" opacity="0.18"/>' +
        '<text x="160" y="106" text-anchor="middle" font-size="34">🐾</text>' +
        '<text x="160" y="156" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#1F6F5B">Imagen ilustrativa</text>' +
      '</svg>'
    );

  let catalogo = [];
  let catalogoByCode = {};
  let packs = [];
  const cantidades = {};
  let packSeleccionado = '';
  let desafioHumano = { a: 3, b: 4, expected: 7 };
  let ultimoResumenMascotas = '';

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatARS(valor) {
    return '$' + Math.round(Number(valor) || 0).toLocaleString('es-AR');
  }

  function imgSlug(codigo) {
    const map = {
      P: 'pequeno',
      M: 'mediano',
      G: 'grande',
      GG: 'gigante',
      pelotaChica: 'pelota-chica',
      pelotaGrande: 'pelota-grande',
    };
    if (map[codigo]) return map[codigo];
    return String(codigo || 'producto').toLowerCase().replace(/[^a-z0-9_-]/g, '-');
  }

  function getFallbackImg(codigo) {
    return SVG_KNOWN[codigo] || PLACEHOLDER_SVG_URI;
  }

  function getPrimaryImg(item) {
    const foto = String(item.fotoUrl || '').trim();
    if (foto && (/^(https?:|img\/|assets\/)/i).test(foto)) {
      return foto;
    }
    return `img/mascotas/${imgSlug(item.codigo)}.jpg`;
  }

  function buildWhatsAppUrl(texto) {
    const encoded = encodeURIComponent(texto);
    const cleanNumber = (CONFIG.WHATSAPP_NUMBER || '').replace(/\D/g, '');
    return cleanNumber
      ? `https://wa.me/${cleanNumber}?text=${encoded}`
      : `https://api.whatsapp.com/send?text=${encoded}`;
  }

  function mostrarErrorFormulario(msg) {
    const errEl = document.getElementById('formSecurityMsg');
    if (!errEl) return;
    errEl.textContent = msg;
    errEl.hidden = false;
  }

  function limpiarErrorFormulario() {
    const errEl = document.getElementById('formSecurityMsg');
    if (!errEl) return;
    errEl.textContent = '';
    errEl.hidden = true;
  }

  function generarDesafioHumano() {
    const a = Math.floor(Math.random() * 8) + 2;
    const b = Math.floor(Math.random() * 8) + 1;
    desafioHumano = { a, b, expected: a + b };
    const lbl = document.getElementById('humanCheckLabel');
    const inp = document.getElementById('humanCheck');
    if (lbl) lbl.textContent = `Verificación rápida: ¿cuánto es ${a} + ${b}? *`;
    if (inp) inp.value = '';
  }

  function maxPermitidoPara(codigo) {
    const item = catalogoByCode[codigo];
    if (!item || !item.activo) return 0;
    if (item.stock !== null && item.stock !== undefined) {
      return Math.min(LIMITES.MAX_PER_ITEM, Math.max(0, Number(item.stock) || 0));
    }
    return LIMITES.MAX_PER_ITEM;
  }

  function setLoading(activo) {
    const overlay = document.getElementById('loadingOverlay');
    const btnM = document.getElementById('submitBtn');
    if (overlay) overlay.hidden = !activo;
    if (btnM) {
      const totalItems = calcularTotales().totalItems;
      btnM.disabled = activo || totalItems === 0;
      btnM.textContent = activo ? 'Enviando pedido...' : 'Confirmar Pedido';
    }
  }

  function guardarRespaldoLocal(registro) {
    try {
      const key = 'vicky_gurumis_pedidos_local';
      const lista = JSON.parse(localStorage.getItem(key) || '[]');
      lista.push(Object.assign({ fechaLocal: new Date().toISOString() }, registro));
      localStorage.setItem(key, JSON.stringify(lista));
    } catch (_) {
      // Sin almacenamiento local disponible
    }
  }

  function obtenerTier(totalConDescuento) {
    if (totalConDescuento >= 20) return { pct: 30, key: 'off30' };
    if (totalConDescuento >= 10) return { pct: 15, key: 'off15' };
    return { pct: 0, key: 'base' };
  }

  function calcularTotales() {
    let totalConDescuento = 0;
    let totalSinDescuento = 0;

    catalogo.forEach((item) => {
      const c = Number(cantidades[item.codigo]) || 0;
      if (item.aplicaDescuento) totalConDescuento += c;
      else totalSinDescuento += c;
    });

    const tier = obtenerTier(totalConDescuento);
    let subtotalBase = 0;
    let subtotalFinal = 0;
    let montoSinDescuento = 0;
    let tieneProductosConDescuento = false;

    catalogo.forEach((item) => {
      if (item.aplicaDescuento) tieneProductosConDescuento = true;
      const c = Number(cantidades[item.codigo]) || 0;
      if (c <= 0) return;

      const unitBase = Number(item.base) || 0;
      const unitFinal = item.aplicaDescuento ? (Number(item[tier.key]) || unitBase) : unitBase;

      subtotalBase += c * unitBase;
      subtotalFinal += c * unitFinal;
      if (!item.aplicaDescuento) {
        montoSinDescuento += c * unitBase;
      }
    });

    return {
      totalConDescuento,
      totalSinDescuento,
      totalItems: totalConDescuento + totalSinDescuento,
      tier,
      tieneProductosConDescuento,
      ahorro: Math.max(0, subtotalBase - subtotalFinal),
      montoAdicional: montoSinDescuento,
      totalGeneral: subtotalFinal,
    };
  }

  function renderCatalogo() {
    const container = document.getElementById('catalogoDinamico');
    if (!container) return;

    if (!catalogo.length) {
      container.innerHTML = '';
      return;
    }

    const grupos = [];
    const grupoMap = {};
    catalogo.forEach((item) => {
      const cat = item.categoria || 'Catálogo';
      if (!grupoMap[cat]) {
        grupoMap[cat] = { nombre: cat, items: [] };
        grupos.push(grupoMap[cat]);
      }
      grupoMap[cat].items.push(item);
    });

    container.innerHTML = grupos
      .map((grupo) => {
        const cardsHtml = grupo.items
          .map((item) => {
            const code = item.codigo;
            const codeEsc = escapeHtml(code);
            const etqHtml = item.etiqueta
              ? `<span class="product-badge">${escapeHtml(item.etiqueta)}</span>`
              : '';
            const primarySrc = escapeHtml(getPrimaryImg(item));
            const fallbackSrc = escapeHtml(getFallbackImg(code));

            return `
              <article id="card-${codeEsc}" class="product-card" data-code="${codeEsc}">
                <div>
                  <figure class="product-figure">
                    <div class="product-thumb-wrap">
                      <img id="img-${codeEsc}"
                        src="${primarySrc}"
                        data-fallback="${fallbackSrc}"
                        alt="${escapeHtml(item.producto)} (imagen ilustrativa)"
                        class="product-thumb js-lightbox-img">
                    </div>
                    <figcaption class="img-footnote">* Foto, color y forma ilustrativos según stock. Se elige el tamaño.</figcaption>
                  </figure>
                  <div class="badge-row">
                    ${etqHtml}
                    <span id="stock-${codeEsc}" class="stock-pill" hidden></span>
                  </div>
                  <h3>${escapeHtml(item.producto)}</h3>
                  <p class="product-desc">${escapeHtml(item.descripcion || '')}</p>
                </div>
                <div>
                  <div class="price-row">
                    <span id="price-${codeEsc}" class="price-now">${formatARS(item.base)}</span>
                    <span id="oldPrice-${codeEsc}" class="price-old" hidden>${formatARS(item.base)}</span>
                    <span id="hint-${codeEsc}" class="price-hint">x1 u.</span>
                  </div>
                  <div class="qty-stepper">
                    <button type="button" class="qty-btn qty-btn-minus js-qty-item"
                      data-code="${codeEsc}" data-delta="-1"
                      aria-label="Restar ${escapeHtml(item.producto)}">−</button>
                    <span id="val-${codeEsc}" class="qty-val">0</span>
                    <button type="button" class="qty-btn js-qty-item"
                      data-code="${codeEsc}" data-delta="1"
                      aria-label="Sumar ${escapeHtml(item.producto)}">+</button>
                  </div>
                </div>
              </article>
            `;
          })
          .join('');

        return `
          <section class="section-mascotas catalog-category-block">
            <h2>${escapeHtml(grupo.nombre)}</h2>
            <p class="section-lead">Hacé clic en cualquier imagen para verla ampliada y sumá las unidades que quieras.</p>
            <div class="catalog-grid">${cardsHtml}</div>
          </section>
        `;
      })
      .join('');

    container.querySelectorAll('img[data-fallback]').forEach((imgEl) => {
      imgEl.addEventListener('error', function onImgErr() {
        const fb = imgEl.getAttribute('data-fallback');
        if (fb && imgEl.src !== fb) {
          imgEl.src = fb;
        }
      }, { once: true });
    });
  }

  function calcularPrecioPack(pack) {
    if (pack.precioFijo && pack.precioFijo > 0) return pack.precioFijo;
    let suma = 0;
    Object.keys(pack.items || {}).forEach((code) => {
      const item = catalogoByCode[code];
      const cant = Number(pack.items[code]) || 0;
      if (item && cant > 0) {
        const unit = item.aplicaDescuento ? item.off30 : item.base;
        suma += cant * unit;
      }
    });
    return suma;
  }

  function renderPacks() {
    const section = document.getElementById('packsSection');
    const grid = document.getElementById('packsDinamicos');
    if (!section || !grid) return;

    if (!packs.length) {
      section.hidden = true;
      grid.innerHTML = '';
      return;
    }

    section.hidden = false;
    grid.innerHTML = packs
      .map((pack) => {
        const codeEsc = escapeHtml(pack.codigo);
        const totalPack = calcularPrecioPack(pack);
        const sinStock = Object.keys(pack.items || {}).some((c) => maxPermitidoPara(c) === 0);
        const etqHtml = pack.etiqueta
          ? `<span class="pack-pill">${escapeHtml(pack.etiqueta)}</span>`
          : '';

        return `
          <article class="pack-card">
            <div>
              <div class="pack-head">
                <h3>${escapeHtml(pack.titulo)}</h3>
                ${etqHtml}
              </div>
              <p class="pack-detail">${escapeHtml(pack.descripcion || '')}</p>
            </div>
            <div class="pack-footer">
              <span class="pack-price">${formatARS(totalPack)}</span>
              <button type="button" class="btn-pack js-apply-pack"
                data-pack-code="${codeEsc}" ${sinStock ? 'disabled' : ''}>
                ${sinStock ? 'Sin stock suficiente' : 'Cargar Pack'}
              </button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function actualizarStockCard(item) {
    const code = item.codigo;
    const stockEl = document.getElementById('stock-' + code);
    const cardEl = document.getElementById('card-' + code);
    const s = item.stock;
    const activo = item.activo !== false;

    if (stockEl) {
      stockEl.classList.remove('is-low', 'is-out');
      if (!activo || s === 0) {
        stockEl.textContent = 'Sin stock';
        stockEl.classList.add('is-out');
        stockEl.hidden = false;
      } else if (s !== null && s !== undefined) {
        if (s <= 5) {
          stockEl.textContent = `¡Últimas ${s} u.!`;
          stockEl.classList.add('is-low');
        } else {
          stockEl.textContent = `Stock: ${s} u.`;
        }
        stockEl.hidden = false;
      } else {
        stockEl.textContent = '';
        stockEl.hidden = true;
      }
    }
    if (cardEl) {
      cardEl.classList.toggle('is-out-of-stock', !activo || s === 0);
    }
  }

  function actualizarUI() {
    const info = calcularTotales();
    const { totalConDescuento, totalItems, tier, tieneProductosConDescuento, ahorro, totalGeneral } = info;
    const topeAlcanzado = totalItems >= LIMITES.MAX_TOTAL_ORDER;

    catalogo.forEach((item) => {
      const k = item.codigo;
      const c = Number(cantidades[k]) || 0;
      const valEl = document.getElementById('val-' + k);
      const cardEl = document.getElementById('card-' + k);
      const priceEl = document.getElementById('price-' + k);
      const oldEl = document.getElementById('oldPrice-' + k);
      const hintEl = document.getElementById('hint-' + k);

      const unitPrice = item.aplicaDescuento ? item[tier.key] : item.base;
      if (valEl) valEl.textContent = String(c);
      if (cardEl) cardEl.classList.toggle('product-has-qty', c > 0);
      if (priceEl) priceEl.textContent = formatARS(unitPrice);
      if (oldEl) {
        oldEl.textContent = formatARS(item.base);
        oldEl.hidden = !item.aplicaDescuento || tier.pct === 0;
      }
      if (hintEl) {
        hintEl.hidden = !item.aplicaDescuento;
        hintEl.textContent = tier.pct > 0 ? `${tier.pct}% OFF` : 'x1 u.';
      }
      actualizarStockCard(item);

      const maxK = maxPermitidoPara(k);
      const minusBtn = document.querySelector(`.js-qty-item[data-code="${CSS.escape(k)}"][data-delta="-1"]`);
      const plusBtn = document.querySelector(`.js-qty-item[data-code="${CSS.escape(k)}"][data-delta="1"]`);
      if (minusBtn) minusBtn.disabled = c <= 0;
      if (plusBtn) plusBtn.disabled = c >= maxK || topeAlcanzado;
    });

    const savingsBox = document.getElementById('savingsBox');
    const hintEl = document.getElementById('savingsHintText');
    const badgeEl = document.getElementById('discountBadge');
    const progressEl = document.getElementById('savingsProgress');

    if (savingsBox) savingsBox.hidden = !tieneProductosConDescuento;
    if (tieneProductosConDescuento && hintEl && badgeEl && progressEl) {
      const pctBar = Math.min(100, Math.round((totalConDescuento / 20) * 100));
      progressEl.style.width = `${pctBar}%`;

      if (totalConDescuento >= 20) {
        hintEl.textContent = '🔥 ¡Desbloqueaste el máximo descuento (30% OFF)!';
        badgeEl.textContent = '30% OFF';
        badgeEl.classList.add('is-max');
      } else if (totalConDescuento >= 10) {
        hintEl.textContent = `🎉 Tenés 15% OFF. ¡Sumá ${20 - totalConDescuento} más y bajás al 30% OFF!`;
        badgeEl.textContent = '15% OFF';
        badgeEl.classList.remove('is-max');
      } else if (totalConDescuento > 0) {
        hintEl.textContent = `Sumá ${10 - totalConDescuento} u. más para activar 15% OFF`;
        badgeEl.textContent = 'Precio unidad';
        badgeEl.classList.remove('is-max');
      } else {
        hintEl.textContent = 'Agregá productos para armar tu pedido';
        badgeEl.textContent = '0% OFF';
        badgeEl.classList.remove('is-max');
      }
    }

    const totalUnitsEl = document.getElementById('totalUnits');
    const savedEl = document.getElementById('savedAmountText');
    const totalPriceEl = document.getElementById('totalPrice');
    const submitBtn = document.getElementById('submitBtn');

    if (totalUnitsEl) totalUnitsEl.textContent = String(totalItems);
    if (savedEl) {
      savedEl.textContent = ahorro > 0 ? `✨ Estás ahorrando ${formatARS(ahorro)} en este pedido` : '';
    }
    if (totalPriceEl) totalPriceEl.textContent = formatARS(totalGeneral);
    if (submitBtn) submitBtn.disabled = totalItems === 0;
  }

  function applyPackByCode(packCode) {
    limpiarErrorFormulario();
    const pack = packs.find((p) => p.codigo === packCode);
    if (!pack) return;

    packSeleccionado = pack.titulo;
    Object.keys(cantidades).forEach((k) => {
      cantidades[k] = 0;
    });

    let limitado = false;
    let totalAcumulado = 0;
    Object.keys(pack.items || {}).forEach((code) => {
      const req = Number(pack.items[code]) || 0;
      const maxK = maxPermitidoPara(code);
      const cupoRestante = Math.max(0, LIMITES.MAX_TOTAL_ORDER - totalAcumulado);
      const aplicado = Math.min(req, maxK, cupoRestante);
      if (aplicado < req) limitado = true;
      cantidades[code] = aplicado;
      totalAcumulado += aplicado;
    });

    actualizarUI();
    if (limitado) {
      mostrarErrorFormulario('Ajustamos el pack según el stock disponible en este momento.');
    }
    const orderForm = document.getElementById('orderForm');
    if (orderForm) orderForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function encontrarPackCoincidente() {
    if (!packSeleccionado) return null;
    const packObj = packs.find((p) => p.titulo === packSeleccionado);
    if (!packObj) return null;
    const itemsPack = packObj.items || {};
    const clavesPack = Object.keys(itemsPack);
    if (!clavesPack.length) return null;
    const coincidePack = clavesPack.every((k) => (Number(cantidades[k]) || 0) === (Number(itemsPack[k]) || 0));
    const sinOtros = catalogo.every((it) => itemsPack[it.codigo] || (Number(cantidades[it.codigo]) || 0) === 0);
    return (coincidePack && sinOtros) ? packObj : null;
  }

  function describirModalidad(info) {
    const packCoincide = encontrarPackCoincidente();
    if (packCoincide) return packCoincide.titulo;
    if (info.tier.pct === 30) return 'Surtido 30% OFF (20+ u.)';
    if (info.tier.pct === 15) return 'Surtido 15% OFF (10-19 u.)';
    return 'Por unidad (1-9 u.)';
  }

  function construirResumenMascotas(payload, info, pedidoId) {
    const headId = pedidoId ? ` (${pedidoId})` : '';
    const lineas = [
      `🐾 *NUEVO PEDIDO — VICKY GURUMIS MASCOTAS${headId}*`,
      `• *Cliente:* ${payload.cliente}`,
      `• *Contacto:* ${payload.contacto}`,
      `• *Modalidad:* ${payload.tipoCombo}`,
    ];

    catalogo.forEach((item) => {
      const c = Number(cantidades[item.codigo]) || 0;
      if (c > 0) {
        lineas.push(`• *${item.producto}:* ${c} u.`);
      }
    });

    if (payload.notaUsuario) {
      lineas.push(`• *Nota:* ${payload.notaUsuario}`);
    }
    if (info.ahorro > 0) {
      lineas.push(`• *Ahorro aplicado:* ${formatARS(info.ahorro)}`);
    }
    lineas.push(`• *Total estimado:* ${formatARS(info.totalGeneral)}`);
    lineas.push('• _Nota: Fotos, colores y formas ilustrativos según stock._');
    return lineas.join('\n');
  }

  function mostrarExitoMascotas(resumenTexto, titulo, bajada) {
    ultimoResumenMascotas = resumenTexto;
    const formEl = document.getElementById('orderForm');
    const successEl = document.getElementById('successScreen');
    const receiptEl = document.getElementById('orderReceipt');
    const titleEl = document.getElementById('successTitle');
    const leadEl = document.getElementById('successLead');
    const waBtn = document.getElementById('whatsappOrderBtn');

    if (titleEl && titulo) titleEl.textContent = titulo;
    if (leadEl && bajada) leadEl.textContent = bajada;
    if (receiptEl) receiptEl.textContent = resumenTexto;
    if (waBtn) waBtn.setAttribute('href', buildWhatsAppUrl(resumenTexto));
    if (formEl) formEl.hidden = true;
    if (successEl) {
      successEl.hidden = false;
      successEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  async function enviarBackend(payload) {
    guardarRespaldoLocal(payload);

    if (CONFIG.APPS_SCRIPT_WEBHOOK_URL) {
      const response = await fetch(CONFIG.APPS_SCRIPT_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
      });
      let data = null;
      try {
        data = await response.json();
      } catch (_) {
        data = null;
      }
      if (data && data.result === 'error') {
        const err = new Error(data.error || 'No se pudo registrar en Google Sheets.');
        err.isBusinessError = true;
        err.catalogo = data.catalogo || null;
        err.packs = data.packs || null;
        throw err;
      }
      if (!response.ok) {
        throw new Error('No se pudo registrar en Google Sheets.');
      }
      return Object.assign({ via: 'webhook' }, data || {});
    }

    return { via: 'static_only' };
  }

  function initLightbox() {
    const lightbox = document.getElementById('imgLightbox');
    const lbImg = document.getElementById('lightboxImg');
    const lbCap = document.getElementById('lightboxCaption');
    if (!lightbox || !lbImg) return;

    document.addEventListener('click', (e) => {
      const img = e.target.closest('.js-lightbox-img');
      if (!img) return;
      lbImg.src = img.getAttribute('src') || '';
      lbImg.alt = img.getAttribute('alt') || '';
      if (lbCap) lbCap.textContent = img.getAttribute('alt') || '';
      lightbox.hidden = false;
    });

    lightbox.addEventListener('click', () => {
      lightbox.hidden = true;
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !lightbox.hidden) {
        lightbox.hidden = true;
      }
    });
  }

  function wireCopy(btnId, getter) {
    const copyBtn = document.getElementById(btnId);
    if (!copyBtn) return;
    copyBtn.addEventListener('click', async () => {
      const txt = getter();
      if (!txt) return;
      try {
        await navigator.clipboard.writeText(txt.replace(/\*/g, '').replace(/_/g, ''));
        copyBtn.textContent = '✅ Resumen copiado';
        setTimeout(() => {
          copyBtn.textContent = '📋 Copiar resumen';
        }, 2000);
      } catch (_) {
        copyBtn.textContent = 'No se pudo copiar';
      }
    });
  }

  function wireEvents() {
    const catContainer = document.getElementById('catalogoDinamico');
    if (catContainer) {
      catContainer.addEventListener('click', (e) => {
        const btn = e.target.closest('.js-qty-item');
        if (!btn) return;
        const code = btn.getAttribute('data-code');
        const delta = Number(btn.getAttribute('data-delta') || 0);
        if (!code || !catalogoByCode[code]) return;

        limpiarErrorFormulario();
        const actual = Number(cantidades[code]) || 0;
        if (delta > 0) {
          const infoActual = calcularTotales();
          if (infoActual.totalItems >= LIMITES.MAX_TOTAL_ORDER) {
            mostrarErrorFormulario(`El máximo por pedido web es de ${LIMITES.MAX_TOTAL_ORDER} unidades. Para pedidos más grandes escribinos por WhatsApp.`);
            return;
          }
          const maxK = maxPermitidoPara(code);
          if (actual >= maxK) {
            mostrarErrorFormulario(maxK === 0 ? 'Sin stock disponible para este producto.' : `Máximo disponible para este producto: ${maxK} u.`);
            return;
          }
        }
        packSeleccionado = '';
        cantidades[code] = Math.max(0, Math.min(maxPermitidoPara(code), actual + delta));
        actualizarUI();
      });
    }

    const packsContainer = document.getElementById('packsDinamicos');
    if (packsContainer) {
      packsContainer.addEventListener('click', (e) => {
        const btn = e.target.closest('.js-apply-pack');
        if (!btn) return;
        const packCode = btn.getAttribute('data-pack-code');
        if (packCode) applyPackByCode(packCode);
      });
    }

    wireCopy('copyOrderBtn', () => ultimoResumenMascotas);

    const newOrderBtn = document.getElementById('newOrderBtn');
    if (newOrderBtn) {
      newOrderBtn.addEventListener('click', () => {
        packSeleccionado = '';
        Object.keys(cantidades).forEach((k) => {
          cantidades[k] = 0;
        });
        const form = document.getElementById('orderForm');
        const successEl = document.getElementById('successScreen');
        if (form) {
          form.reset();
          form.hidden = false;
        }
        if (successEl) successEl.hidden = true;
        limpiarErrorFormulario();
        generarDesafioHumano();
        actualizarUI();
      });
    }

    const orderForm = document.getElementById('orderForm');
    if (orderForm) {
      orderForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        limpiarErrorFormulario();

        const websiteHp = (document.getElementById('websiteHp')?.value || '').trim();
        if (websiteHp !== '') return;

        const info = calcularTotales();
        if (info.totalItems === 0) {
          mostrarErrorFormulario('Seleccioná al menos 1 producto para continuar.');
          return;
        }
        if (info.totalItems > LIMITES.MAX_TOTAL_ORDER) {
          mostrarErrorFormulario(`El máximo por pedido web es de ${LIMITES.MAX_TOTAL_ORDER} unidades. Para pedidos mayores escribinos por WhatsApp.`);
          return;
        }

        const excesoStock = catalogo.some((item) => (Number(cantidades[item.codigo]) || 0) > maxPermitidoPara(item.codigo));
        if (excesoStock) {
          mostrarErrorFormulario('Alguna cantidad supera el stock disponible actual. Revisá tu carrito.');
          return;
        }

        const cliente = (document.getElementById('cliente')?.value || '').trim();
        if (cliente.length < 3 || !(/[a-zA-ZáéíóúÁÉÍÓÚñÑ]{2,}/.test(cliente))) {
          mostrarErrorFormulario('Ingresá un nombre o tienda válido (al menos 3 letras).');
          return;
        }

        const contacto = (document.getElementById('contacto')?.value || '').trim();
        const digitosContacto = contacto.replace(/\D/g, '');
        const esEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contacto);
        const esTelefono = digitosContacto.length >= 8 && digitosContacto.length <= 15;
        if (!esEmail && !esTelefono) {
          mostrarErrorFormulario('Ingresá un WhatsApp (entre 8 y 15 dígitos) o un email válido.');
          return;
        }

        const respuestaHumana = Number(document.getElementById('humanCheck')?.value);
        if (respuestaHumana !== desafioHumano.expected) {
          mostrarErrorFormulario(`La verificación rápida es incorrecta: cuánto es ${desafioHumano.a} + ${desafioHumano.b}.`);
          const hc = document.getElementById('humanCheck');
          if (hc) hc.focus();
          return;
        }

        const confirmChk = document.getElementById('confirmRealOrder');
        if (confirmChk && !confirmChk.checked) {
          mostrarErrorFormulario('Marcá la casilla de confirmación antes de enviar tu pedido.');
          return;
        }

        try {
          const lastTs = Number(localStorage.getItem('vicky_last_order_ts') || '0');
          const diffSeg = Math.floor((Date.now() - lastTs) / 1000);
          if (lastTs > 0 && diffSeg < LIMITES.COOLDOWN_SECONDS) {
            mostrarErrorFormulario(`Esperá ${LIMITES.COOLDOWN_SECONDS - diffSeg} segundos antes de enviar otro pedido.`);
            return;
          }
        } catch (_) {
          // Sin localStorage
        }

        const itemsPedidos = [];
        catalogo.forEach((item) => {
          const c = Number(cantidades[item.codigo]) || 0;
          if (c > 0) itemsPedidos.push({ codigo: item.codigo, cantidad: c });
        });

        const otroTxt = (document.getElementById('otrosProductos')?.value || '').trim();
        const payload = {
          origen: 'mascotas_trapillo',
          cliente: cliente,
          contacto: contacto,
          tipoCombo: describirModalidad(info),
          items: itemsPedidos,
          cantP: Number(cantidades.P) || 0,
          cantM: Number(cantidades.M) || 0,
          cantG: Number(cantidades.G) || 0,
          cantGG: Number(cantidades.GG) || 0,
          adicionalesTexto: otroTxt ? `Nota: ${otroTxt}` : 'Ninguno',
          montoAdicional: info.montoAdicional,
          totalEstimado: info.totalGeneral,
          websiteHp: websiteHp,
        };

        setLoading(true);
        try {
          const resp = await enviarBackend(payload);
          setLoading(false);

          try {
            localStorage.setItem('vicky_last_order_ts', String(Date.now()));
          } catch (_) {
            // Sin localStorage
          }

          const resumen = construirResumenMascotas(
            Object.assign({}, payload, { notaUsuario: otroTxt }),
            info,
            resp.pedidoId
          );

          if (Array.isArray(resp.catalogo)) {
            aplicarCatalogo(resp.catalogo, resp.packs);
          }

          const detalleDb = [
            resp.fila ? `Registro #${resp.fila}` : '',
            resp.driveOk ? `Drive DB (${resp.driveFolder})` : '',
          ].filter(Boolean).join(' · ');

          mostrarExitoMascotas(
            resumen,
            '✅ ¡Pedido registrado con éxito!',
            `Tu pedido quedó guardado${detalleDb ? ` (${detalleDb})` : ''}. Envianos una copia por WhatsApp para coordinar la entrega.`
          );
        } catch (err) {
          setLoading(false);
          if (err && err.isBusinessError) {
            if (Array.isArray(err.catalogo)) {
              aplicarCatalogo(err.catalogo, err.packs);
            }
            mostrarErrorFormulario(err.message || 'No se pudo procesar el pedido. Revisá los datos e intentá de nuevo.');
            return;
          }
          const resumen = construirResumenMascotas(
            Object.assign({}, payload, { notaUsuario: otroTxt }),
            info,
            ''
          );
          alert('No se pudo registrar automáticamente (' + (err?.message || 'Error de conexión') + '). Igual podés enviarlo por WhatsApp.');
          mostrarExitoMascotas(
            resumen,
            '⚠️ Tu pedido está listo para WhatsApp',
            'Hubo un error de conexión al guardar en la planilla; envialo por WhatsApp para confirmarlo.'
          );
        }
      });
    }
  }

  function aplicarCatalogo(nuevoCatalogo, nuevosPacks) {
    catalogo = Array.isArray(nuevoCatalogo) ? nuevoCatalogo : [];
    catalogoByCode = {};
    catalogo.forEach((item) => {
      catalogoByCode[item.codigo] = item;
      const actual = Number(cantidades[item.codigo]) || 0;
      cantidades[item.codigo] = Math.min(actual, maxPermitidoPara(item.codigo));
    });
    if (Array.isArray(nuevosPacks)) {
      packs = nuevosPacks;
    }
    renderCatalogo();
    renderPacks();
    actualizarUI();
  }

  function mostrarEstadoCatalogo(tipo, mensaje) {
    const stateEl = document.getElementById('catalogoState');
    if (!stateEl) return;

    if (tipo === 'ok') {
      stateEl.hidden = true;
      stateEl.innerHTML = '';
      return;
    }

    stateEl.hidden = false;
    if (tipo === 'loading') {
      stateEl.innerHTML = `
        <div class="loading-spinner" aria-hidden="true"></div>
        <p class="catalog-state-msg">${escapeHtml(mensaje)}</p>
      `;
      return;
    }

    stateEl.innerHTML = `
      <p class="catalog-state-msg">${escapeHtml(mensaje)}</p>
      <div class="catalog-state-actions">
        <button type="button" id="retryCatalogBtn" class="btn btn-secondary">🔄 Reintentar</button>
        <a href="${buildWhatsAppUrl('Hola! Quiero consultar la lista de precios y stock actualizados 🐾')}"
          target="_blank" rel="noopener" class="btn">💬 Consultar por WhatsApp</a>
      </div>
    `;
    const retryBtn = document.getElementById('retryCatalogBtn');
    if (retryBtn) {
      retryBtn.addEventListener('click', () => cargarCatalogoDesdeSheet());
    }
  }

  async function fetchJsonConTimeout(url, timeoutMs) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        signal: controller ? controller.signal : undefined,
      });
      if (!res.ok) return null;
      return await res.json();
    } catch (_) {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function cargarCatalogoDesdeSheet() {
    mostrarEstadoCatalogo('loading', 'Cargando catálogo, precios y stock actualizados desde nuestra planilla...');

    // 1. Carga instantánea desde el archivo generado por el Panel Python (si existe en el sitio)
    let cargaLocalOk = false;
    const localFotoByCode = {};
    const versionMinuto = Math.floor(Date.now() / 60000);
    const localData = await fetchJsonConTimeout(`assets/data/catalogo.json?v=${versionMinuto}`, 4000);
    if (localData && localData.status === 'ok' && Array.isArray(localData.catalogo) && localData.catalogo.length > 0) {
      localData.catalogo.forEach((it) => {
        if (it && it.codigo && String(it.fotoUrl || '').trim()) {
          localFotoByCode[it.codigo] = String(it.fotoUrl).trim();
        }
      });
      mostrarEstadoCatalogo('ok', '');
      aplicarCatalogo(localData.catalogo, localData.packs || []);
      cargaLocalOk = true;
    }

    // 2. Actualización en vivo desde Google Sheets / Apps Script (máximo 8 segundos)
    const remoteData = await fetchJsonConTimeout(CONFIG.APPS_SCRIPT_WEBHOOK_URL + '?action=catalogo', 8000);
    if (remoteData && remoteData.status === 'ok' && Array.isArray(remoteData.catalogo)) {
      if (remoteData.catalogo.length > 0) {
        const mergedCatalogo = remoteData.catalogo.map((it) => {
          const fotoRemota = String(it.fotoUrl || '').trim();
          if (!fotoRemota && localFotoByCode[it.codigo]) {
            return Object.assign({}, it, { fotoUrl: localFotoByCode[it.codigo] });
          }
          return it;
        });
        mostrarEstadoCatalogo('ok', '');
        aplicarCatalogo(mergedCatalogo, remoteData.packs || []);
        return;
      }
      if (!cargaLocalOk) {
        aplicarCatalogo([], remoteData.packs || []);
        mostrarEstadoCatalogo(
          'error',
          'No hay productos activos cargados en la pestaña "Precios Web" del Excel en este momento.'
        );
        return;
      }
    }

    if (!cargaLocalOk) {
      mostrarEstadoCatalogo(
        'error',
        'No pudimos conectar con la lista de precios en vivo. Intentá reintentar o consultanos por WhatsApp.'
      );
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    initLightbox();
    wireEvents();
    generarDesafioHumano();
    actualizarUI();
    cargarCatalogoDesdeSheet();
  });
})();
