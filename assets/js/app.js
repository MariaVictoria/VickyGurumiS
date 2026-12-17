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
        '<rect width="320" height="220" rx="18" fill="#FCEEF1"/>' +
        '<circle cx="160" cy="96" r="38" fill="#E27387" opacity="0.22"/>' +
        '<text x="160" y="106" text-anchor="middle" font-size="34">🐾</text>' +
        '<text x="160" y="156" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#6B625B">Imagen ilustrativa</text>' +
      '</svg>'
    );

  let catalogo = [];
  let catalogoByCode = {};
  let catalogoByUid = {};
  let packs = [];
  let fotosClientes = [];
  let configTienda = { demoraDiasHabiles: 7, mensajeDemora: '', videoComunidadUrl: '' };
  let currentSort = 'az';
  let currentPackSort = 'recientes';
  let selectedProductCode = '';
  let viewAllModels = false;
  const stockCriticoConfirmados = {};
  let pendingStockAdd = null;
  let randomTargetUnits = 10;
  let pendingRandomPack = null;
  let rouletteTimer = null;
  const cantidades = {};
  const cantidadesVariantes = {};
  let packSeleccionado = '';
  let ultimoResumenMascotas = '';
  let packToastTimer = null;
  let sidebarOpen = false;
  let sidebarDismissedByUser = false;
  let lastCelebratedTierPct = 0;
  let confettiAnimId = null;
  let celebrationBannerTimer = null;
  let lastAliasPago = '';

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

  function optimizarUrlFoto(url) {
    // Fotos de Drive (lh3.googleusercontent.com/d/ID): pedirlas en alta resolución para zoom nítido
    if (/^https:\/\/lh3\.googleusercontent\.com\/d\/[^=?]+$/i.test(url)) {
      return url + '=w1200';
    }
    return url;
  }

  function getPrimaryImg(item) {
    const foto = String(item.fotoUrl || '').trim();
    if (foto && (/^(https?:|img\/|assets\/)/i).test(foto)) {
      return optimizarUrlFoto(foto);
    }
    return `assets/img/mascotas/${imgSlug(item.codigo)}.jpg`;
  }

  function buildWhatsAppUrl(texto) {
    const encoded = encodeURIComponent(texto);
    const cleanNumber = (CONFIG.WHATSAPP_NUMBER || '').replace(/\D/g, '');
    return cleanNumber
      ? `https://wa.me/${cleanNumber}?text=${encoded}`
      : `https://api.whatsapp.com/send?text=${encoded}`;
  }

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  function showPackToast(msg) {
    const el = document.getElementById('packToast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    if (packToastTimer) clearTimeout(packToastTimer);
    packToastTimer = setTimeout(() => {
      el.hidden = true;
    }, 3200);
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

  function normalizarClaveTamano(txt) {
    return String(txt || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  function esProductoNoEstandar(codNorm, nombreNorm, catNorm) {
    return (
      codNorm.indexOf('pelota') !== -1 ||
      nombreNorm.indexOf('pelota') !== -1 ||
      catNorm.indexOf('pelota') !== -1
    );
  }

  function clasificarTamanoEstandar(codigo, item) {
    const codNorm = normalizarClaveTamano(codigo);
    const etqNorm = normalizarClaveTamano(item && item.etiqueta ? item.etiqueta : '');
    const nombreNorm = normalizarClaveTamano(item && (item.producto || item.nombre) ? (item.producto || item.nombre) : '');
    const catNorm = normalizarClaveTamano(item && item.categoria ? item.categoria : '');

    if (esProductoNoEstandar(codNorm, nombreNorm, catNorm)) {
      return null;
    }

    if (/^(p|xs|s|chico|chica|pequeno|pequena|tamano[\s_-]*p|talle[\s_-]*p)$/.test(codNorm)) return 'P';
    if (/^(m|mediano|mediana|tamano[\s_-]*m|talle[\s_-]*m)$/.test(codNorm)) return 'M';
    if (/^(gg|xl|xxl|gigante|tamano[\s_-]*gg|talle[\s_-]*gg|tamano[\s_-]*xl)$/.test(codNorm)) return 'GG';
    if (/^(g|l|grande|tamano[\s_-]*g|talle[\s_-]*g|tamano[\s_-]*l)$/.test(codNorm)) return 'G';

    if (etqNorm) {
      if (/\b(gg|xxl|xl|gigante)\b/.test(etqNorm)) return 'GG';
      if (/\b(p|xs|pequeno|pequena|chico|chica)\b/.test(etqNorm) || /(?:tamano|talle)\s*p\b/.test(etqNorm)) return 'P';
      if (/\b(m|mediano|mediana)\b/.test(etqNorm) || /(?:tamano|talle)\s*m\b/.test(etqNorm)) return 'M';
      if (/\b(g|l|grande)\b/.test(etqNorm) || /(?:tamano|talle)\s*g\b/.test(etqNorm)) return 'G';
    }

    if (/^(gigante|tamano[\s_-]*gg|gg|xl|xxl)(?:\b|\s|\(|-|_)/.test(nombreNorm)) return 'GG';
    if (/^(pequeno|pequena|chico|chica|tamano[\s_-]*p|xs)(?:\b|\s|\(|-|_)/.test(nombreNorm)) return 'P';
    if (/^(mediano|mediana|tamano[\s_-]*m)(?:\b|\s|\(|-|_)/.test(nombreNorm)) return 'M';
    if (/^(grande|tamano[\s_-]*g)(?:\b|\s|\(|-|_)/.test(nombreNorm)) return 'G';

    return null;
  }

  function formatearNombreCompletoProducto(codigo, item) {
    const nombreRaw = String((item && (item.producto || item.nombre)) || codigo || '').trim();
    const catRaw = String((item && item.categoria) || '').trim();
    const etqRaw = String((item && item.etiqueta) || '').trim();
    const nombreNorm = normalizarClaveTamano(nombreRaw);
    const catNorm = normalizarClaveTamano(catRaw);
    const codNorm = normalizarClaveTamano(codigo);

    let baseNombre = nombreRaw || String(codigo || '');
    const esCatGenerica = !catNorm || /^(elegi|catalogo|productos|general)\b/.test(catNorm);
    if (!esCatGenerica && nombreNorm.indexOf(catNorm) === -1) {
      baseNombre = `${catRaw} — ${baseNombre}`;
    }

    const soloSubtituloTamano = /^(pequeno|pequena|chico|chica|mediano|mediana|grande|gigante)\b/.test(nombreNorm);
    const esCodSoloTamano = /^(p|m|g|gg|xs|s|l|xl|xxl)$/.test(codNorm);
    if (soloSubtituloTamano && codNorm && !esCodSoloTamano && nombreNorm.indexOf(codNorm) === -1) {
      const codLegible = String(codigo || '').replace(/[_-]+/g, ' ').trim();
      if (codLegible) {
        baseNombre = `${codLegible} — ${baseNombre}`;
      }
    } else if (etqRaw) {
      const etqNorm = normalizarClaveTamano(etqRaw);
      if (etqNorm && normalizarClaveTamano(baseNombre).indexOf(etqNorm) === -1) {
        baseNombre = `${baseNombre} [${etqRaw}]`;
      }
    }
    return baseNombre;
  }

  function maxPermitidoPara(codigo) {
    const item = catalogoByCode[codigo];
    if (!item || item.activo === false) return 0;
    return LIMITES.MAX_PER_ITEM;
  }

  function getFotoSlots(item) {
    if (!item) return [];
    const code = String(item.codigo || '').trim();
    if (Array.isArray(item.fotoSlots) && item.fotoSlots.length > 0) {
      const validSlots = item.fotoSlots
        .map((s, idx) => ({
          slot: Math.max(1, Math.floor(Number(s && s.slot) || (idx + 1))),
          id: String((s && s.id) || `${code}-${idx + 1}`),
          url: String((s && s.url) || '').trim(),
          isFallback: false,
        }))
        .filter((s) => s.url && /^(https?:|img\/|assets\/)/i.test(s.url))
        .map((s) => ({
          slot: s.slot,
          id: `${code}-${s.slot}`,
          url: optimizarUrlFoto(s.url),
          isFallback: false,
        }));
      if (validSlots.length > 0) return validSlots;
    }
    const rawFotos = Array.isArray(item.fotoUrls) && item.fotoUrls.length
      ? item.fotoUrls
      : [String(item.fotoUrl || '').trim()];
    const derived = rawFotos
      .map((f) => String(f || '').trim())
      .filter((f) => f && /^(https?:|img\/|assets\/)/i.test(f))
      .map((f, idx) => ({
        slot: idx + 1,
        id: `${code}-${idx + 1}`,
        url: optimizarUrlFoto(f),
        isFallback: false,
      }));
    if (derived.length > 0) return derived;
    return [{
      slot: 1,
      id: `${code}-1`,
      url: getPrimaryImg(item),
      isFallback: true,
    }];
  }

  function variantKey(code, slot) {
    return `${String(code || '').trim()}::${Math.max(0, Math.floor(Number(slot) || 0))}`;
  }

  function getCantidadVariante(code, slot) {
    return Number(cantidadesVariantes[variantKey(code, slot)]) || 0;
  }

  function syncCantidadesDesdeVariantes() {
    Object.keys(cantidades).forEach((k) => {
      cantidades[k] = 0;
    });
    Object.keys(cantidadesVariantes).forEach((k) => {
      const q = Number(cantidadesVariantes[k]) || 0;
      if (q <= 0) {
        delete cantidadesVariantes[k];
        return;
      }
      const sepIdx = k.lastIndexOf('::');
      const code = sepIdx !== -1 ? k.slice(0, sepIdx) : k;
      if (code) {
        cantidades[code] = (Number(cantidades[code]) || 0) + q;
      }
    });
  }

  function limpiarCarritoState() {
    Object.keys(cantidadesVariantes).forEach((k) => {
      delete cantidadesVariantes[k];
    });
    Object.keys(cantidades).forEach((k) => {
      cantidades[k] = 0;
    });
    Object.keys(stockCriticoConfirmados).forEach((k) => {
      delete stockCriticoConfirmados[k];
    });
  }

  function textoDemoraHabiles() {
    const dias = Math.max(7, Number(configTienda.demoraDiasHabiles) || 7);
    return dias <= 7 ? 'entre 5 a 7 días hábiles' : `${dias} días hábiles`;
  }

  function esItemSinStock(item) {
    if (!item) return false;
    if (item.stockCritico === true) return true;
    return item.stock !== null && item.stock !== undefined && Number(item.stock) <= 0;
  }

  function obtenerAlternativasEnStock(itemObjetivo, maxItems) {
    if (!itemObjetivo) return [];
    const limit = Math.max(1, Number(maxItems) || 4);
    const targetPrice = Number(itemObjetivo.base) || 0;
    const candidatas = catalogo.filter((it) => (
      it &&
      it.activo !== false &&
      it.codigo !== itemObjetivo.codigo &&
      !esItemSinStock(it) &&
      it.stock !== null &&
      it.stock !== undefined &&
      Number(it.stock) > 0 &&
      Number(it.base) > 0
    ));
    if (!candidatas.length) return [];

    const mismoPrecio = candidatas
      .filter((it) => Number(it.base) === targetPrice)
      .sort((a, b) => (Number(b.stock) || 0) - (Number(a.stock) || 0));
    const masBaratos = candidatas
      .filter((it) => Number(it.base) < targetPrice)
      .sort((a, b) => (targetPrice - Number(a.base)) - (targetPrice - Number(b.base)));
    const masCaros = candidatas
      .filter((it) => Number(it.base) > targetPrice)
      .sort((a, b) => (Number(a.base) - targetPrice) - (Number(b.base) - targetPrice));

    const elegidos = [];
    const usados = {};
    const agregar = (it) => {
      if (!it || usados[it.codigo] || elegidos.length >= limit) return;
      usados[it.codigo] = true;
      elegidos.push({
        item: it,
        diff: (Number(it.base) || 0) - targetPrice,
      });
    };

    mismoPrecio.slice(0, 2).forEach(agregar);
    if (masBaratos.length) agregar(masBaratos[0]);
    if (masCaros.length) agregar(masCaros[0]);

    const restantes = candidatas
      .slice()
      .sort((a, b) => {
        const da = Math.abs((Number(a.base) || 0) - targetPrice);
        const db = Math.abs((Number(b.base) || 0) - targetPrice);
        if (da !== db) return da - db;
        return (Number(b.stock) || 0) - (Number(a.stock) || 0);
      });
    restantes.forEach(agregar);

    return elegidos.sort((a, b) => {
      const da = Math.abs(a.diff);
      const db = Math.abs(b.diff);
      if (da !== db) return da - db;
      return (Number(a.item.base) || 0) - (Number(b.item.base) || 0);
    });
  }

  function cerrarModalStockCritico() {
    const modal = document.getElementById('stockCriticoModal');
    if (modal) {
      modal.classList.remove('is-open');
      modal.setAttribute('aria-hidden', 'true');
    }
    pendingStockAdd = null;
  }

  function abrirModalStockCritico(code, slot, delta) {
    const item = catalogoByCode[code];
    const modal = document.getElementById('stockCriticoModal');
    if (!item || !modal) {
      aplicarAjusteCantidadVariante(code, slot, delta);
      return;
    }

    const txtDemora = textoDemoraHabiles();
    const sinStockTotal = esItemSinStock(item);
    const hasStockNum = item.stock !== null && item.stock !== undefined;
    const stockNum = hasStockNum ? Math.max(0, Number(item.stock)) : 0;
    const slots = getFotoSlots(item);
    const slotMatch = slots.find((s) => s.slot === Number(slot)) || slots[0];
    const fotoSrc = escapeHtml((slotMatch && slotMatch.url) || getFallbackImg(code));
    const fallbackSrc = escapeHtml(getFallbackImg(code));

    const selBox = document.getElementById('stockCriticoSelected');
    if (selBox) {
      selBox.innerHTML = `
        <img src="${fotoSrc}" data-fallback="${fallbackSrc}" alt="${escapeHtml(item.producto)}" class="stock-alert-thumb">
        <div class="stock-alert-selected-info">
          <strong>${escapeHtml(item.producto)}</strong>
          <div class="stock-alert-selected-meta">
            <span>${formatARS(item.base)}</span>
            <span class="stock-alert-pill">${sinStockTotal ? 'Sin stock inmediato' : `Solo ${stockNum} en stock`}</span>
          </div>
        </div>
      `;
    }

    const msgBox = document.getElementById('stockCriticoMsg');
    if (msgBox) {
      if (sinStockTotal) {
        msgBox.innerHTML = `En este momento <strong>no hay stock inmediato</strong> de este modelo. Su preparación artesanal llevará <strong>${escapeHtml(txtDemora)} a partir de la imputación del pago</strong> (si está antes, ¡te avisamos!).`;
      } else {
        msgBox.innerHTML = `De este modelo quedan <strong>${stockNum} ${stockNum === 1 ? 'unidad' : 'unidades'} en stock inmediato</strong>. Al sumar más unidades, la preparación artesanal llevará <strong>${escapeHtml(txtDemora)} a partir de la imputación del pago</strong>.`;
      }
    }

    const recs = obtenerAlternativasEnStock(item, 4);
    const recsWrap = document.getElementById('stockCriticoRecsWrap');
    const recsGrid = document.getElementById('stockCriticoRecsGrid');
    if (recsWrap && recsGrid) {
      if (recs.length) {
        recsGrid.innerHTML = recs.map(({ item: rec, diff }) => {
          const recSlots = getFotoSlots(rec);
          const recThumb = escapeHtml(recSlots.length ? recSlots[0].url : getFallbackImg(rec.codigo));
          const recFb = escapeHtml(getFallbackImg(rec.codigo));
          const recUid = escapeHtml(rec._uid || rec.codigo);
          const badgeTxt = diff === 0
            ? 'Mismo precio · En stock'
            : (diff < 0
              ? `${formatARS(Math.abs(diff))} menos · En stock`
              : `+${formatARS(diff)} · En stock`);
          const badgeCls = diff === 0 ? 'stock-rec-badge is-same-price' : 'stock-rec-badge';
          return `
            <div class="stock-rec-card">
              <div class="stock-rec-top">
                <img src="${recThumb}" data-fallback="${recFb}" alt="${escapeHtml(rec.producto)}" class="stock-rec-thumb">
                <div class="stock-rec-info">
                  <span class="stock-rec-name">${escapeHtml(rec.producto)}</span>
                  <span class="stock-rec-price">${formatARS(rec.base)}</span>
                </div>
              </div>
              <span class="${badgeCls}">${escapeHtml(badgeTxt)}</span>
              <button type="button" class="stock-rec-btn js-pick-rec-product" data-rec-uid="${recUid}">
                Ver este modelo en stock →
              </button>
            </div>
          `;
        }).join('');
        recsWrap.hidden = false;
      } else {
        recsGrid.innerHTML = '';
        recsWrap.hidden = true;
      }
    }

    const confirmBtn = document.getElementById('stockCriticoConfirmBtn');
    if (confirmBtn) {
      confirmBtn.textContent = `⏳ Esperar ${txtDemora} y sumar igual`;
    }

    modal.querySelectorAll('img[data-fallback]').forEach((imgEl) => {
      imgEl.addEventListener('error', function onErrRec() {
        const fb = imgEl.getAttribute('data-fallback');
        if (fb && imgEl.src !== fb) imgEl.src = fb;
      }, { once: true });
    });

    pendingStockAdd = { code, slot: Number(slot) || 0, delta: Number(delta) || 1 };
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
  }

  function getVariantesActivas() {
    const lista = [];
    catalogo.forEach((item) => {
      const code = item.codigo;
      const slots = getFotoSlots(item);
      const slotsByNum = {};
      slots.forEach((s) => {
        slotsByNum[s.slot] = s;
      });
      const prefix = `${code}::`;
      const keys = Object.keys(cantidadesVariantes)
        .filter((k) => k.indexOf(prefix) === 0 && (Number(cantidadesVariantes[k]) || 0) > 0)
        .map((k) => ({
          key: k,
          slot: Math.max(0, Math.floor(Number(k.slice(prefix.length)) || 0)),
          qty: Number(cantidadesVariantes[k]) || 0,
        }))
        .sort((a, b) => a.slot - b.slot);

      keys.forEach((entry) => {
        const slotInfo = slotsByNum[entry.slot] || slots[0] || null;
        const modelo = entry.slot > 0 ? `${code}-${entry.slot}` : '';
        const fotoUrl = slotInfo ? slotInfo.url : getItemThumbUrl(item);
        lista.push({
          item: item,
          codigo: code,
          slot: entry.slot,
          modelo: modelo,
          fotoUrl: fotoUrl,
          cantidad: entry.qty,
        });
      });
    });
    return lista;
  }

  function setLoading(activo) {
    const overlay = document.getElementById('loadingOverlay');
    const btnM = document.getElementById('submitBtn');
    if (overlay) overlay.hidden = !activo;
    if (btnM) {
      const totalItems = calcularTotales().totalItems;
      btnM.disabled = activo || totalItems === 0;
    }
  }

  const LAST_CONFIRMED_ORDER_KEY = 'vg_ultimo_pedido_confirmado';
  const LAST_CONFIRMED_ORDER_TTL_MS = 24 * 60 * 60 * 1000;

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

  function guardarUltimoPedidoConfirmado(data) {
    try {
      const payload = Object.assign({ savedAt: Date.now() }, data || {});
      localStorage.setItem(LAST_CONFIRMED_ORDER_KEY, JSON.stringify(payload));
    } catch (_) {
      // Sin almacenamiento local disponible
    }
  }

  function leerUltimoPedidoConfirmado() {
    try {
      const raw = localStorage.getItem(LAST_CONFIRMED_ORDER_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.resumenTexto || !parsed.savedAt) {
        localStorage.removeItem(LAST_CONFIRMED_ORDER_KEY);
        return null;
      }
      if ((Date.now() - Number(parsed.savedAt)) > LAST_CONFIRMED_ORDER_TTL_MS) {
        localStorage.removeItem(LAST_CONFIRMED_ORDER_KEY);
        return null;
      }
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function actualizarBannerUltimoPedido() {
    const banner = document.getElementById('pendingOrderBanner');
    const codeEl = document.getElementById('pendingOrderCode');
    if (!banner) return;
    const ultimo = leerUltimoPedidoConfirmado();
    if (!ultimo) {
      banner.hidden = true;
      if (codeEl) codeEl.textContent = '';
      return;
    }
    if (codeEl) {
      codeEl.textContent = ultimo.pedidoId ? `#${ultimo.pedidoId}` : 'reciente';
    }
    banner.hidden = false;
  }

  function limpiarUltimoPedidoConfirmado() {
    try {
      localStorage.removeItem(LAST_CONFIRMED_ORDER_KEY);
    } catch (_) {
      // Sin almacenamiento local disponible
    }
    actualizarBannerUltimoPedido();
  }

  let escalasCargadasDesdeSheet = false;
  let tramosDescuento = [
    { min: 20, pct: 30, key: 'off30' },
    { min: 15, pct: 22, key: 'off22' },
    { min: 10, pct: 15, key: 'off15' },
    { min: 9, pct: 13, key: 'off13' },
    { min: 7, pct: 11, key: 'off11' },
    { min: 5, pct: 8, key: 'off8' },
    { min: 3, pct: 5, key: 'off5' },
  ];

  function obtenerTramoMaximo() {
    return tramosDescuento[0] || { min: 20, pct: 30, key: 'off30' };
  }

  function obtenerTramoMinimo() {
    return tramosDescuento[tramosDescuento.length - 1] || { min: 3, pct: 5, key: 'off5' };
  }

  function actualizarTextosPromos() {
    const topEl = document.getElementById('topPromoText');
    if (topEl) {
      topEl.textContent = '¡Super Descuentos automáticos! (desde 5% hasta 40% OFF en 20+ u.) y Premios Sorpresa en tu carrito en cada compra !!! ';
    }
  }

  function precioTramoItem(item, tier) {
    const unitBase = Number(item.base) || 0;
    if (!item.aplicaDescuento || !tier || tier.pct === 0) return unitBase;
    const explicit = Number(item[tier.key]);
    if (explicit > 0) return explicit;
    return Math.ceil(Math.round(unitBase * (100 - tier.pct)) / 10000) * 100;
  }

  function obtenerTier(totalConDescuento) {
    for (let i = 0; i < tramosDescuento.length; i++) {
      if (totalConDescuento >= tramosDescuento[i].min) {
        const prev = i > 0 ? tramosDescuento[i - 1] : null;
        return {
          min: tramosDescuento[i].min,
          pct: tramosDescuento[i].pct,
          key: tramosDescuento[i].key,
          nextMin: prev ? prev.min : null,
          nextPct: prev ? prev.pct : null,
        };
      }
    }
    const primero = obtenerTramoMinimo();
    return {
      min: 1,
      pct: 0,
      key: 'base',
      nextMin: primero.min,
      nextPct: primero.pct,
    };
  }

  function calcularTotales() {
    syncCantidadesDesdeVariantes();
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
    let montoAdicional = 0;
    let cantP = 0;
    let cantM = 0;
    let cantG = 0;
    let cantGG = 0;
    const adicionalesLista = [];
    const itemsConDemora = [];
    let tieneDemora = false;
    let tieneProductosConDescuento = false;
    const variantesActivas = getVariantesActivas();

    catalogo.forEach((item) => {
      if (item.aplicaDescuento) tieneProductosConDescuento = true;
      const c = Number(cantidades[item.codigo]) || 0;
      if (c <= 0) return;

      const unitBase = Number(item.base) || 0;
      const unitFinal = precioTramoItem(item, tier);
      const sub = c * unitFinal;

      subtotalBase += c * unitBase;
      subtotalFinal += sub;

      const nombreCompleto = formatearNombreCompletoProducto(item.codigo, item);
      const tamano = clasificarTamanoEstandar(item.codigo, item);
      if (tamano === 'P') cantP += c;
      else if (tamano === 'M') cantM += c;
      else if (tamano === 'G') cantG += c;
      else if (tamano === 'GG') cantGG += c;
      else {
        montoAdicional += sub;
      }

      const sinStockInmediato = item.stock === null || item.stock === undefined || c > Number(item.stock);
      if (sinStockInmediato) {
        tieneDemora = true;
        itemsConDemora.push(
          Number(item.stock) > 0
            ? `${nombreCompleto} (pedís ${c} u., hay ${Number(item.stock)} en stock)`
            : `${nombreCompleto} (a pedido)`
        );
      }
    });

    variantesActivas.forEach((v) => {
      const tamano = clasificarTamanoEstandar(v.codigo, v.item);
      if (!tamano) {
        const nombreCompleto = formatearNombreCompletoProducto(v.codigo, v.item);
        const modTag = v.slot > 0 ? ` [${v.modelo} · Foto ${v.slot}]` : '';
        adicionalesLista.push(`${v.cantidad}x ${nombreCompleto}${modTag}`);
      }
    });

    return {
      totalConDescuento,
      totalSinDescuento,
      totalItems: totalConDescuento + totalSinDescuento,
      tier,
      tieneProductosConDescuento,
      ahorro: Math.max(0, subtotalBase - subtotalFinal),
      cantP,
      cantM,
      cantG,
      cantGG,
      adicionalesLista,
      montoAdicional,
      tieneDemora,
      itemsConDemora,
      totalGeneral: subtotalFinal,
    };
  }

  function ordenarCatalogo(items) {
    const lista = items.slice();
    if (currentSort === 'precio_asc') {
      return lista.sort((a, b) => (Number(a.base) || 0) - (Number(b.base) || 0));
    }
    if (currentSort === 'precio_desc') {
      return lista.sort((a, b) => (Number(b.base) || 0) - (Number(a.base) || 0));
    }
    if (currentSort === 'mas_vendidos') {
      return lista.sort((a, b) => {
        const diff = (Number(b.vendidos) || 0) - (Number(a.vendidos) || 0);
        if (diff !== 0) return diff;
        return String(a.producto || '').localeCompare(String(b.producto || ''), 'es', { sensitivity: 'base' });
      });
    }
    if (currentSort === 'novedades') {
      return lista.sort((a, b) => {
        const fa = String(a.fechaAlta || '');
        const fb = String(b.fechaAlta || '');
        if (fa && fb && fa !== fb) return fb.localeCompare(fa);
        if (fa !== fb) return fb ? 1 : -1;
        return (Number(b.ordenOriginal) || 0) - (Number(a.ordenOriginal) || 0);
      });
    }
    return lista.sort((a, b) => {
      return String(a.producto || '').localeCompare(String(b.producto || ''), 'es', { sensitivity: 'base' });
    });
  }

  function renderQuickSwitchChips(items, activeUid) {
    return items.map((it) => {
      const c = it.codigo;
      const uid = it._uid || c;
      const uidEsc = escapeHtml(uid);
      const slots = getFotoSlots(it);
      const thumb = escapeHtml(slots.length ? slots[0].url : getFallbackImg(c));
      const fallback = escapeHtml(getFallbackImg(c));
      const isSelected = uid === activeUid;
      const qty = Number(cantidades[c]) || 0;
      const label = it.producto;

      return `
        <button type="button" class="size-quick-chip js-select-size${isSelected ? ' is-active' : ''}"
          data-select-code="${uidEsc}" aria-pressed="${isSelected ? 'true' : 'false'}">
          <img src="${thumb}" data-fallback="${fallback}" alt="${escapeHtml(it.producto)}" class="size-quick-thumb">
          <span>${escapeHtml(label)}</span>
          ${qty > 0 ? `<span class="size-quick-qty">${qty}</span>` : ''}
        </button>
      `;
    }).join('');
  }

  function syncViewAllButtonState() {
    const btn = document.getElementById('viewAllModelsBtn');
    if (!btn) return;
    btn.classList.toggle('is-active', viewAllModels);
    btn.setAttribute('aria-pressed', viewAllModels ? 'true' : 'false');
  }

  function renderModelCard(item, slotObj) {
    const code = item.codigo;
    const codeEsc = escapeHtml(code);
    const fallback = escapeHtml(getFallbackImg(code));
    const slotNum = slotObj.slot;
    const qtyVar = getCantidadVariante(code, slotNum);
    return `
      <article class="model-card${qtyVar > 0 ? ' product-has-qty' : ''}" data-code="${codeEsc}" data-slot="${slotNum}">
        <div class="model-img-wrap">
          <img src="${escapeHtml(slotObj.url)}"
            data-fallback="${fallback}"
            data-code="${codeEsc}"
            data-slot="${slotNum}"
            alt="${escapeHtml(item.producto)}"
            class="model-thumb js-lightbox-img">
        </div>
        <div class="model-card-body">
          <div class="model-card-meta">
            <span class="model-card-label"><strong>${escapeHtml(item.producto)}</strong></span>
            <div class="price-group">
              <span class="price-value js-model-price" data-code="${codeEsc}">${formatARS(item.base)}</span>
              <span class="price-old js-model-old-price" data-code="${codeEsc}" hidden>${formatARS(item.base)}</span>
            </div>
          </div>
          <p class="img-footnote img-footnote-card">* Foto ilustrativa · Los colores pueden variar.</p>
          <div class="qty-controls model-qty-controls">
            <button type="button" class="qty-btn js-qty-variant"
              data-code="${codeEsc}" data-slot="${slotNum}" data-delta="-1"
              aria-label="Restar Modelo ${escapeHtml(slotObj.id)}">−</button>
            <span id="val-var-${codeEsc}-${slotNum}" class="qty-val">${qtyVar}</span>
            <button type="button" class="qty-btn js-qty-variant"
              data-code="${codeEsc}" data-slot="${slotNum}" data-delta="1"
              aria-label="Sumar Modelo ${escapeHtml(slotObj.id)}">+</button>
          </div>
        </div>
      </article>
    `;
  }

  function renderCatalogo() {
    const container = document.getElementById('catalogoDinamico');
    const filtersBar = document.getElementById('catalogFilters');
    if (!container) return;

    const disponibles = catalogo.filter(
      (item) => item && item.activo !== false
    );

    if (!disponibles.length) {
      container.innerHTML = '<p class="community-empty">No hay productos disponibles en este momento.</p>';
      if (filtersBar) filtersBar.hidden = true;
      return;
    }

    if (filtersBar) filtersBar.hidden = false;
    syncViewAllButtonState();
    const items = ordenarCatalogo(disponibles);
    if (selectedProductCode && !items.some((it) => (it._uid || it.codigo) === selectedProductCode)) {
      selectedProductCode = '';
    }
    const nombreSeccion = items[0].categoria || 'Catálogo';

    if (viewAllModels) {
      let totalModelos = 0;
      const allModelCardsHtml = items.map((item) => {
        const slots = getFotoSlots(item);
        totalModelos += slots.length;
        return slots.map((slotObj) => renderModelCard(item, slotObj)).join('');
      }).join('');
      const quickChipsHtml = renderQuickSwitchChips(items, '');

      container.innerHTML = `
        <section id="selectedModelsPanel" class="models-panel models-panel-all" aria-live="polite">
          <div class="models-panel-head">
            <div class="models-panel-nav-top">
              <button type="button" class="btn-back-sizes js-back-sizes">← Ver agrupados por tamaño</button>
            </div>
            <div class="models-panel-title-wrap">
              <div class="models-panel-title-row">
                <h3>Todos los modelos · ${totalModelos} ${totalModelos === 1 ? 'modelo' : 'modelos'}</h3>
              </div>
              <p class="img-footnote">* Fotos ilustrativas: los colores pueden variar según disponibilidad. Tocá una foto para ampliarla o sumá unidades directo con <strong>+</strong>.</p>
            </div>
            <div class="size-quick-wrap">
              <span class="size-quick-label">Filtrar por un tamaño:</span>
              <div class="size-quick-bar">${quickChipsHtml}</div>
            </div>
          </div>
          <div class="models-grid">${allModelCardsHtml}</div>
          <div class="models-panel-bottom-nav">
            <div class="models-panel-bottom-head">
              <span class="size-quick-label">¿Querés filtrar por un tamaño?</span>
              <button type="button" class="btn-back-sizes js-back-sizes">← Ver agrupados por tamaño</button>
            </div>
            <div class="size-quick-bar">${quickChipsHtml}</div>
          </div>
        </section>
      `;
    } else if (!selectedProductCode) {
      const sizeCardsHtml = items.map((item) => {
        const code = item.codigo;
        const uid = item._uid || code;
        const uidEsc = escapeHtml(uid);
        const slots = getFotoSlots(item);
        const thumbSrc = escapeHtml(slots.length ? slots[0].url : getFallbackImg(code));
        const fallbackSrc = escapeHtml(getFallbackImg(code));
        const qtyTotal = Number(cantidades[code]) || 0;

        return `
          <article id="card-${uidEsc}" class="size-selector-card js-select-size${qtyTotal > 0 ? ' has-cart-qty' : ''}"
            data-select-code="${uidEsc}" role="button" tabindex="0">
            <div class="size-card-img-wrap">
              <img src="${thumbSrc}" data-fallback="${fallbackSrc}" alt="${escapeHtml(item.producto)}" class="size-card-thumb">
              <span id="sizeCartBadge-${uidEsc}" class="size-card-cart-badge"${qtyTotal > 0 ? '' : ' hidden'}>${qtyTotal} en carrito</span>
            </div>
            <div class="size-card-body">
              <h3 class="size-card-title">${escapeHtml(item.producto)}</h3>
              <p class="img-footnote img-footnote-card">* Foto ilustrativa · Los colores pueden variar.</p>
              <div class="size-card-pricing">
                <span id="price-${uidEsc}" class="price-value">${formatARS(item.base)}</span>
                <span id="oldPrice-${uidEsc}" class="price-old" hidden>${formatARS(item.base)}</span>
              </div>
              <div class="size-card-footer">
                <span class="size-card-models-pill">🎨 ${slots.length} ${slots.length === 1 ? 'modelo' : 'modelos'}</span>
                <span class="size-card-cta">Elegir modelos →</span>
              </div>
            </div>
          </article>
        `;
      }).join('');

      container.innerHTML = `
        <section class="catalog-category-block">
          <div class="section-title">
            <h2><i data-lucide="grid" class="icon-rose"></i> ${escapeHtml(nombreSeccion)}</h2>
            <span>Tocá un tamaño para ver todas sus fotos y modelos</span>
          </div>
          <div id="sizeSelectorGrid" class="size-selector-grid">${sizeCardsHtml}</div>
        </section>
      `;
    } else {
      const activeItem = items.find((it) => (it._uid || it.codigo) === selectedProductCode) || items[0];
      const activeUid = activeItem._uid || activeItem.codigo;
      const activeSlots = getFotoSlots(activeItem);
      const modelCardsHtml = activeSlots.map((slotObj) => renderModelCard(activeItem, slotObj)).join('');

      const quickChipsHtml = renderQuickSwitchChips(items, activeUid);

      container.innerHTML = `
        <section id="selectedModelsPanel" class="models-panel" aria-live="polite">
          <div class="models-panel-head">
            <div class="models-panel-nav-top">
              <button type="button" class="btn-back-sizes js-back-sizes">← Ver todos los tamaños</button>
            </div>
            <div class="models-panel-title-wrap">
              <div class="models-panel-title-row">
                <h3>${escapeHtml(activeItem.producto)} · ${activeSlots.length} ${activeSlots.length === 1 ? 'modelo' : 'modelos'}</h3>
              </div>
              ${activeItem.descripcion ? `<p class="models-panel-desc">${escapeHtml(activeItem.descripcion)}</p>` : ''}
              <p class="img-footnote">* Fotos ilustrativas: los colores pueden variar según disponibilidad. Tocá una foto para ampliarla o sumá unidades directo con <strong>+</strong>.</p>
            </div>
            <div class="size-quick-wrap">
              <span class="size-quick-label">Cambiar a otro tamaño con fotos:</span>
              <div class="size-quick-bar">${quickChipsHtml}</div>
            </div>
          </div>
          <div class="models-grid">${modelCardsHtml}</div>
          <div class="models-panel-bottom-nav">
            <div class="models-panel-bottom-head">
              <span class="size-quick-label">¿Querés sumar otro tamaño?</span>
              <button type="button" class="btn-back-sizes js-back-sizes">← Ver todos los tamaños</button>
            </div>
            <div class="size-quick-bar">${quickChipsHtml}</div>
          </div>
        </section>
      `;
    }

    container.querySelectorAll('img[data-fallback]').forEach((imgEl) => {
      imgEl.addEventListener('error', function onImgErr() {
        const fb = imgEl.getAttribute('data-fallback');
        if (fb && imgEl.src !== fb) imgEl.src = fb;
      }, { once: true });
    });

    refreshIcons();
  }

  function seleccionarTamano(uid, shouldScroll) {
    const item = catalogoByUid[uid] || catalogoByCode[uid];
    if (!item) return;
    viewAllModels = false;
    selectedProductCode = item._uid || item.codigo;
    syncViewAllButtonState();
    renderCatalogo();
    actualizarUI();
    if (shouldScroll) {
      const catEl = document.getElementById('catalogoDinamico');
      if (catEl && typeof catEl.scrollIntoView === 'function') {
        catEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }

  function volverATodosLosTamanos() {
    viewAllModels = false;
    selectedProductCode = '';
    syncViewAllButtonState();
    renderCatalogo();
    actualizarUI();
    const catEl = document.getElementById('catalogoDinamico');
    if (catEl && typeof catEl.scrollIntoView === 'function') {
      catEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function toggleVerTodosLosModelos(forceState) {
    const nextState = typeof forceState === 'boolean' ? forceState : !viewAllModels;
    viewAllModels = nextState;
    if (viewAllModels) selectedProductCode = '';
    syncViewAllButtonState();
    renderCatalogo();
    actualizarUI();
    const catEl = document.getElementById('catalogoDinamico');
    if (catEl && typeof catEl.scrollIntoView === 'function') {
      catEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function calcularPackUnidades(pack) {
    if (Number(pack.totalUnidades) > 0) return Number(pack.totalUnidades);
    return Object.keys(pack.items || {}).reduce((acc, k) => acc + (Number(pack.items[k]) || 0), 0);
  }

  function calcularPrecioPack(pack) {
    if (pack.precioFijo && pack.precioFijo > 0) return pack.precioFijo;
    let totalConDesc = 0;
    Object.keys(pack.items || {}).forEach((code) => {
      const item = catalogoByCode[code];
      const cant = Number(pack.items[code]) || 0;
      if (item && cant > 0 && item.aplicaDescuento) totalConDesc += cant;
    });
    const tierPack = obtenerTier(totalConDesc);
    let suma = 0;
    Object.keys(pack.items || {}).forEach((code) => {
      const item = catalogoByCode[code];
      const cant = Number(pack.items[code]) || 0;
      if (item && cant > 0) {
        suma += cant * precioTramoItem(item, tierPack);
      }
    });
    return suma;
  }

  function calcularPrecioRetailPack(pack) {
    let suma = 0;
    Object.keys(pack.items || {}).forEach((code) => {
      const item = catalogoByCode[code];
      const cant = Number(pack.items[code]) || 0;
      if (item && cant > 0) {
        suma += cant * (Number(item.base) || 0);
      }
    });
    return suma;
  }

  function esPackRandom(pack) {
    if (!pack) return false;
    if (pack.esRandom === true) return true;
    return String(pack.codigo || '').indexOf('pack_random_') === 0;
  }

  function formatFechaCorta(fechaIso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(fechaIso || '').trim());
    if (!m) return '';
    return `${m[3]}/${m[2]}/${m[1]}`;
  }

  function ordenarPacksRandom(lista) {
    const arr = lista.slice();
    if (currentPackSort === 'precio_asc') {
      return arr.sort((a, b) => calcularPrecioPack(a) - calcularPrecioPack(b));
    }
    if (currentPackSort === 'precio_desc') {
      return arr.sort((a, b) => calcularPrecioPack(b) - calcularPrecioPack(a));
    }
    if (currentPackSort === 'unidades_asc') {
      return arr.sort((a, b) => calcularPackUnidades(a) - calcularPackUnidades(b));
    }
    if (currentPackSort === 'unidades_desc') {
      return arr.sort((a, b) => calcularPackUnidades(b) - calcularPackUnidades(a));
    }
    if (currentPackSort === 'fecha_asc') {
      return arr.sort((a, b) => {
        const fa = String(a.fechaCreacion || '');
        const fb = String(b.fechaCreacion || '');
        if (fa && fb && fa !== fb) return fa.localeCompare(fb);
        return (Number(a.ordenOriginal) || 0) - (Number(b.ordenOriginal) || 0);
      });
    }
    // recientes / novedades
    return arr.sort((a, b) => {
      const fa = String(a.fechaCreacion || '');
      const fb = String(b.fechaCreacion || '');
      if (fa && fb && fa !== fb) return fb.localeCompare(fa);
      return (Number(b.ordenOriginal) || 0) - (Number(a.ordenOriginal) || 0);
    });
  }

  function renderPackCardHtml(pack, isRandomCard) {
    const codeEsc = escapeHtml(pack.codigo);
    const totalPack = calcularPrecioPack(pack);
    const totalRetail = calcularPrecioRetailPack(pack);
    const sinStock = Object.keys(pack.items || {}).some((c) => maxPermitidoPara(c) === 0);
    const etqHtml = pack.etiqueta
      ? `<span class="pack-badge">${escapeHtml(pack.etiqueta)}</span>`
      : '';
    const retailHtml = totalRetail > totalPack
      ? `<div class="pack-price-old">${formatARS(totalRetail)}</div>`
      : '';
    const fechaFmt = formatFechaCorta(pack.fechaCreacion);
    const unitsPack = calcularPackUnidades(pack);
    const metaHtml = isRandomCard
      ? `<div class="pack-meta-row"><span>📦 ${unitsPack} u.</span>${fechaFmt ? `<span>📅 ${escapeHtml(fechaFmt)}</span>` : ''}</div>`
      : '';

    return `
      <article class="pack-card">
        <div>
          <div class="pack-header">
            <h4>${escapeHtml(pack.titulo)}</h4>
            ${etqHtml}
          </div>
          <p class="pack-desc">${escapeHtml(pack.descripcion || '')}</p>
          ${metaHtml}
        </div>
        <div class="pack-footer">
          <div>
            ${retailHtml}
            <div class="pack-price-now">${formatARS(totalPack)}</div>
          </div>
          <button type="button" class="pack-btn js-apply-pack"
            data-pack-code="${codeEsc}" ${sinStock ? 'disabled' : ''}>
            <i data-lucide="plus-circle" class="icon-sm"></i>
            <span>${sinStock ? 'Sin stock suficiente' : 'Sumar al carrito'}</span>
          </button>
        </div>
      </article>
    `;
  }

  function renderPacks() {
    const section = document.getElementById('packsSection');
    const fijosWrap = document.getElementById('packsFijosWrap');
    const grid = document.getElementById('packsDinamicos');
    const randomSec = document.getElementById('packsRandomSection');
    const randomGrid = document.getElementById('packsRandomDinamicos');
    if (!section || !grid) return;

    if (!packs.length && !catalogo.length) {
      section.hidden = true;
      grid.innerHTML = '';
      if (randomSec) randomSec.hidden = true;
      if (randomGrid) randomGrid.innerHTML = '';
      return;
    }

    section.hidden = false;
    const packsFijos = packs.filter((p) => !esPackRandom(p));
    const packsRandom = ordenarPacksRandom(packs.filter((p) => esPackRandom(p)));

    if (fijosWrap) fijosWrap.hidden = !packsFijos.length;
    grid.innerHTML = packsFijos.map((pk) => renderPackCardHtml(pk, false)).join('');

    if (randomSec && randomGrid) {
      randomSec.hidden = !packsRandom.length;
      randomGrid.innerHTML = packsRandom.map((pk) => renderPackCardHtml(pk, true)).join('');
    }

    refreshIcons();
  }

  function actualizarStockCard(item) {
    const code = item.codigo;
    const stockEl = document.getElementById('stock-' + code);
    const panelStockEl = document.getElementById('panelStock-' + code);
    const cardEl = document.getElementById('card-' + code);
    const activo = item.activo !== false;

    [stockEl, panelStockEl].filter(Boolean).forEach((el) => {
      el.hidden = true;
    });
    if (cardEl) {
      cardEl.classList.toggle('is-out-of-stock', !activo);
    }
  }

  function actualizarAvisosDemoraCarrito(info) {
    const txtDias = textoDemoraHabiles();
    const sidebarNotice = document.getElementById('sidebarDelayNotice');
    const checkoutNotice = document.getElementById('checkoutDelayNotice');
    const checkoutState = document.getElementById('checkoutDelayStateText');

    const tieneItems = Boolean(info && info.totalItems > 0);
    const sinDemora = tieneItems && !info.tieneDemora;
    const conDemora = tieneItems && info.tieneDemora;

    if (sidebarNotice) {
      sidebarNotice.classList.remove('is-immediate', 'is-delay');
      if (sinDemora) {
        sidebarNotice.classList.add('is-immediate');
        sidebarNotice.innerHTML = '✅ <strong>Stock disponible:</strong> ¡tu pedido <strong>no tiene demora</strong> de elaboración! Se coordina entrega apenas se acredite el pago.';
      } else if (conDemora) {
        sidebarNotice.classList.add('is-delay');
        sidebarNotice.innerHTML = `⏳ <strong>Sin stock inmediato / a pedido:</strong> su preparación llevará <strong id="sidebarDelayDays">${txtDias}</strong> a partir de la imputación del pago.`;
      } else {
        sidebarNotice.innerHTML = `⏳ Si hay stock disponible, <strong>sin demora</strong>. Si no hay stock, demora estimada de <strong id="sidebarDelayDays">${txtDias}</strong> a partir de la imputación del pago.`;
      }
    }

    if (checkoutNotice) {
      checkoutNotice.classList.remove('is-immediate', 'is-delay');
      if (sinDemora) checkoutNotice.classList.add('is-immediate');
      else if (conDemora) checkoutNotice.classList.add('is-delay');
    }
    if (checkoutState) {
      if (sinDemora) {
        checkoutState.innerHTML = '<strong>✅ Stock disponible:</strong> todos tus productos tienen stock inmediato, por lo que <strong>no hay demora</strong> de elaboración.';
      } else if (conDemora) {
        const detalleDemora = (info.itemsConDemora && info.itemsConDemora.length)
          ? ` (${escapeHtml(info.itemsConDemora.join(' · '))})`
          : '';
        checkoutState.innerHTML = `<strong>⏳ Sin stock inmediato / a pedido${detalleDemora}:</strong> la preparación del juguete llevará <strong id="checkoutDelayDays">${txtDias}</strong> a partir de la imputación del pago; si está antes, ¡te avisamos!`;
      } else {
        checkoutState.innerHTML = `Si hay stock disponible, <strong>no hay demora</strong>; si algún producto está sin stock, la demora estimada es de <strong id="checkoutDelayDays">${txtDias}</strong> a partir de la imputación del pago.`;
      }
    }
  }

  function actualizarUI() {
    const info = calcularTotales();
    const { totalConDescuento, totalItems, tier, ahorro, totalGeneral } = info;
    const topeAlcanzado = totalItems >= LIMITES.MAX_TOTAL_ORDER;

    catalogo.forEach((item) => {
      const k = item.codigo;
      const uid = item._uid || k;
      const c = Number(cantidades[k]) || 0;
      const valEl = document.getElementById('val-' + uid);
      const cardEl = document.getElementById('card-' + uid);
      const sizeBadgeEl = document.getElementById('sizeCartBadge-' + uid);
      const priceEl = document.getElementById('price-' + uid);
      const oldEl = document.getElementById('oldPrice-' + uid);

      const unitPrice = precioTramoItem(item, tier);
      if (valEl) valEl.textContent = String(c);
      if (cardEl) {
        cardEl.classList.toggle('product-has-qty', c > 0);
        cardEl.classList.toggle('has-cart-qty', c > 0);
      }
      if (sizeBadgeEl) {
        sizeBadgeEl.textContent = `${c} en carrito`;
        sizeBadgeEl.hidden = c <= 0;
      }
      if (priceEl) priceEl.textContent = formatARS(unitPrice);
      if (oldEl) {
        oldEl.textContent = formatARS(item.base);
        oldEl.hidden = !item.aplicaDescuento || tier.pct === 0;
      }
      actualizarStockCard(item);

      const maxK = maxPermitidoPara(k);
      const minusBtn = document.querySelector(`.js-qty-item[data-code="${CSS.escape(k)}"][data-delta="-1"]`);
      const plusBtn = document.querySelector(`.js-qty-item[data-code="${CSS.escape(k)}"][data-delta="1"]`);
      if (minusBtn) minusBtn.disabled = c <= 0;
      if (plusBtn) plusBtn.disabled = c >= maxK || topeAlcanzado;
    });

    // Actualizar chips rápidos con la cantidad en carrito de cada tamaño
    document.querySelectorAll('.size-quick-chip[data-select-code]').forEach((chip) => {
      const uid = chip.getAttribute('data-select-code');
      const chipItem = catalogoByUid[uid] || catalogoByCode[uid];
      const qty = chipItem ? (Number(cantidades[chipItem.codigo]) || 0) : 0;
      let qBadge = chip.querySelector('.size-quick-qty');
      if (qty > 0) {
        if (!qBadge) {
          qBadge = document.createElement('span');
          qBadge.className = 'size-quick-qty';
          chip.appendChild(qBadge);
        }
        qBadge.textContent = String(qty);
      } else if (qBadge) {
        qBadge.remove();
      }
    });

    // Actualizar tarjetas de modelos del panel desplegado
    document.querySelectorAll('.model-card[data-code][data-slot]').forEach((mCard) => {
      const code = mCard.getAttribute('data-code');
      const slot = Number(mCard.getAttribute('data-slot')) || 0;
      const item = catalogoByCode[code];
      if (!item) return;

      const qtyVar = getCantidadVariante(code, slot);
      const totalCode = Number(cantidades[code]) || 0;
      const maxK = maxPermitidoPara(code);
      const unitPrice = precioTramoItem(item, tier);

      mCard.classList.toggle('product-has-qty', qtyVar > 0);
      const valVarEl = mCard.querySelector('.qty-val') || document.getElementById(`val-var-${code}-${slot}`);
      if (valVarEl) valVarEl.textContent = String(qtyVar);

      const pEl = mCard.querySelector('.js-model-price');
      if (pEl) pEl.textContent = formatARS(unitPrice);
      const oEl = mCard.querySelector('.js-model-old-price');
      if (oEl) {
        oEl.textContent = formatARS(item.base);
        oEl.hidden = !item.aplicaDescuento || tier.pct === 0;
      }

      const mBtn = mCard.querySelector('.js-qty-variant[data-delta="-1"]');
      const pBtn = mCard.querySelector('.js-qty-variant[data-delta="1"]');
      if (mBtn) mBtn.disabled = qtyVar <= 0;
      if (pBtn) pBtn.disabled = totalCode >= maxK || topeAlcanzado;
    });

    const cartBar = document.getElementById('cartBar');
    const cartCount = document.getElementById('cartCount');
    const cartTotal = document.getElementById('cartTotal');
    const cartTierHint = document.getElementById('cartTierHint');

    if (cartBar) {
      cartBar.hidden = totalItems === 0;
    }
    if (cartCount) cartCount.textContent = String(totalItems);
    if (cartTotal) cartTotal.textContent = formatARS(totalGeneral);
    if (cartTierHint) {
      if (!tier.nextMin && tier.pct > 0) {
        cartTierHint.textContent = `${tier.pct}% OFF aplicado · Ahorrás ${formatARS(ahorro)}`;
      } else if (tier.pct > 0 && tier.nextMin) {
        cartTierHint.textContent = `${tier.pct}% OFF activo · Sumá ${tier.nextMin - totalConDescuento} u. para ${tier.nextPct}% OFF`;
      } else if (totalConDescuento > 0 && tier.nextMin) {
        cartTierHint.textContent = `Sumá ${tier.nextMin - totalConDescuento} u. más para activar ${tier.nextPct}% OFF`;
      } else {
        cartTierHint.textContent = 'Total Estimado';
      }
    }

    actualizarTextosPromos();

    const submitBtn = document.getElementById('submitBtn');
    if (submitBtn) submitBtn.disabled = totalItems === 0;

    renderCartSidebar(info);
    actualizarAvisosDemoraCarrito(info);
    actualizarBotonesRuleta();

    if (info.tier && info.tier.pct > lastCelebratedTierPct) {
      lastCelebratedTierPct = info.tier.pct;
      lanzarConfetiDescuento(info.tier.pct, info.ahorro);
    } else if (info.tier && info.tier.pct < lastCelebratedTierPct) {
      lastCelebratedTierPct = info.tier.pct;
    }
  }

  function lanzarConfetiDescuento(pct, ahorro) {
    const banner = document.getElementById('discountCelebration');
    if (banner) {
      banner.textContent = `🎉 ¡Desbloqueaste ${pct}% OFF! Ya estás ahorrando ${formatARS(ahorro)} en tu pedido ✨`;
      banner.hidden = false;
      if (celebrationBannerTimer) clearTimeout(celebrationBannerTimer);
      celebrationBannerTimer = setTimeout(() => {
        banner.hidden = true;
      }, 3400);
    }

    const canvas = document.getElementById('confettiCanvas');
    if (!canvas || typeof canvas.getContext !== 'function') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (confettiAnimId) cancelAnimationFrame(confettiAnimId);
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    canvas.hidden = false;

    const palette = ['#E27387', '#4E876E', '#F4C77B', '#C9B2D9', '#D05F74', '#EADBCE'];
    const particles = Array.from({ length: 75 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * 140,
      w: 7 + Math.random() * 6,
      h: 5 + Math.random() * 5,
      vx: (Math.random() - 0.5) * 4,
      vy: 2.8 + Math.random() * 3.6,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.22,
      color: palette[Math.floor(Math.random() * palette.length)],
    }));

    const startTime = performance.now();
    const duration = 2400;

    function tick(now) {
      const elapsed = now - startTime;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const alpha = elapsed > duration - 500 ? Math.max(0, (duration - elapsed) / 500) : 1;
      ctx.globalAlpha = alpha;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vRot;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      ctx.globalAlpha = 1;

      if (elapsed < duration) {
        confettiAnimId = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        canvas.hidden = true;
        confettiAnimId = null;
      }
    }

    confettiAnimId = requestAnimationFrame(tick);
  }

  function getItemThumbUrl(item) {
    const fotos = Array.isArray(item.fotoUrls) && item.fotoUrls.length
      ? item.fotoUrls
      : [String(item.fotoUrl || '').trim()];
    const valid = fotos
      .map((f) => String(f || '').trim())
      .find((f) => f && (/^(https?:|img\/|assets\/)/i).test(f));
    return valid ? optimizarUrlFoto(valid) : getFallbackImg(item.codigo);
  }

  function openCartSidebar() {
    const sidebar = document.getElementById('cartSidebar');
    const backdrop = document.getElementById('cartSidebarBackdrop');
    if (!sidebar) return;
    sidebarOpen = true;
    sidebar.classList.add('is-open');
    sidebar.setAttribute('aria-hidden', 'false');
    document.body.classList.add('sidebar-open');
    if (backdrop) backdrop.hidden = false;
  }

  function closeCartSidebar(byUser) {
    const sidebar = document.getElementById('cartSidebar');
    const backdrop = document.getElementById('cartSidebarBackdrop');
    if (!sidebar) return;
    sidebarOpen = false;
    if (byUser) sidebarDismissedByUser = true;
    sidebar.classList.remove('is-open');
    sidebar.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('sidebar-open');
    if (backdrop) backdrop.hidden = true;
  }

  function toggleCartSidebar() {
    if (sidebarOpen) {
      closeCartSidebar(true);
    } else {
      sidebarDismissedByUser = false;
      openCartSidebar();
    }
  }

  function renderCartSidebar(info) {
    const headerBtn = document.getElementById('headerCartBtn');
    const headerCount = document.getElementById('headerCartCount');
    const headerTotal = document.getElementById('headerCartTotal');
    if (headerCount) headerCount.textContent = String(info.totalItems);
    if (headerTotal) headerTotal.textContent = formatARS(info.totalGeneral);
    if (headerBtn) headerBtn.classList.toggle('has-items', info.totalItems > 0);

    const countBadge = document.getElementById('sidebarCountBadge');
    const clearBtn = document.getElementById('clearCartBtn');
    const discountHint = document.getElementById('sidebarDiscountHint');
    const itemsBox = document.getElementById('sidebarItemsList');
    const savingsRow = document.getElementById('sidebarSavingsRow');
    const savingsVal = document.getElementById('sidebarSavingsVal');
    const totalEl = document.getElementById('sidebarTotal');
    const checkoutBtn = document.getElementById('sidebarCheckoutBtn');

    if (countBadge) countBadge.textContent = `${info.totalItems} u.`;
    if (clearBtn) clearBtn.hidden = info.totalItems === 0;
    if (totalEl) totalEl.textContent = formatARS(info.totalGeneral);
    if (checkoutBtn) checkoutBtn.disabled = info.totalItems === 0;
    if (savingsRow) savingsRow.hidden = info.ahorro <= 0;
    if (savingsVal && info.ahorro > 0) savingsVal.textContent = `−${formatARS(info.ahorro)}`;

    if (discountHint) {
      const maxT = obtenerTramoMaximo();
      if (!info.tier.nextMin && info.tier.pct > 0) {
        discountHint.textContent = `🎉 ¡${info.tier.pct}% OFF aplicado! Estás ahorrando ${formatARS(info.ahorro)}.`;
      } else if (info.tier.pct > 0 && info.tier.nextMin) {
        discountHint.textContent = `✨ ${info.tier.pct}% OFF activo · Sumá ${info.tier.nextMin - info.totalConDescuento} u. para ${info.tier.nextPct}% OFF.`;
      } else if (info.totalConDescuento > 0 && info.tier.nextMin) {
        discountHint.textContent = `Sumá ${info.tier.nextMin - info.totalConDescuento} u. más para activar ${info.tier.nextPct}% OFF.`;
      } else {
        discountHint.textContent = `Sumá productos para activar descuentos por cantidad (hasta ${maxT.pct}% OFF).`;
      }
    }

    if (!itemsBox) return;
    const topeAlcanzado = info.totalItems >= LIMITES.MAX_TOTAL_ORDER;
    const activos = getVariantesActivas();

    if (!activos.length) {
      itemsBox.innerHTML = '<div class="sidebar-empty">Todavía no agregaste productos. Elegí un tamaño del catálogo y sumá tus modelos favoritos con <strong>+</strong>.</div>';
      return;
    }

    itemsBox.innerHTML = activos
      .map((v) => {
        const item = v.item;
        const codeEsc = escapeHtml(v.codigo);
        const qty = v.cantidad;
        const totalCode = Number(cantidades[v.codigo]) || 0;
        const maxK = maxPermitidoPara(v.codigo);
        const unit = precioTramoItem(item, info.tier);
        const sub = qty * unit;
        const thumb = escapeHtml(v.fotoUrl);
        const fallback = escapeHtml(getFallbackImg(v.codigo));

        return `
          <div class="sidebar-item">
            <img src="${thumb}" data-fallback="${fallback}" alt="${escapeHtml(item.producto)}" class="sidebar-item-thumb">
            <div class="sidebar-item-body">
              <div class="sidebar-item-top">
                <span class="sidebar-item-title">${escapeHtml(item.producto)}</span>
                <button type="button" class="sidebar-item-remove js-sidebar-remove"
                  data-code="${codeEsc}" data-slot="${v.slot}" aria-label="Quitar ${escapeHtml(item.producto)}">×</button>
              </div>
              <div class="sidebar-item-bottom">
                <div class="sidebar-item-qty">
                  <button type="button" class="sidebar-qty-btn js-sidebar-qty"
                    data-code="${codeEsc}" data-slot="${v.slot}" data-delta="-1" aria-label="Restar ${escapeHtml(item.producto)}">−</button>
                  <span class="sidebar-item-count">${qty}</span>
                  <button type="button" class="sidebar-qty-btn js-sidebar-qty"
                    data-code="${codeEsc}" data-slot="${v.slot}" data-delta="1" ${totalCode >= maxK || topeAlcanzado ? 'disabled' : ''}
                    aria-label="Sumar ${escapeHtml(item.producto)}">+</button>
                </div>
                <div class="sidebar-item-price">
                  <div class="sidebar-item-unit">${formatARS(unit)} c/u</div>
                  <div class="sidebar-item-sub">${formatARS(sub)}</div>
                </div>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    itemsBox.querySelectorAll('img[data-fallback]').forEach((imgEl) => {
      imgEl.addEventListener('error', function onSidebarImgErr() {
        const fb = imgEl.getAttribute('data-fallback');
        if (fb && imgEl.src !== fb) imgEl.src = fb;
      }, { once: true });
    });
  }

  function aplicarAjusteCantidadVariante(code, slot, delta) {
    if (!code || !catalogoByCode[code]) return;
    limpiarErrorFormulario();
    const slotNum = Math.max(0, Math.floor(Number(slot) || 0));
    const vKey = variantKey(code, slotNum);
    const actualVar = Number(cantidadesVariantes[vKey]) || 0;
    const totalActualCode = Number(cantidades[code]) || 0;
    const infoActual = calcularTotales();

    if (delta > 0) {
      if (infoActual.totalItems >= LIMITES.MAX_TOTAL_ORDER) {
        showPackToast(`Máximo ${LIMITES.MAX_TOTAL_ORDER} u. por pedido web.`);
        return;
      }
      const maxK = maxPermitidoPara(code);
      if (totalActualCode >= maxK) {
        showPackToast(maxK === 0 ? 'Producto no disponible.' : `Máximo por producto: ${maxK} u.`);
        return;
      }
    }

    packSeleccionado = '';
    const maxDeltaPos = Math.max(0, maxPermitidoPara(code) - totalActualCode);
    const nextVar = delta > 0
      ? actualVar + Math.min(delta, maxDeltaPos)
      : Math.max(0, actualVar + delta);

    if (nextVar > 0) {
      cantidadesVariantes[vKey] = nextVar;
    } else {
      delete cantidadesVariantes[vKey];
    }
    syncCantidadesDesdeVariantes();
    actualizarUI();

    if (delta > 0) {
      const item = catalogoByCode[code];
      const totalCode = Number(cantidades[code]) || 0;
      const hasStockNum = item && item.stock !== null && item.stock !== undefined;
      const stockNum = hasStockNum ? Number(item.stock) : 0;
      const txtDemora = textoDemoraHabiles();
      if (!hasStockNum || stockNum <= 0) {
        showPackToast(`⏳ ${item.producto}: sin stock inmediato (${txtDemora} desde la imputación del pago).`);
      } else if (totalCode > stockNum) {
        showPackToast(`⏳ ${item.producto} supera el stock inmediato (${stockNum} disp.): ${txtDemora} desde la imputación del pago.`);
      }
    }

    if (delta > 0 && infoActual.totalItems === 0 && window.innerWidth >= 1100 && !sidebarDismissedByUser) {
      openCartSidebar();
    }
  }

  function ajustarCantidadVariante(code, slot, delta) {
    if (!code || !catalogoByCode[code]) return;
    limpiarErrorFormulario();
    const slotNum = Math.max(0, Math.floor(Number(slot) || 0));
    const totalActualCode = Number(cantidades[code]) || 0;
    const infoActual = calcularTotales();

    if (delta > 0) {
      if (infoActual.totalItems >= LIMITES.MAX_TOTAL_ORDER) {
        showPackToast(`Máximo ${LIMITES.MAX_TOTAL_ORDER} u. por pedido web.`);
        return;
      }
      const maxK = maxPermitidoPara(code);
      if (totalActualCode >= maxK) {
        showPackToast(maxK === 0 ? 'Producto no disponible.' : `Máximo por producto: ${maxK} u.`);
        return;
      }
      const item = catalogoByCode[code];
      const hasStockNum = item && item.stock !== null && item.stock !== undefined;
      const stockNum = hasStockNum ? Number(item.stock) : 0;
      const entraEnDemora = esItemSinStock(item) || (hasStockNum && (totalActualCode + delta > stockNum));
      if (entraEnDemora && !stockCriticoConfirmados[code]) {
        abrirModalStockCritico(code, slotNum, delta);
        return;
      }
    }

    aplicarAjusteCantidadVariante(code, slotNum, delta);
  }

  function ajustarCantidadProducto(code, delta) {
    const item = catalogoByCode[code];
    const slots = getFotoSlots(item);
    const firstSlot = slots.length ? slots[0].slot : 0;
    ajustarCantidadVariante(code, firstSlot, delta);
  }

  function renderModalSummary() {
    const summaryBox = document.getElementById('orderItemsSummary');
    if (!summaryBox) return;

    const info = calcularTotales();
    const lines = [];
    getVariantesActivas().forEach((v) => {
      const unit = precioTramoItem(v.item, info.tier);
      const sub = v.cantidad * unit;
      lines.push(
        `<li class="summary-item-line"><span>${v.cantidad}x ${escapeHtml(v.item.producto)}</span><strong>${formatARS(sub)}</strong></li>`
      );
    });

    const discountLabel = info.tier.pct > 0 ? ` — ${info.tier.pct}% OFF` : '';
    const savingHtml = info.ahorro > 0
      ? `<div class="summary-saving-note">✨ Estás ahorrando ${formatARS(info.ahorro)}</div>`
      : '';

    summaryBox.innerHTML = `
      <ul class="summary-items-list">${lines.join('')}</ul>
      <div class="summary-total-line">
        <span>Total (${info.totalItems} u.${discountLabel})</span>
        <span class="summary-total-accent">${formatARS(info.totalGeneral)}</span>
      </div>
      ${savingHtml}
      <div class="summary-shipping-note">🚚 Envío a cargo del comprador — se coordina directamente con la tienda.</div>
    `;
    actualizarAvisosDemoraCarrito(info);
  }

  function openCheckoutModal() {
    const modal = document.getElementById('checkoutModal');
    const formEl = document.getElementById('orderForm');
    const successEl = document.getElementById('successScreen');
    const titleEl = document.getElementById('checkoutTitle');
    const rouletteWrap = document.getElementById('prizeRouletteWrap');
    if (!modal) return;

    limpiarErrorFormulario();
    if (titleEl) titleEl.textContent = 'Confirmar Pedido';
    if (rouletteWrap) rouletteWrap.hidden = true;
    if (formEl) formEl.hidden = false;
    if (successEl) successEl.hidden = true;
    renderModalSummary();
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    modal.scrollTop = 0;
    const modalCard = modal.querySelector('.modal-card');
    if (modalCard) {
      modalCard.classList.remove('is-success');
      modalCard.scrollTop = 0;
    }
    refreshIcons();
  }

  function closeCheckoutModal() {
    const modal = document.getElementById('checkoutModal');
    if (!modal) return;
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    const modalCard = modal.querySelector('.modal-card');
    if (modalCard) modalCard.classList.remove('is-success');
  }

  function sumarItemsAlCarrito(itemsMap, tituloPack) {
    const carritoAntes = calcularTotales().totalItems;
    if (carritoAntes === 0) {
      packSeleccionado = tituloPack || '';
    } else {
      packSeleccionado = '';
    }

    let totalActual = carritoAntes;
    let agregadas = 0;
    let limitado = false;

    Object.keys(itemsMap || {}).forEach((code) => {
      const req = Number(itemsMap[code]) || 0;
      if (req <= 0) return;
      const prev = Number(cantidades[code]) || 0;
      const maxK = maxPermitidoPara(code);
      const dispItem = Math.max(0, maxK - prev);
      const cupoGlobal = Math.max(0, LIMITES.MAX_TOTAL_ORDER - totalActual);
      const sumaReal = Math.min(req, dispItem, cupoGlobal);
      if (sumaReal < req) limitado = true;
      if (sumaReal > 0) {
        const slots = getFotoSlots(catalogoByCode[code]);
        const targetSlot = slots.length === 1 ? slots[0].slot : 0;
        const vKey = variantKey(code, targetSlot);
        cantidadesVariantes[vKey] = (Number(cantidadesVariantes[vKey]) || 0) + sumaReal;
        totalActual += sumaReal;
        agregadas += sumaReal;
      }
    });

    syncCantidadesDesdeVariantes();
    actualizarUI();
    openCartSidebar();

    if (agregadas === 0) {
      showPackToast('Ya tenés en tu carrito todo el stock disponible hoy para estos productos.');
    } else if (limitado) {
      showPackToast(`✅ Se sumaron ${agregadas} u. de ${tituloPack} (algunos productos alcanzaron su stock disponible hoy).`);
    } else {
      showPackToast(`✅ ¡${tituloPack} sumado a tu carrito! Podés seguir agregando sueltos o más packs.`);
    }
    return { agregadas, limitado };
  }

  function applyPackByCode(packCode) {
    limpiarErrorFormulario();
    const pack = packs.find((p) => p.codigo === packCode);
    if (!pack) return;
    sumarItemsAlCarrito(pack.items, pack.titulo);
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
    if (!info.tier.nextMin && info.tier.pct > 0) return `Escala Mayorista (${info.tier.min}+ u.)`;
    if (info.tier.pct > 0) return `Escala ${info.tier.pct}% OFF (${info.tier.min}+ u.)`;
    const minT = obtenerTramoMinimo();
    const hastaPorUnidad = Math.max(1, (Number(minT.min) || 3) - 1);
    return `Por unidad (1-${hastaPorUnidad} u.)`;
  }

  function construirResumenMascotas(payload, info, pedidoId, datosPago) {
    const headId = pedidoId ? ` (${pedidoId})` : '';
    const txtDemora = textoDemoraHabiles();
    const tieneDemora = payload && payload.tieneDemora !== undefined
      ? Boolean(payload.tieneDemora)
      : Boolean(info && info.tieneDemora);
    const lineas = [
      `🐾 *NUEVO PEDIDO — VICKY GURUMIS MASCOTAS${headId}*`,
      `• *Cliente:* ${payload.cliente}`,
      payload.dni ? `• *DNI:* ${payload.dni}` : '',
      `• *WhatsApp:* ${payload.contacto}`,
      payload.email ? `• *Email:* ${payload.email}` : '',
      `• *Modalidad:* ${payload.tipoCombo}`,
    ].filter(Boolean);

    getVariantesActivas().forEach((v) => {
      const nombreCompleto = formatearNombreCompletoProducto(v.codigo, v.item);
      const modTxt = v.slot > 0 ? ` — Modelo ${v.modelo} (Foto ${v.slot})` : '';
      lineas.push(`• *${nombreCompleto}${modTxt}:* ${v.cantidad} u.`);
    });

    if (payload.notaUsuario) {
      lineas.push(`• *Nota:* ${payload.notaUsuario}`);
    }
    if (info.ahorro > 0) {
      lineas.push(`• *Ahorro aplicado:* ${formatARS(info.ahorro)}`);
    }
    lineas.push(`• *Total estimado:* ${formatARS(info.totalGeneral)}`);
    lineas.push(`• *Envío:* A cargo del comprador — se coordina directamente con la tienda.`);
    if (tieneDemora) {
      lineas.push(`• *Demora estimada:* ${txtDemora} contados a partir de la imputación del pago (si está antes, ¡te avisamos!).`);
    } else {
      lineas.push(`• *Disponibilidad:* ✅ Stock disponible — sin demora de elaboración (coordinamos entrega/envío apenas se acredite el pago).`);
    }
    const dp = datosPago && typeof datosPago === 'object' ? datosPago : null;
    if (dp && (dp.alias || dp.cbu || dp.titular || dp.entidad)) {
      lineas.push('');
      lineas.push('💳 *DATOS PARA ABONAR (DEPÓSITO / TRANSFERENCIA):*');
      if (dp.alias) lineas.push(`• *Alias:* ${dp.alias}`);
      if (dp.cbu) lineas.push(`• *CBU / CVU:* ${dp.cbu}`);
      if (dp.titular) lineas.push(`• *Titular:* ${dp.titular}`);
      if (dp.entidad) lineas.push(`• *Entidad:* ${dp.entidad}`);
      lineas.push(`• *Importe a transferir:* ${formatARS(info.totalGeneral)}`);
    }
    lineas.push('• _Realizo el pago y adjunto el comprobante por acá para comenzar la elaboración._');
    lineas.push('• _Nota: Fotos, colores y formas ilustrativos según stock._');
    return lineas.join('\n');
  }

  function renderDatosPagoEnExito(datosPago) {
    const box = document.getElementById('paymentInfoBox');
    const list = document.getElementById('paymentDetailsList');
    const copyAliasBtn = document.getElementById('copyAliasBtn');
    if (!box || !list) return;

    const datos = datosPago && typeof datosPago === 'object' ? datosPago : {};
    const rows = [];
    if (datos.alias) rows.push(`<li><strong>Alias:</strong> ${escapeHtml(datos.alias)}</li>`);
    if (datos.cbu) rows.push(`<li><strong>CBU / CVU:</strong> ${escapeHtml(datos.cbu)}</li>`);
    if (datos.titular) rows.push(`<li><strong>Titular:</strong> ${escapeHtml(datos.titular)}</li>`);
    if (datos.entidad) rows.push(`<li><strong>Entidad:</strong> ${escapeHtml(datos.entidad)}</li>`);

    lastAliasPago = String(datos.alias || datos.cbu || '').trim();
    if (copyAliasBtn) {
      copyAliasBtn.hidden = !lastAliasPago;
      copyAliasBtn.textContent = datos.alias ? '📋 Copiar Alias' : '📋 Copiar CBU';
    }

    if (!rows.length) {
      box.hidden = true;
      list.innerHTML = '';
      return;
    }

    list.innerHTML = rows.join('');
    box.hidden = false;
  }

  function mostrarExitoMascotas(resumenTexto, titulo, bajada, emailNota, datosPago) {
    ultimoResumenMascotas = resumenTexto;
    const formEl = document.getElementById('orderForm');
    const successEl = document.getElementById('successScreen');
    const receiptEl = document.getElementById('orderReceipt');
    const titleEl = document.getElementById('successTitle');
    const modalHeaderTitle = document.getElementById('checkoutTitle');
    const rouletteWrap = document.getElementById('prizeRouletteWrap');
    const leadEl = document.getElementById('successLead');
    const emailNoteEl = document.getElementById('successEmailNote');
    const waBtn = document.getElementById('whatsappOrderBtn');

    if (modalHeaderTitle) modalHeaderTitle.textContent = '🎄 ¡Pedido registrado!';
    if (rouletteWrap) rouletteWrap.hidden = true;
    if (titleEl && titulo) titleEl.textContent = titulo;
    if (leadEl && bajada) leadEl.textContent = bajada;
    if (emailNoteEl) {
      emailNoteEl.textContent = emailNota || '';
      emailNoteEl.hidden = !emailNota;
    }
    renderDatosPagoEnExito(datosPago);
    if (receiptEl) receiptEl.textContent = resumenTexto;
    if (waBtn) waBtn.setAttribute('href', buildWhatsAppUrl(resumenTexto));
    if (formEl) formEl.hidden = true;
    if (successEl) successEl.hidden = false;
    const modalOverlay = document.getElementById('checkoutModal');
    const modalCard = document.querySelector('#checkoutModal .modal-card');
    if (modalOverlay) modalOverlay.scrollTop = 0;
    if (modalCard) {
      modalCard.classList.add('is-success');
      modalCard.scrollTop = 0;
    }
    refreshIcons();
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
    const lbDots = document.getElementById('lightboxDots');
    const prevBtn = document.getElementById('lightboxPrevBtn');
    const nextBtn = document.getElementById('lightboxNextBtn');
    const closeBtn = document.getElementById('lightboxCloseBtn');
    const stage = lightbox ? lightbox.querySelector('.lightbox-stage') : null;
    if (!lightbox || !lbImg) return;

    let lbSlides = [];
    let lbIndex = 0;
    let lbSourceCarousel = null;
    let touchStartX = null;

    function syncSourceCarousel() {
      if (!lbSourceCarousel) return;
      const slides = Array.from(lbSourceCarousel.querySelectorAll('.carousel-slide'));
      const dots = Array.from(lbSourceCarousel.querySelectorAll('.carousel-dot'));
      slides.forEach((s, i) => s.classList.toggle('is-active', i === lbIndex));
      dots.forEach((d, i) => d.classList.toggle('is-active', i === lbIndex));
    }

    function renderLightboxSlide() {
      if (!lbSlides.length) return;
      lbIndex = ((lbIndex % lbSlides.length) + lbSlides.length) % lbSlides.length;
      const actual = lbSlides[lbIndex];
      lbImg.src = actual.src || '';
      lbImg.alt = actual.alt || '';

      const multi = lbSlides.length > 1;
      if (lbCap) {
        const sufijo = multi ? ` · Foto ${lbIndex + 1} de ${lbSlides.length}` : '';
        lbCap.textContent = (actual.alt || 'Vista ampliada') + sufijo;
      }
      if (prevBtn) prevBtn.hidden = !multi;
      if (nextBtn) nextBtn.hidden = !multi;
      if (lbDots) {
        lbDots.hidden = !multi;
        lbDots.innerHTML = multi
          ? lbSlides
              .map(
                (_, idx) =>
                  `<button type="button" class="lightbox-dot${idx === lbIndex ? ' is-active' : ''}" data-idx="${idx}" aria-label="Foto ${idx + 1}"></button>`
              )
              .join('')
          : '';
      }
      syncSourceCarousel();
    }

    function closeLightbox() {
      lightbox.hidden = true;
      lbSlides = [];
      lbSourceCarousel = null;
    }

    function abrirLightboxDesdeImg(img) {
      if (!img) return;

      const carousel = img.closest('.js-carousel');
      const modelsGrid = img.closest('.models-grid');
      const communityGrid = img.closest('#comunidadGaleria');

      if (carousel) {
        const slidesEl = Array.from(carousel.querySelectorAll('.carousel-slide'));
        lbSlides = slidesEl.map((s) => ({
          src: s.getAttribute('src') || '',
          alt: s.getAttribute('alt') || '',
        }));
        const clickedIdx = slidesEl.indexOf(img);
        const activeIdx = slidesEl.findIndex((s) => s.classList.contains('is-active'));
        lbIndex = clickedIdx >= 0 ? clickedIdx : (activeIdx >= 0 ? activeIdx : 0);
        lbSourceCarousel = carousel;
      } else if (modelsGrid) {
        const imgsEl = Array.from(modelsGrid.querySelectorAll('.js-lightbox-img'));
        lbSlides = imgsEl.map((s) => ({
          src: s.getAttribute('src') || '',
          alt: s.getAttribute('alt') || '',
        }));
        lbIndex = Math.max(0, imgsEl.indexOf(img));
        lbSourceCarousel = null;
      } else if (communityGrid) {
        const imgsEl = Array.from(communityGrid.querySelectorAll('.js-lightbox-img'));
        lbSlides = imgsEl.map((s) => ({
          src: s.getAttribute('src') || '',
          alt: s.getAttribute('alt') || '',
        }));
        lbIndex = Math.max(0, imgsEl.indexOf(img));
        lbSourceCarousel = null;
      } else {
        lbSlides = [{ src: img.getAttribute('src') || '', alt: img.getAttribute('alt') || '' }];
        lbIndex = 0;
        lbSourceCarousel = null;
      }

      renderLightboxSlide();
      lightbox.hidden = false;
    }

    function stepLightbox(delta) {
      if (lbSlides.length <= 1) return;
      lbIndex = (lbIndex + delta + lbSlides.length) % lbSlides.length;
      renderLightboxSlide();
    }

    document.addEventListener('click', (e) => {
      const img = e.target.closest('.js-lightbox-img');
      if (!img) return;
      abrirLightboxDesdeImg(img);
    });

    if (prevBtn) {
      prevBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        stepLightbox(-1);
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        stepLightbox(1);
      });
    }
    if (lbDots) {
      lbDots.addEventListener('click', (e) => {
        const dot = e.target.closest('.lightbox-dot');
        if (!dot) return;
        e.stopPropagation();
        lbIndex = Number(dot.getAttribute('data-idx')) || 0;
        renderLightboxSlide();
      });
    }
    if (closeBtn) {
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeLightbox();
      });
    }

    lightbox.addEventListener('click', (e) => {
      if (e.target === lightbox) closeLightbox();
    });

    if (stage) {
      stage.addEventListener('touchstart', (e) => {
        if (e.touches && e.touches.length === 1) {
          touchStartX = e.touches[0].clientX;
        }
      }, { passive: true });
      stage.addEventListener('touchend', (e) => {
        if (touchStartX === null || !e.changedTouches || !e.changedTouches.length) return;
        const dx = e.changedTouches[0].clientX - touchStartX;
        touchStartX = null;
        if (Math.abs(dx) >= 40) {
          stepLightbox(dx < 0 ? 1 : -1);
        }
      }, { passive: true });
    }

    document.addEventListener('keydown', (e) => {
      if (!lightbox.hidden) {
        if (e.key === 'Escape') {
          closeLightbox();
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          stepLightbox(-1);
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          stepLightbox(1);
          return;
        }
      }
      if (e.key === 'Escape') {
        const modal = document.getElementById('checkoutModal');
        if (modal && modal.classList.contains('is-open')) {
          closeCheckoutModal();
          return;
        }
        if (sidebarOpen && window.innerWidth < 1100) {
          closeCartSidebar(true);
        }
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

  const RANDOM_PACK_NAMES = [
    'Combo Patas Felices ✨',
    'El Pack del Día 🎉',
    'Mix Sorpresa Trapillo 🐾',
    'Combo Fiesta Mascotera 🌟',
    'Sorpresa Vicky 💕',
  ];

  function calcularStockTotalDisponible() {
    return catalogo.reduce((acc, item) => acc + maxPermitidoPara(item.codigo), 0);
  }

  function actualizarBotonesRuleta() {
    const btns = Array.from(document.querySelectorAll('#packRandomBox .roulette-size-btn'));
    if (!btns.length) return;
    const stockTotal = calcularStockTotalDisponible();

    let mejorDisponible = null;
    btns.forEach((btn) => {
      const units = Number(btn.getAttribute('data-units')) || 0;
      const sinCupo = units > stockTotal;
      btn.disabled = sinCupo;
      btn.title = sinCupo ? `Stock total disponible hoy: ${stockTotal} u.` : '';
      if (!sinCupo) mejorDisponible = units;
    });

    if (mejorDisponible !== null && randomTargetUnits > stockTotal) {
      randomTargetUnits = mejorDisponible;
    }

    btns.forEach((btn) => {
      const units = Number(btn.getAttribute('data-units')) || 0;
      btn.classList.toggle('is-active', !btn.disabled && units === randomTargetUnits);
    });
  }

  function generarPackAleatorio(totalUnidades) {
    const elegibles = catalogo.filter((item) => {
      if (!item || item.activo === false) return false;
      return maxPermitidoPara(item.codigo) > 0;
    });
    if (!elegibles.length) return null;

    const asignado = {};
    let restante = Math.max(3, Number(totalUnidades) || 10);
    let totalReal = 0;

    let guard = 0;
    while (restante > 0 && guard < 400) {
      guard++;
      const candidatos = elegibles.filter((it) => {
        const ya = Number(asignado[it.codigo]) || 0;
        return ya < maxPermitidoPara(it.codigo);
      });
      if (!candidatos.length) break;
      const elegido = candidatos[Math.floor(Math.random() * candidatos.length)];
      asignado[elegido.codigo] = (Number(asignado[elegido.codigo]) || 0) + 1;
      restante--;
      totalReal++;
    }
    if (totalReal < 3) return null;

    const titulo = RANDOM_PACK_NAMES[Math.floor(Math.random() * RANDOM_PACK_NAMES.length)];
    const tier = obtenerTier(totalReal);
    let totalEstimado = 0;
    Object.keys(asignado).forEach((cod) => {
      const it = catalogoByCode[cod];
      if (it) totalEstimado += asignado[cod] * precioTramoItem(it, tier);
    });

    return {
      titulo: titulo,
      solicitadas: Number(totalUnidades) || 10,
      totalUnidades: totalReal,
      items: asignado,
      totalEstimado: totalEstimado,
    };
  }

  function mostrarComboEnRuleta(combo, spinning) {
    const stage = document.getElementById('rouletteStage');
    const titleEl = document.getElementById('rouletteTitle');
    const priceEl = document.getElementById('roulettePrice');
    const listEl = document.getElementById('rouletteItemsList');
    const stockNoteEl = document.getElementById('rouletteStockNote');
    const respinBtn = document.getElementById('respinPackBtn');
    const confirmBtn = document.getElementById('confirmRandomPackBtn');
    if (!stage || !combo) return;

    stage.hidden = false;
    stage.classList.toggle('is-spinning', Boolean(spinning));
    if (titleEl) titleEl.textContent = `${combo.titulo} (${combo.totalUnidades} u.)`;
    if (priceEl) priceEl.textContent = formatARS(combo.totalEstimado);
    if (listEl) {
      listEl.innerHTML = Object.keys(combo.items)
        .map((cod) => {
          const it = catalogoByCode[cod];
          const nombre = it ? it.producto : cod;
          return `<li>${combo.items[cod]}x ${escapeHtml(nombre)}</li>`;
        })
        .join('');
    }
    if (stockNoteEl) {
      const acotado = !spinning && combo.solicitadas && combo.totalUnidades < combo.solicitadas;
      stockNoteEl.textContent = acotado
        ? `Ajustado al stock total disponible hoy (${combo.totalUnidades} u. en total entre todos los productos).`
        : '';
      stockNoteEl.hidden = !acotado;
    }
    if (respinBtn) respinBtn.hidden = Boolean(spinning);
    if (confirmBtn) confirmBtn.hidden = Boolean(spinning);
  }

  function firmaItemsPack(itemsMap) {
    const limpio = {};
    Object.keys(itemsMap || {}).sort().forEach((k) => {
      const q = Math.max(0, Math.floor(Number(itemsMap[k]) || 0));
      if (q > 0) limpio[k] = q;
    });
    return JSON.stringify(limpio);
  }

  function buscarPackPorItems(itemsMap) {
    const sig = firmaItemsPack(itemsMap);
    return packs.find((pk) => firmaItemsPack(pk.items) === sig) || null;
  }

  function girarRuletaPack() {
    if (rouletteTimer) clearInterval(rouletteTimer);
    const demo = generarPackAleatorio(randomTargetUnits);
    if (!demo) {
      showPackToast('No hay suficiente stock disponible para armar un pack sorpresa.');
      return;
    }

    const wheelSvg = document.getElementById('rouletteWheelSvg');
    if (wheelSvg) wheelSvg.classList.add('is-spinning');

    let ticks = 0;
    const totalTicks = 9;
    mostrarComboEnRuleta(demo, true);
    rouletteTimer = setInterval(() => {
      ticks++;
      const paso = generarPackAleatorio(randomTargetUnits);
      if (ticks >= totalTicks) {
        clearInterval(rouletteTimer);
        rouletteTimer = null;
        if (wheelSvg) wheelSvg.classList.remove('is-spinning');
        pendingRandomPack = paso || demo;
        mostrarComboEnRuleta(pendingRandomPack, false);
        refreshIcons();
      } else if (paso) {
        mostrarComboEnRuleta(paso, true);
      }
    }, 90);
  }

  async function confirmarPackSorpresa() {
    if (!pendingRandomPack) return;
    const combo = pendingRandomPack;
    const existente = buscarPackPorItems(combo.items);
    const tituloUsar = existente ? existente.titulo : combo.titulo;
    const resSuma = sumarItemsAlCarrito(combo.items, tituloUsar);
    if (existente && resSuma.agregadas > 0) {
      showPackToast(`✨ ¡Este mix ya existía (${existente.titulo})! Lo sumamos a tu carrito sin duplicarlo.`);
    }
    if (existente) return;

    const confirmBtn = document.getElementById('confirmRandomPackBtn');
    if (confirmBtn) confirmBtn.disabled = true;
    try {
      const resp = await enviarBackend({
        action: 'guardar_pack_random',
        titulo: combo.titulo,
        items: combo.items,
        website: '',
      });
      if (resp && Array.isArray(resp.packs)) {
        packs = resp.packs;
        if (resp.pack && resp.pack.titulo) {
          packSeleccionado = resp.pack.titulo;
        }
        renderPacks();
      }
    } catch (_) {
      // Si falla la persistencia remota, el mix ya quedó cargado en el carrito
    } finally {
      if (confirmBtn) confirmBtn.disabled = false;
    }
  }

  function esUrlVideo(url) {
    const raw = String(url || '').trim();
    if (!raw) return false;
    return /youtube\.com\/(watch|shorts|embed)|youtu\.be\/|drive\.google\.com\/file\/d\/|\.(mp4|webm|mov)(\?|$)/i.test(raw);
  }

  function construirEmbedVideoHtml(rawUrl, titulo) {
    const url = String(rawUrl || '').trim();
    if (!url) return '';
    const safeTitle = escapeHtml(titulo || 'Video Vicky GurumiS');

    const ytMatch = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/i);
    if (ytMatch && ytMatch[1]) {
      const embedUrl = `https://www.youtube.com/embed/${ytMatch[1]}?rel=0`;
      return `<iframe class="community-video-player" src="${escapeHtml(embedUrl)}" title="${safeTitle}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe>`;
    }

    const driveMatch = url.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/i);
    if (driveMatch && driveMatch[1]) {
      const embedUrl = `https://drive.google.com/file/d/${driveMatch[1]}/preview`;
      return `<iframe class="community-video-player" src="${escapeHtml(embedUrl)}" title="${safeTitle}" allow="autoplay; encrypted-media" allowfullscreen loading="lazy"></iframe>`;
    }

    return `<video class="community-video-player" controls playsinline preload="metadata"><source src="${escapeHtml(url)}"></video>`;
  }

  function renderVideoDestacadoComunidad() {
    const wrap = document.getElementById('comunidadVideoWrap');
    if (!wrap) return;
    const videoUrl = String(configTienda.videoComunidadUrl || '').trim();
    if (!videoUrl) {
      wrap.innerHTML = '';
      wrap.hidden = true;
      return;
    }
    wrap.innerHTML =
      '<div class="community-featured-head"><span>🎬 Mascotas felices disfrutando sus juguetes Vicky GurumiS</span></div>' +
      `<div class="community-video-frame">${construirEmbedVideoHtml(videoUrl, 'Video destacado Vicky GurumiS')}</div>`;
    wrap.hidden = false;
  }

  function renderComunidad() {
    renderVideoDestacadoComunidad();
    const galeria = document.getElementById('comunidadGaleria');
    if (!galeria) return;

    if (!Array.isArray(fotosClientes) || !fotosClientes.length) {
      galeria.innerHTML = '<p class="community-empty">Todavía no hay fotos ni videos publicados. ¡Sé el primero en compartir a tu mascota!</p>';
      return;
    }

    galeria.innerHTML = fotosClientes
      .map((f) => {
        const rawUrl = String(f.urlFoto || '').trim();
        const esVid = f.tipo === 'video' || esUrlVideo(rawUrl);
        const titulo = f.mascota ? `${f.nombre} y ${f.mascota}` : f.nombre;
        const caption = [titulo, f.comentario].filter(Boolean).join(' — ');
        const mediaHtml = esVid
          ? `<div class="community-card-video-wrap">${construirEmbedVideoHtml(rawUrl, caption || 'Video Vicky GurumiS')}</div>`
          : `<img src="${escapeHtml(optimizarUrlFoto(rawUrl))}" alt="${escapeHtml(caption || 'Mascota Vicky GurumiS')}" class="js-lightbox-img">`;
        return `
          <article class="community-card">
            ${mediaHtml}
            <div class="community-card-body">
              <div class="community-card-author">${escapeHtml(titulo || 'Cliente feliz')}</div>
              ${f.comentario ? `<p class="community-card-note">${escapeHtml(f.comentario)}</p>` : ''}
            </div>
          </article>
        `;
      })
      .join('');
  }

  function detectarTipoVideo(file) {
    const mime = String((file && file.type) || '').trim().toLowerCase();
    const name = String((file && file.name) || '').trim().toLowerCase();
    if (mime === 'video/mp4' || mime === 'video/webm' || mime === 'video/quicktime') return mime;
    if (mime.indexOf('video/') === 0) return 'video/mp4';
    if (/\.webm$/i.test(name)) return 'video/webm';
    if (/\.mov$/i.test(name)) return 'video/quicktime';
    if (/\.(mp4|m4v|3gp)$/i.test(name)) return 'video/mp4';
    return '';
  }

  function leerVideoComoBase64(file) {
    return new Promise((resolve, reject) => {
      const maxBytes = 6 * 1024 * 1024;
      if (!file || file.size > maxBytes) {
        reject(new Error('El video supera el máximo de 6 MB. Probá con un clip corto.'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('No se pudo leer el video.'));
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        const base64 = dataUrl.split(',')[1] || '';
        resolve({ base64: base64, mimeType: detectarTipoVideo(file) || 'video/mp4' });
      };
      reader.readAsDataURL(file);
    });
  }

  function comprimirImagenCliente(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Archivo de imagen inválido.'));
        img.onload = () => {
          const maxDim = 900;
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w >= h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          const base64 = dataUrl.split(',')[1] || '';
          resolve({ base64: base64, mimeType: 'image/jpeg' });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function wireEvents() {
    const filtersBar = document.getElementById('catalogFilters');
    if (filtersBar) {
      filtersBar.addEventListener('click', (e) => {
        const viewAllBtn = e.target.closest('#viewAllModelsBtn');
        if (viewAllBtn) {
          toggleVerTodosLosModelos();
          return;
        }
        const jumpBtn = e.target.closest('.quick-jump-btn[data-jump]');
        if (jumpBtn) {
          const targetId = jumpBtn.getAttribute('data-jump');
          const targetEl = targetId ? document.getElementById(targetId) : null;
          if (targetEl && typeof targetEl.scrollIntoView === 'function') {
            targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
          return;
        }
        const btn = e.target.closest('.filter-pill');
        if (!btn) return;
        const sortMode = btn.getAttribute('data-sort') || 'az';
        if (sortMode === currentSort && !selectedProductCode) return;
        currentSort = sortMode;
        selectedProductCode = '';
        filtersBar.querySelectorAll('.filter-pill').forEach((p) => {
          p.classList.toggle('is-active', p === btn);
        });
        renderCatalogo();
        actualizarUI();
      });
    }

    const randomBox = document.getElementById('packRandomBox');
    if (randomBox) {
      randomBox.addEventListener('click', (e) => {
        const sizeBtn = e.target.closest('.roulette-size-btn');
        if (!sizeBtn) return;
        randomTargetUnits = Number(sizeBtn.getAttribute('data-units')) || 10;
        randomBox.querySelectorAll('.roulette-size-btn').forEach((b) => {
          b.classList.toggle('is-active', b === sizeBtn);
        });
      });
    }

    const spinBtn = document.getElementById('spinPackBtn');
    if (spinBtn) spinBtn.addEventListener('click', girarRuletaPack);
    const respinBtn = document.getElementById('respinPackBtn');
    if (respinBtn) respinBtn.addEventListener('click', girarRuletaPack);
    const confirmRandomBtn = document.getElementById('confirmRandomPackBtn');
    if (confirmRandomBtn) confirmRandomBtn.addEventListener('click', confirmarPackSorpresa);

    const toggleFotoBtn = document.getElementById('toggleFotoClienteBtn');
    const fotoForm = document.getElementById('fotoClienteForm');
    if (toggleFotoBtn && fotoForm) {
      toggleFotoBtn.addEventListener('click', () => {
        fotoForm.hidden = !fotoForm.hidden;
      });
    }

    if (fotoForm) {
      fotoForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const hp = (document.getElementById('fcWebsiteHp')?.value || '').trim();
        if (hp !== '') return;

        const statusEl = document.getElementById('fcStatusMsg');
        const submitFc = document.getElementById('fcSubmitBtn');
        const setFcStatus = (txt, isErr) => {
          if (!statusEl) return;
          statusEl.textContent = txt;
          statusEl.classList.toggle('is-error', Boolean(isErr));
          statusEl.hidden = !txt;
        };

        const nombre = (document.getElementById('fcNombre')?.value || '').trim();
        const mascota = (document.getElementById('fcMascota')?.value || '').trim();
        const comentario = (document.getElementById('fcComentario')?.value || '').trim();
        const fileInput = document.getElementById('fcArchivo');
        const file = fileInput && fileInput.files ? fileInput.files[0] : null;

        if (!nombre || !file) {
          setFcStatus('Completá tu nombre y elegí una foto o video de tu mascota.', true);
          return;
        }

        const esVideoArchivo = Boolean(detectarTipoVideo(file));
        if (submitFc) submitFc.disabled = true;
        setFcStatus(esVideoArchivo ? 'Subiendo video...' : 'Subiendo foto...', false);
        try {
          const mediaPayload = esVideoArchivo
            ? await leerVideoComoBase64(file)
            : await comprimirImagenCliente(file);
          const resp = await enviarBackend({
            action: 'subir_foto_cliente',
            nombre: nombre,
            mascota: mascota,
            comentario: comentario,
            base64: mediaPayload.base64,
            mimeType: mediaPayload.mimeType,
            website: hp,
          });
          fotoForm.reset();
          setFcStatus(resp.mensaje || '¡Gracias! Lo recibimos y aparecerá en la galería apenas Vicky lo apruebe.', false);
        } catch (errFc) {
          setFcStatus((errFc && errFc.message) || 'No pudimos subir el archivo en este momento.', true);
        } finally {
          if (submitFc) submitFc.disabled = false;
        }
      });
    }
    const catContainer = document.getElementById('catalogoDinamico');
    if (catContainer) {
      catContainer.addEventListener('click', (e) => {
        const backBtn = e.target.closest('.js-back-sizes');
        if (backBtn) {
          volverATodosLosTamanos();
          return;
        }
        const varBtn = e.target.closest('.js-qty-variant');
        if (varBtn) {
          const code = varBtn.getAttribute('data-code');
          const slot = Number(varBtn.getAttribute('data-slot') || 0);
          const delta = Number(varBtn.getAttribute('data-delta') || 0);
          ajustarCantidadVariante(code, slot, delta);
          return;
        }
        const btn = e.target.closest('.js-qty-item');
        if (btn) {
          const code = btn.getAttribute('data-code');
          const delta = Number(btn.getAttribute('data-delta') || 0);
          ajustarCantidadProducto(code, delta);
          return;
        }
        const selBtn = e.target.closest('.js-select-size');
        if (selBtn) {
          const code = selBtn.getAttribute('data-select-code');
          if (code) seleccionarTamano(code, true);
        }
      });
      catContainer.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const selCard = e.target.closest('.size-selector-card.js-select-size');
        if (!selCard) return;
        e.preventDefault();
        const code = selCard.getAttribute('data-select-code');
        if (code) seleccionarTamano(code, true);
      });
    }

    const headerCartBtn = document.getElementById('headerCartBtn');
    if (headerCartBtn) headerCartBtn.addEventListener('click', toggleCartSidebar);

    const openSidebarFromBarBtn = document.getElementById('openSidebarFromBarBtn');
    if (openSidebarFromBarBtn) openSidebarFromBarBtn.addEventListener('click', openCartSidebar);

    const closeCartSidebarBtn = document.getElementById('closeCartSidebarBtn');
    if (closeCartSidebarBtn) closeCartSidebarBtn.addEventListener('click', () => closeCartSidebar(true));

    const cartSidebarBackdrop = document.getElementById('cartSidebarBackdrop');
    if (cartSidebarBackdrop) cartSidebarBackdrop.addEventListener('click', () => closeCartSidebar(true));

    const clearCartBtn = document.getElementById('clearCartBtn');
    if (clearCartBtn) {
      clearCartBtn.addEventListener('click', () => {
        packSeleccionado = '';
        limpiarCarritoState();
        actualizarUI();
      });
    }

    const sidebarCheckoutBtn = document.getElementById('sidebarCheckoutBtn');
    if (sidebarCheckoutBtn) {
      sidebarCheckoutBtn.addEventListener('click', () => {
        if (window.innerWidth < 1100) closeCartSidebar(false);
        openCheckoutModal();
      });
    }

    const sidebarItemsList = document.getElementById('sidebarItemsList');
    if (sidebarItemsList) {
      sidebarItemsList.addEventListener('click', (e) => {
        const qtyBtn = e.target.closest('.js-sidebar-qty');
        if (qtyBtn) {
          ajustarCantidadVariante(
            qtyBtn.getAttribute('data-code'),
            Number(qtyBtn.getAttribute('data-slot') || 0),
            Number(qtyBtn.getAttribute('data-delta') || 0)
          );
          return;
        }
        const remBtn = e.target.closest('.js-sidebar-remove');
        if (remBtn) {
          const cod = remBtn.getAttribute('data-code');
          const slot = Number(remBtn.getAttribute('data-slot') || 0);
          if (!cod || !catalogoByCode[cod]) return;
          packSeleccionado = '';
          delete cantidadesVariantes[variantKey(cod, slot)];
          syncCantidadesDesdeVariantes();
          actualizarUI();
        }
      });
    }

    const wirePackGridClick = (el) => {
      if (!el) return;
      el.addEventListener('click', (e) => {
        const btn = e.target.closest('.js-apply-pack');
        if (!btn) return;
        const packCode = btn.getAttribute('data-pack-code');
        if (packCode) applyPackByCode(packCode);
      });
    };
    wirePackGridClick(document.getElementById('packsDinamicos'));
    wirePackGridClick(document.getElementById('packsRandomDinamicos'));

    const quickJumpNav = document.getElementById('quickJumpNav');
    if (quickJumpNav) {
      quickJumpNav.addEventListener('click', (e) => {
        const jumpBtn = e.target.closest('.quick-jump-btn');
        if (!jumpBtn) return;
        const targetId = jumpBtn.getAttribute('data-jump');
        let el = targetId ? document.getElementById(targetId) : null;
        if (targetId === 'packsRandomSection' && (!el || el.hidden)) {
          el = document.getElementById('packRandomBox');
          showPackToast('🎲 ¡Girá la ruleta para crear el primer pack ganador!');
        } else if (targetId === 'packsFijosWrap' && (!el || el.hidden)) {
          el = document.getElementById('packRandomBox');
        }
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    }

    const packFiltersBar = document.getElementById('packsRandomFilters');
    if (packFiltersBar) {
      packFiltersBar.addEventListener('click', (e) => {
        const btn = e.target.closest('.filter-pill');
        if (!btn) return;
        const sortMode = btn.getAttribute('data-pack-sort') || 'recientes';
        if (sortMode === currentPackSort) return;
        currentPackSort = sortMode;
        packFiltersBar.querySelectorAll('.filter-pill').forEach((p) => {
          p.classList.toggle('is-active', p === btn);
        });
        renderPacks();
      });
    }

    const stockCriticoModal = document.getElementById('stockCriticoModal');
    const stockCriticoCloseBtn = document.getElementById('stockCriticoCloseBtn');
    const stockCriticoCancelBtn = document.getElementById('stockCriticoCancelBtn');
    const stockCriticoConfirmBtn = document.getElementById('stockCriticoConfirmBtn');
    const stockCriticoRecsGrid = document.getElementById('stockCriticoRecsGrid');

    if (stockCriticoCloseBtn) stockCriticoCloseBtn.addEventListener('click', cerrarModalStockCritico);
    if (stockCriticoCancelBtn) stockCriticoCancelBtn.addEventListener('click', cerrarModalStockCritico);
    if (stockCriticoModal) {
      stockCriticoModal.addEventListener('click', (e) => {
        if (e.target === stockCriticoModal) cerrarModalStockCritico();
      });
    }
    if (stockCriticoConfirmBtn) {
      stockCriticoConfirmBtn.addEventListener('click', () => {
        const pending = pendingStockAdd;
        cerrarModalStockCritico();
        if (!pending) return;
        stockCriticoConfirmados[pending.code] = true;
        aplicarAjusteCantidadVariante(pending.code, pending.slot, pending.delta);
      });
    }
    if (stockCriticoRecsGrid) {
      stockCriticoRecsGrid.addEventListener('click', (e) => {
        const btn = e.target.closest('.js-pick-rec-product');
        if (!btn) return;
        const uid = btn.getAttribute('data-rec-uid');
        cerrarModalStockCritico();
        if (uid) seleccionarTamano(uid, true);
      });
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && stockCriticoModal && stockCriticoModal.classList.contains('is-open')) {
        cerrarModalStockCritico();
      }
    });

    const openBtn = document.getElementById('openCheckoutBtn');
    if (openBtn) {
      openBtn.addEventListener('click', openCheckoutModal);
    }

    const closeBtn = document.getElementById('closeCheckoutBtn');
    if (closeBtn) {
      closeBtn.addEventListener('click', closeCheckoutModal);
    }

    const modalOverlay = document.getElementById('checkoutModal');
    if (modalOverlay) {
      modalOverlay.addEventListener('click', (e) => {
        if (e.target !== modalOverlay) return;
        const successEl = document.getElementById('successScreen');
        if (successEl && !successEl.hidden) return;
        closeCheckoutModal();
      });
    }

    const reopenPendingBtn = document.getElementById('reopenPendingOrderBtn');
    if (reopenPendingBtn) {
      reopenPendingBtn.addEventListener('click', () => {
        const ultimo = leerUltimoPedidoConfirmado();
        if (!ultimo) {
          actualizarBannerUltimoPedido();
          return;
        }
        const modal = document.getElementById('checkoutModal');
        if (!modal) return;
        limpiarErrorFormulario();
        modal.classList.add('is-open');
        modal.setAttribute('aria-hidden', 'false');
        mostrarExitoMascotas(
          ultimo.resumenTexto,
          ultimo.titulo || '⏳ ¡Solicitud de pedido registrada (Pendiente de pago)!',
          ultimo.bajada || '',
          ultimo.emailNota || '',
          ultimo.datosPago || null
        );
      });
    }

    const dismissPendingBtn = document.getElementById('dismissPendingOrderBtn');
    if (dismissPendingBtn) {
      dismissPendingBtn.addEventListener('click', () => {
        limpiarUltimoPedidoConfirmado();
      });
    }

    wireCopy('copyOrderBtn', () => ultimoResumenMascotas);

    const copyAliasBtn = document.getElementById('copyAliasBtn');
    if (copyAliasBtn) {
      copyAliasBtn.addEventListener('click', async () => {
        if (!lastAliasPago) return;
        try {
          await navigator.clipboard.writeText(lastAliasPago);
          copyAliasBtn.textContent = '✅ ¡Copiado!';
          setTimeout(() => {
            copyAliasBtn.textContent = '📋 Copiar Alias';
          }, 2000);
        } catch (_) {
          copyAliasBtn.textContent = 'No se pudo copiar';
        }
      });
    }

    const newOrderBtn = document.getElementById('newOrderBtn');
    if (newOrderBtn) {
      newOrderBtn.addEventListener('click', () => {
        packSeleccionado = '';
        limpiarCarritoState();
        const form = document.getElementById('orderForm');
        const successEl = document.getElementById('successScreen');
        if (form) {
          form.reset();
          form.hidden = false;
        }
        if (successEl) successEl.hidden = true;
        limpiarErrorFormulario();
        limpiarUltimoPedidoConfirmado();
        closeCheckoutModal();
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

        const cliente = (document.getElementById('cliente')?.value || '').trim();
        if (cliente.length < 3 || !(/[a-zA-ZáéíóúÁÉÍÓÚñÑ]{2,}/.test(cliente))) {
          mostrarErrorFormulario('Ingresá un nombre o tienda válido (al menos 3 letras).');
          return;
        }

        const dniRaw = (document.getElementById('clienteDni')?.value || '').trim();
        const dniDigitos = dniRaw.replace(/\D/g, '');
        if (dniDigitos.length < 7 || dniDigitos.length > 11) {
          mostrarErrorFormulario('Ingresá un DNI válido (7 a 8 dígitos, o CUIT/CUIL de 11 dígitos) para cerrar el pedido.');
          return;
        }

        const contacto = (document.getElementById('contacto')?.value || '').trim();
        const digitosContacto = contacto.replace(/\D/g, '');
        const esTelefono = digitosContacto.length >= 8 && digitosContacto.length <= 15;
        if (!esTelefono) {
          mostrarErrorFormulario('Ingresá tu número de celular / WhatsApp (entre 8 y 15 dígitos) para cerrar el pedido.');
          return;
        }

        const clienteEmail = (document.getElementById('clienteEmail')?.value || '').trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clienteEmail)) {
          mostrarErrorFormulario('Ingresá un email válido para enviarte la copia de tu pedido.');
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

        const itemsPedidos = getVariantesActivas().map((v) => ({
          codigo: v.codigo,
          modelo: v.modelo,
          fotoSlot: v.slot,
          fotoUrl: v.fotoUrl,
          producto: v.item.producto,
          etiqueta: v.item.etiqueta || '',
          categoria: v.item.categoria || '',
          cantidad: v.cantidad,
        }));

        const otroTxt = (document.getElementById('otrosProductos')?.value || '').trim();
        const adicionalesPartes = info.adicionalesLista ? info.adicionalesLista.slice() : [];
        if (otroTxt) adicionalesPartes.push(`Nota: ${otroTxt}`);
        const payload = {
          origen: 'mascotas_trapillo',
          cliente: cliente,
          dni: dniDigitos,
          contacto: contacto,
          email: clienteEmail,
          tipoCombo: describirModalidad(info),
          items: itemsPedidos,
          cantP: info.cantP,
          cantM: info.cantM,
          cantG: info.cantG,
          cantGG: info.cantGG,
          adicionalesTexto: adicionalesPartes.length ? adicionalesPartes.join(' | ') : 'Ninguno',
          notaUsuario: otroTxt,
          montoAdicional: info.montoAdicional,
          tieneDemora: info.tieneDemora,
          totalEstimado: info.totalGeneral,
          websiteHp: websiteHp,
        };

        setLoading(true);
        try {
          const resp = await enviarBackend(payload);
          setLoading(false);

          if (resp.demoraDiasHabiles) {
            aplicarConfigTienda({ demoraDiasHabiles: resp.demoraDiasHabiles });
          }

          try {
            localStorage.setItem('vicky_last_order_ts', String(Date.now()));
          } catch (_) {
            // Sin localStorage
          }

          const tieneDemoraEfectiva = resp.tieneDemora !== undefined ? Boolean(resp.tieneDemora) : info.tieneDemora;
          const resumen = construirResumenMascotas(
            Object.assign({}, payload, { notaUsuario: otroTxt, tieneDemora: tieneDemoraEfectiva }),
            info,
            resp.pedidoId,
            resp.datosPago || null
          );

          if (Array.isArray(resp.catalogo)) {
            aplicarCatalogo(resp.catalogo, resp.packs, null, resp.demoraDiasHabiles ? { demoraDiasHabiles: resp.demoraDiasHabiles } : null);
          }

          // Vaciar el carrito automáticamente apenas se registra el pedido para evitar envíos repetidos
          packSeleccionado = '';
          lastCelebratedTierPct = 0;
          limpiarCarritoState();
          orderForm.reset();
          closeCartSidebar(false);
          actualizarUI();

          const emailNota = resp.emailClienteEnviado
            ? `📧 Te enviamos copia con los datos de pago a ${clienteEmail} (y a nuestra tienda). Tocá el botón verde para enviar el pedido y adjuntar el comprobante por WhatsApp.`
            : (resp.esperandoRuleta
              ? `🎲 ¡Girá la ruleta arriba para descubrir tu premio y recibir un único email en ${clienteEmail} con tu pedido completo y los datos para transferir!`
              : `Tocá el botón verde para enviar tu pedido y adjuntar el comprobante por WhatsApp al +54 9 351 218-2548.`);

          const tituloExito = '⏳ ¡Solicitud de pedido registrada (Pendiente de pago)!';
          const txtDemoraExito = textoDemoraHabiles();
          const bajadaExito = tieneDemoraEfectiva
            ? `Tu solicitud${resp.pedidoId ? ` #${resp.pedidoId}` : ''} quedó en estado Pendiente de pago. Incluye modelos sin stock inmediato (su preparación llevará ${txtDemoraExito} a partir de la imputación del pago). Apenas nos envíes el comprobante y acreditemos tu transferencia, te confirmamos el pago e inicio de preparación por email (y al entregar te enviamos tu factura).`
            : `Tu solicitud${resp.pedidoId ? ` #${resp.pedidoId}` : ''} quedó en estado Pendiente de pago. ¡Todo tu pedido tiene stock disponible (sin demora de elaboración)! Apenas nos envíes el comprobante y acreditemos tu transferencia, coordinamos la entrega/envío por email (y al entregar te enviamos tu factura).`;

          guardarUltimoPedidoConfirmado({
            pedidoId: resp.pedidoId || '',
            resumenTexto: resumen,
            titulo: tituloExito,
            bajada: bajadaExito,
            emailNota,
            datosPago: resp.datosPago || null,
          });
          actualizarBannerUltimoPedido();

          mostrarExitoMascotas(
            resumen,
            tituloExito,
            bajadaExito,
            emailNota,
            resp.datosPago || null
          );

          // Mostrar ruleta de premio navideña
          if (typeof window.vgMostrarRuletaPremio === 'function') {
            window.vgMostrarRuletaPremio(info.totalGeneral, info.tier.pct, resp.pedidoId || '', {
              cliente: cliente,
              contacto: contacto,
              email: clienteEmail,
              dni: dniDigitos,
            });
          }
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
          mostrarExitoMascotas(
            resumen,
            '💬 ¡Tu pedido está listo para WhatsApp!',
            'No pudimos guardarlo automáticamente en la planilla en este momento; envialo directo por WhatsApp para recibir los datos de pago.',
            '',
            null
          );
        }
      });
    }
  }

  function aplicarConfigTienda(cfg) {
    if (!cfg || typeof cfg !== 'object') return;
    if (Array.isArray(cfg.escalasDescuento) && cfg.escalasDescuento.length > 0) {
      const limpias = cfg.escalasDescuento
        .map((t) => ({
          min: Math.max(1, Math.floor(Number(t.min) || 0)),
          pct: Math.max(1, Math.min(95, Math.round(Number(t.pct) || 0))),
          key: String(t.key || '').trim() || 'base',
        }))
        .filter((t) => t.min > 0 && t.pct > 0)
        .sort((a, b) => b.min - a.min);
      if (limpias.length > 0) {
        tramosDescuento = limpias;
        escalasCargadasDesdeSheet = true;
      }
    }
    const dias = Math.max(7, Math.floor(Number(cfg.demoraDiasHabiles) || 7));
    configTienda = {
      demoraDiasHabiles: dias,
      mensajeDemora: String(cfg.mensajeDemora || ''),
      videoComunidadUrl: cfg.videoComunidadUrl !== undefined
        ? String(cfg.videoComunidadUrl || '').trim()
        : String(configTienda.videoComunidadUrl || '').trim(),
    };
    const lblTop = document.getElementById('demoraDiasLabel');
    const lblSidebar = document.getElementById('sidebarDelayDays');
    const lblModal = document.getElementById('checkoutDelayDays');
    const txtDias = textoDemoraHabiles();
    if (lblTop) lblTop.textContent = txtDias;
    if (lblSidebar) lblSidebar.textContent = txtDias;
    if (lblModal) lblModal.textContent = txtDias;
    actualizarTextosPromos();
    actualizarAvisosDemoraCarrito(calcularTotales());
    renderVideoDestacadoComunidad();
  }

  function aplicarCatalogo(nuevoCatalogo, nuevosPacks, nuevasFotosClientes, nuevaConfig) {
    if (nuevaConfig) {
      aplicarConfigTienda(nuevaConfig);
    }
    catalogo = Array.isArray(nuevoCatalogo) ? nuevoCatalogo : [];
    catalogoByCode = {};
    catalogoByUid = {};
    const seenUid = {};
    catalogo.forEach((item, idx) => {
      const rawCod = String(item.codigo || ('item_' + idx)).trim();
      const uid = !seenUid[rawCod] ? rawCod : `${rawCod}__${idx}`;
      seenUid[rawCod] = true;
      item._uid = uid;
      catalogoByUid[uid] = item;
      if (!catalogoByCode[item.codigo]) {
        catalogoByCode[item.codigo] = item;
      }
    });
    Object.keys(cantidadesVariantes).forEach((vKey) => {
      const sepIdx = vKey.lastIndexOf('::');
      const cod = sepIdx !== -1 ? vKey.slice(0, sepIdx) : vKey;
      const item = catalogoByCode[cod];
      if (!item || item.activo === false) {
        delete cantidadesVariantes[vKey];
      }
    });
    syncCantidadesDesdeVariantes();
    catalogo.forEach((item) => {
      const total = Number(cantidades[item.codigo]) || 0;
      const maxK = maxPermitidoPara(item.codigo);
      if (total > maxK) {
        const prefix = `${item.codigo}::`;
        let rem = total - maxK;
        Object.keys(cantidadesVariantes).forEach((vKey) => {
          if (rem <= 0 || vKey.indexOf(prefix) !== 0) return;
          const q = Number(cantidadesVariantes[vKey]) || 0;
          const take = Math.min(q, rem);
          if (q - take > 0) cantidadesVariantes[vKey] = q - take;
          else delete cantidadesVariantes[vKey];
          rem -= take;
        });
      }
    });
    syncCantidadesDesdeVariantes();
    if (Array.isArray(nuevosPacks)) {
      packs = nuevosPacks;
    }
    if (Array.isArray(nuevasFotosClientes)) {
      fotosClientes = nuevasFotosClientes;
      renderComunidad();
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
        <button type="button" id="retryCatalogBtn" class="btn-outline">🔄 Reintentar</button>
        <a href="${buildWhatsAppUrl('Hola! Quiero consultar la lista de precios y stock actualizados 🐾')}"
          target="_blank" rel="noopener" class="btn-checkout">💬 Consultar por WhatsApp</a>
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

  const CATALOGO_CACHE_KEY = 'vicky_catalogo_live_v3';
  const CATALOGO_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

  function leerCacheCatalogoLive() {
    try {
      const raw = localStorage.getItem(CATALOGO_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.catalogo) || !parsed.catalogo.length) return null;
      if (parsed.ts && (Date.now() - Number(parsed.ts)) > CATALOGO_CACHE_TTL_MS) return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function guardarCacheCatalogoLive(data) {
    try {
      localStorage.setItem(CATALOGO_CACHE_KEY, JSON.stringify({
        ts: Date.now(),
        catalogo: Array.isArray(data.catalogo) ? data.catalogo : [],
        packs: Array.isArray(data.packs) ? data.packs : [],
        fotosClientes: Array.isArray(data.fotosClientes) ? data.fotosClientes : [],
        configTienda: data.configTienda || null,
      }));
    } catch (_) {
      // Sin espacio en localStorage
    }
  }

  function firmaDatosCatalogo(cat, pks, fotos, cfg) {
    try {
      return JSON.stringify({
        c: Array.isArray(cat) ? cat : [],
        p: Array.isArray(pks) ? pks : [],
        f: Array.isArray(fotos) ? fotos : [],
        g: cfg || null,
      });
    } catch (_) {
      return '';
    }
  }

  async function cargarCatalogoDesdeSheet() {
    let firmaPintada = '';
    const cached = leerCacheCatalogoLive();

    // 1. Si hay caché de la última visita en vivo, pintar al instante (0 ms en F5) sin spinner ni precios viejos
    if (cached) {
      mostrarEstadoCatalogo('ok', '');
      aplicarCatalogo(cached.catalogo, cached.packs || [], cached.fotosClientes || [], cached.configTienda || null);
      firmaPintada = firmaDatosCatalogo(cached.catalogo, cached.packs || [], cached.fotosClientes || [], cached.configTienda || null);
    } else {
      mostrarEstadoCatalogo('loading', 'Cargando catálogo, precios y stock actualizados desde nuestra planilla...');
    }

    // 2. Consultar EN VIVO a Google Sheets / Apps Script en segundo plano y actualizar solo si hubo cambios
    const remoteData = await fetchJsonConTimeout(CONFIG.APPS_SCRIPT_WEBHOOK_URL + '?action=catalogo', 10000);
    if (remoteData && remoteData.status === 'ok' && Array.isArray(remoteData.catalogo) && remoteData.catalogo.length > 0) {
      guardarCacheCatalogoLive(remoteData);
      const nuevaFirma = firmaDatosCatalogo(remoteData.catalogo, remoteData.packs || [], remoteData.fotosClientes || [], remoteData.configTienda || null);
      if (!firmaPintada || nuevaFirma !== firmaPintada) {
        mostrarEstadoCatalogo('ok', '');
        aplicarCatalogo(remoteData.catalogo, remoteData.packs || [], remoteData.fotosClientes || [], remoteData.configTienda || null);
      }
      return;
    }

    if (firmaPintada) {
      return;
    }

    // 3. Respaldo offline desde catalogo.json solo en primera visita sin caché si Apps Script no respondió
    const versionMinuto = Math.floor(Date.now() / 60000);
    const localData = await fetchJsonConTimeout(`assets/data/catalogo.json?v=${versionMinuto}`, 4000);
    if (localData && localData.status === 'ok' && Array.isArray(localData.catalogo) && localData.catalogo.length > 0) {
      mostrarEstadoCatalogo('ok', '');
      aplicarCatalogo(localData.catalogo, localData.packs || [], localData.fotosClientes || [], localData.configTienda || null);
      return;
    }

    if (remoteData && remoteData.status === 'ok') {
      aplicarCatalogo([], remoteData.packs || [], remoteData.fotosClientes || [], remoteData.configTienda || null);
      mostrarEstadoCatalogo(
        'error',
        'No hay productos activos cargados en el catálogo en este momento.'
      );
      return;
    }

    mostrarEstadoCatalogo(
      'error',
      'No pudimos conectar con la lista de precios en vivo. Intentá reintentar o consultanos por WhatsApp.'
    );
  }

  document.addEventListener('DOMContentLoaded', () => {
    refreshIcons();
    initLightbox();
    wireEvents();
    actualizarBannerUltimoPedido();
    actualizarTextosPromos();
    actualizarUI();
    cargarCatalogoDesdeSheet();
    initPrizeRoulette();
  });

  /* ==========================================================================
     Ruleta de Premio Navideña
     Función completamente independiente — no modifica ninguna lógica existente.
     Se llama desde mostrarExitoMascotas() via window.vgMostrarRuletaPremio()
     ========================================================================== */
  function initPrizeRoulette() {

    // Tablas de sectores por nivel
    // type: 'pct' = descuento sobre este pedido | 'coupon' = cupón futuro | 'toy' = juguete P | 'respin' | 'none'
    const NIVELES = {
      1: [ // < $8.000
        { id: 'off5_hoy',  emoji: '🎉', label: '5% OFF este pedido',          prob: 0.11, type: 'pct',    val: 0.05, cap: 400   },
        { id: 'cup5',      emoji: '🏷️', label: 'Cupón 5% próx. compra',       prob: 0.33, type: 'coupon', val: 0.05, cap: 2000  },
        { id: 'cup8',      emoji: '🏷️', label: 'Cupón 8% próx. compra',       prob: 0.22, type: 'coupon', val: 0.08, cap: 2000  },
        { id: 'cup10ref',  emoji: '🏷️', label: 'Cupón 10% para un referido',  prob: 0.22, type: 'coupon', val: 0.10, cap: 2500  },
        { id: 'respin',    emoji: '🔄', label: 'Tirá de nuevo',                prob: 0.12, type: 'respin'                        },
      ],
      2: [ // $8.000 – $24.999
        { id: 'off5_hoy',  emoji: '🎉', label: '5% OFF este pedido',          prob: 0.17, type: 'pct',    val: 0.05, cap: 1500  },
        { id: 'off7_hoy',  emoji: '🎊', label: '7% OFF este pedido',          prob: 0.11, type: 'pct',    val: 0.07, cap: 2000  },
        { id: 'cup5',      emoji: '🏷️', label: 'Cupón 5% próx. compra',       prob: 0.23, type: 'coupon', val: 0.05, cap: 2000  },
        { id: 'cup8',      emoji: '🏷️', label: 'Cupón 8% próx. compra',       prob: 0.17, type: 'coupon', val: 0.08, cap: 2000  },
        { id: 'cup10ref',  emoji: '🏷️', label: 'Cupón 10% para un referido',  prob: 0.15, type: 'coupon', val: 0.10, cap: 2500  },
        { id: 'nada',      emoji: '🐾', label: '¡Seguí participando!',        prob: 0.06, type: 'none'                           },
        { id: 'respin',    emoji: '🔄', label: 'Tirá de nuevo',                prob: 0.11, type: 'respin'                        },
      ],
      3: [ // $25.000+ minorista (tier.pct === 0)
        { id: 'off5_hoy',  emoji: '🎉', label: '5% OFF este pedido',          prob: 0.09, type: 'pct',    val: 0.05, cap: 1500  },
        { id: 'off7_hoy',  emoji: '🎊', label: '7% OFF este pedido',          prob: 0.06, type: 'pct',    val: 0.07, cap: 2000  },
        { id: 'off10_hoy', emoji: '🎁', label: '10% OFF este pedido',         prob: 0.04, type: 'pct',    val: 0.10, cap: 2500  },
        { id: 'toyP',      emoji: '🎀', label: '¡Juguete P de regalo!',       prob: 0.15, type: 'toy'                           },
        { id: 'cup5',      emoji: '🏷️', label: 'Cupón 5% próx. compra',       prob: 0.24, type: 'coupon', val: 0.05, cap: 2000  },
        { id: 'cup8',      emoji: '🏷️', label: 'Cupón 8% próx. compra',       prob: 0.18, type: 'coupon', val: 0.08, cap: 2000  },
        { id: 'cup10ref',  emoji: '🏷️', label: 'Cupón 10% para un referido',  prob: 0.14, type: 'coupon', val: 0.10, cap: 2500  },
        { id: 'respin',    emoji: '🔄', label: 'Tirá de nuevo',                prob: 0.10, type: 'respin'                        },
      ],
      4: [ // $25.000+ mayorista (tier.pct > 0) — sin % OFF este pedido
        { id: 'toyP',      emoji: '🎀', label: '¡Juguete P de regalo!',       prob: 0.15, type: 'toy'                           },
        { id: 'cup5',      emoji: '🏷️', label: 'Cupón 5% próx. compra',       prob: 0.33, type: 'coupon', val: 0.05, cap: 2000  },
        { id: 'cup8',      emoji: '🏷️', label: 'Cupón 8% próx. compra',       prob: 0.24, type: 'coupon', val: 0.08, cap: 2000  },
        { id: 'cup10ref',  emoji: '🏷️', label: 'Cupón 10% para un referido',  prob: 0.18, type: 'coupon', val: 0.10, cap: 2500  },
        { id: 'respin',    emoji: '🔄', label: 'Tirá de nuevo',                prob: 0.10, type: 'respin'                        },
      ],
    };

    // Colores de sectores para el SVG de la rueda
    const SECTOR_COLORS = ['#C93B4B','#F4C77B','#4E876E','#C9B2D9','#E27387','#FAD4A0','#A82D3B','#EBF4F0','#D05F74'];

    function elegirNivel(totalGeneral, tierPct) {
      if (totalGeneral >= 25000) return tierPct > 0 ? 4 : 3;
      if (totalGeneral >= 8000) return 2;
      return 1;
    }

    function tablaSinRespin(sectores) {
      const sin = sectores.filter((s) => s.type !== 'respin');
      const suma = sin.reduce((a, s) => a + s.prob, 0);
      return sin.map((s) => Object.assign({}, s, { prob: s.prob / suma }));
    }

    function girarRandom(sectores) {
      const r = Math.random();
      let acum = 0;
      for (const s of sectores) {
        acum += s.prob;
        if (r < acum) return s;
      }
      return sectores[sectores.length - 1];
    }

    function generarCodigoCupon(pedidoId, sectorId) {
      const tag = sectorId.replace(/_/g, '').toUpperCase().slice(0, 8);
      const pid = String(pedidoId || '').replace(/[^A-Z0-9]/gi, '').slice(-8).toUpperCase();
      return 'VG-' + (pid || Date.now().toString(36).toUpperCase()) + '-' + tag;
    }

    function describirPremio(sector, totalGeneral, pedidoId) {
      const descuento = sector.type === 'pct'
        ? Math.min(Math.round(totalGeneral * sector.val), sector.cap || 99999)
        : null;

      const expDias = sector.exp || 45;
      const fecha = new Date();
      fecha.setDate(fecha.getDate() + expDias);
      const expFmt = fecha.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });

      switch (sector.type) {
        case 'pct':
          return {
            titulo: `${sector.label} — te ahorrás $${descuento.toLocaleString('es-AR')}`,
            desc: `Vicky te aplica este descuento al recibir tu comprobante. ¡Ya está incluido en tu pedido!`,
            codigo: null,
          };
        case 'toy':
          return {
            titulo: '🎀 ¡Ganaste un juguete P de regalo!',
            desc: 'Vicky sumará un juguete Pequeño al preparar tu pedido. ¡Sorpresa para tu mascota!',
            codigo: null,
          };
        case 'coupon': {
          const codigo = generarCodigoCupon(pedidoId, sector.id);
          return {
            titulo: sector.label,
            desc: `Válido para tu próxima compra (mín. $8.000, no acumulable con descuentos por cantidad, vence ${expFmt}). Presentalo por WhatsApp al hacer tu próximo pedido.`,
            codigo: codigo,
          };
        }
        case 'none':
          return {
            titulo: '🐾 ¡Seguí participando!',
            desc: 'Esta vez no salió premio, ¡pero la suerte está de tu lado en el próximo pedido!',
            codigo: null,
          };
        default:
          return { titulo: '', desc: '', codigo: null };
      }
    }

    function dibujarRueda(svgEl, sectores) {
      const cx = 60, cy = 60, r = 54;
      // Limpiar todo menos el círculo exterior y el centro
      while (svgEl.firstChild) svgEl.removeChild(svgEl.firstChild);

      const sinRespin = sectores.filter((s) => s.type !== 'respin');
      const total = sinRespin.reduce((a, s) => a + s.prob, 0);
      let ang = -Math.PI / 2;

      sinRespin.forEach((s, i) => {
        const slice = (s.prob / total) * 2 * Math.PI;
        const x1 = cx + r * Math.cos(ang);
        const y1 = cy + r * Math.sin(ang);
        const x2 = cx + r * Math.cos(ang + slice);
        const y2 = cy + r * Math.sin(ang + slice);
        const large = slice > Math.PI ? 1 : 0;
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', `M${cx},${cy} L${x1},${y1} A${r},${r} 0 ${large},1 ${x2},${y2} Z`);
        path.setAttribute('fill', SECTOR_COLORS[i % SECTOR_COLORS.length]);
        svgEl.appendChild(path);

        // Emoji en el centro del sector
        const midAng = ang + slice / 2;
        const tr = r * 0.65;
        const tx = cx + tr * Math.cos(midAng);
        const ty = cy + tr * Math.sin(midAng);
        const txt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        txt.setAttribute('x', String(tx));
        txt.setAttribute('y', String(ty + 5));
        txt.setAttribute('text-anchor', 'middle');
        txt.setAttribute('font-size', '10');
        txt.textContent = s.emoji || '⭐';
        svgEl.appendChild(txt);

        ang += slice;
      });

      // Borde exterior
      const circ = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circ.setAttribute('cx', '60'); circ.setAttribute('cy', '60'); circ.setAttribute('r', '54');
      circ.setAttribute('fill', 'none'); circ.setAttribute('stroke', '#C93B4B'); circ.setAttribute('stroke-width', '3');
      svgEl.appendChild(circ);

      // Centro
      const centro = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      centro.setAttribute('cx', '60'); centro.setAttribute('cy', '60'); centro.setAttribute('r', '12');
      centro.setAttribute('fill', '#FAF7F2'); centro.setAttribute('stroke', '#C93B4B'); centro.setAttribute('stroke-width', '2');
      svgEl.appendChild(centro);
      const centroTxt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      centroTxt.setAttribute('x', '60'); centroTxt.setAttribute('y', '65');
      centroTxt.setAttribute('text-anchor', 'middle'); centroTxt.setAttribute('font-size', '11');
      centroTxt.textContent = '🎁';
      svgEl.appendChild(centroTxt);
    }

    function animarRueda(svgEl, durMs, vueltasExtra, anguloFinal, cb) {
      const inicio = performance.now();
      const totalAngulo = vueltasExtra * 2 * Math.PI + anguloFinal;
      let rotActual = 0;

      function step(now) {
        const t = Math.min((now - inicio) / durMs, 1);
        // Ease out cubic
        const ease = 1 - Math.pow(1 - t, 3);
        rotActual = ease * totalAngulo;
        svgEl.style.transform = `rotate(${rotActual * 180 / Math.PI}deg)`;
        svgEl.style.transformOrigin = '50% 50%';
        if (t < 1) {
          requestAnimationFrame(step);
        } else {
          cb();
        }
      }
      requestAnimationFrame(step);
    }

    // Exponer función para que mostrarExitoMascotas la llame
    window.vgMostrarRuletaPremio = function(totalGeneral, tierPct, pedidoId, clienteDatos) {
      const wrap = document.getElementById('prizeRouletteWrap');
      const spinBtn = document.getElementById('spinPrizeBtn');
      const resultEl = document.getElementById('prizeResult');
      const resultIcon = document.getElementById('prizeResultIcon');
      const resultTitle = document.getElementById('prizeResultTitle');
      const resultDesc = document.getElementById('prizeResultDesc');
      const resultCode = document.getElementById('prizeResultCode');
      const svgEl = document.getElementById('prizeRouletteWheelSvg');
      if (!wrap || !spinBtn || !svgEl) return;

      const nivel = elegirNivel(totalGeneral, tierPct);
      const sectores = NIVELES[nivel];
      let yaGiro = false;

      dibujarRueda(svgEl, sectores);
      svgEl.style.transform = '';
      spinBtn.disabled = false;
      if (resultEl) resultEl.hidden = true;
      wrap.hidden = false;

      requestAnimationFrame(() => {
        const overlay = document.getElementById('checkoutModal');
        const modalCard = overlay ? overlay.querySelector('.modal-card') : null;
        if (overlay) overlay.scrollTop = 0;
        if (modalCard) modalCard.scrollTop = 0;
        if (typeof wrap.scrollIntoView === 'function') {
          wrap.scrollIntoView({ block: 'start', behavior: 'auto' });
        }
      });

      const datosContacto = clienteDatos && typeof clienteDatos === 'object' ? clienteDatos : {};
      const cliNombre = String(datosContacto.cliente || document.getElementById('cliente')?.value || '').trim();
      const cliContacto = String(datosContacto.contacto || document.getElementById('contacto')?.value || '').trim();
      const cliEmail = String(datosContacto.email || document.getElementById('clienteEmail')?.value || '').trim();

      spinBtn.onclick = function onSpin() {
        if (yaGiro) return;
        yaGiro = true;
        spinBtn.disabled = true;

        // Elegir resultado
        let resultado = girarRandom(sectores);
        let esPrimerRespin = resultado.type === 'respin';
        if (esPrimerRespin) {
          resultado = girarRandom(tablaSinRespin(sectores));
        }

        // Calcular ángulo final apuntando al sector ganador
        const sinRespin = sectores.filter((s) => s.type !== 'respin');
        const totalProb = sinRespin.reduce((a, s) => a + s.prob, 0);
        let angAcum = 0;
        let angSector = 0;
        for (const s of sinRespin) {
          const slice = (s.prob / totalProb) * 2 * Math.PI;
          if (s.id === resultado.id) {
            angSector = angAcum + slice / 2;
            break;
          }
          angAcum += slice;
        }
        // El puntero apunta a -PI/2 (donde empieza el primer sector): rotar (2*PI - angSector) alinea el centro ganador bajo el puntero
        const anguloFinal = (2 * Math.PI - angSector) % (2 * Math.PI);

        animarRueda(svgEl, 3200, 5, anguloFinal, () => {
          const info = describirPremio(resultado, totalGeneral, pedidoId);
          if (resultIcon) resultIcon.textContent = resultado.emoji || '🎁';
          if (resultTitle) resultTitle.textContent = info.titulo;
          if (resultDesc) resultDesc.textContent = info.desc;
          if (resultCode) {
            resultCode.textContent = info.codigo || '';
            resultCode.hidden = !info.codigo;
          }
          if (resultEl) resultEl.hidden = false;

          // POST al backend con el resultado
          const descuentoAplicado = resultado.type === 'pct'
            ? Math.min(Math.round(totalGeneral * resultado.val), resultado.cap || 99999)
            : 0;
          if (CONFIG.APPS_SCRIPT_WEBHOOK_URL) {
            fetch(CONFIG.APPS_SCRIPT_WEBHOOK_URL, {
              method: 'POST',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: JSON.stringify({
                action: 'registrar_premio_ruleta',
                pedidoId: pedidoId,
                premioLabel: info.titulo.replace(/^[^\w\s🎉🎊🎁🎀🏷️🔄🐾]+\s*/, ''),
                premioTipo: resultado.id,
                codigoCupon: info.codigo || '',
                totalEstimado: totalGeneral,
                descuentoAplicado: descuentoAplicado,
                cliente: cliNombre,
                contacto: cliContacto,
                email: cliEmail,
              }),
            })
              .then((r) => (r && typeof r.json === 'function' ? r.json() : null))
              .then((data) => {
                if (!data || !data.emailClienteEnviado || !cliEmail) return;
                const emailNoteEl = document.getElementById('successEmailNote');
                if (emailNoteEl) {
                  emailNoteEl.textContent = `📧 ¡Listo! Te enviamos un único email a ${cliEmail} con tu pedido completo, el resultado de tu ruleta y los datos para transferir.`;
                  emailNoteEl.hidden = false;
                }
              })
              .catch(() => {});
          }
        });
      };
    };
  }
})();
