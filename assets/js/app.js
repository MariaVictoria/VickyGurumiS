/* ==========================================================================
   Vicky GurumiS — Tienda Unificada (Amigurumis, Hilados & Mascotas)
   Escala progresiva sin mínimo + Persistencia en Google Sheets (gid=1003) y Drive DB
   ========================================================================== */
(function () {
  'use strict';

  const CONFIG = {
    WHATSAPP_NUMBER: '5493512182548',
    APPS_SCRIPT_WEBHOOK_URL: 'https://script.google.com/macros/s/AKfycbwzAdBw4So-kSncXfNlMBEcXie7hCNIReiDzltiZQeSd-xPmz43D3preihaV6HGJpJD/exec',
  };

  // Escala automática por cantidad total de juguetes (P + M + G + GG):
  //   1–9 u.   -> precio normal por unidad
  //   10–19 u. -> 15% OFF
  //   20+ u.   -> 30% OFF
  const PRECIOS = {
    P:  { base: 2700, off15: 2300, off30: 1900 },
    M:  { base: 3700, off15: 3150, off30: 2600 },
    G:  { base: 6700, off15: 5700, off30: 4700 },
    GG: { base: 8400, off15: 7150, off30: 5900 },
    pelotaChica: 2200,
    pelotaGrande: 3600,
  };

  const LIMITES = {
    MAX_PER_ITEM: 50,
    MAX_TOTAL_ORDER: 100,
    COOLDOWN_SECONDS: 60,
  };

  let packSeleccionado = '';
  const qty = { P: 0, M: 0, G: 0, GG: 0 };
  const extras = { pelotaChica: 0, pelotaGrande: 0 };
  const STOCK = { P: null, M: null, G: null, GG: null, pelotaChica: null, pelotaGrande: null };
  const ACTIVO = { P: true, M: true, G: true, GG: true, pelotaChica: true, pelotaGrande: true };
  let desafioHumano = { a: 3, b: 4, expected: 7 };

  let ultimoResumenMascotas = '';
  let ultimoResumenVicky = '';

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

  function maxPermitidoPara(key) {
    if (!ACTIVO[key]) return 0;
    if (STOCK[key] !== null) {
      return Math.min(LIMITES.MAX_PER_ITEM, Math.max(0, Number(STOCK[key]) || 0));
    }
    return LIMITES.MAX_PER_ITEM;
  }

  function formatARS(valor) {
    return '$' + valor.toLocaleString('es-AR');
  }

  function setLoading(activo) {
    const overlay = document.getElementById('loadingOverlay');
    const btnM = document.getElementById('submitBtn');
    const btnV = document.getElementById('vickySubmitBtn');
    if (overlay) overlay.hidden = !activo;
    if (btnM) {
      const totalItems = qty.P + qty.M + qty.G + qty.GG + extras.pelotaChica + extras.pelotaGrande;
      btnM.disabled = activo || totalItems === 0;
      btnM.textContent = activo ? 'Enviando pedido...' : 'Confirmar Pedido';
    }
    if (btnV) {
      btnV.disabled = activo;
      btnV.textContent = activo ? 'Enviando consulta...' : 'Enviar Consulta';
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

  function buildWhatsAppUrl(texto) {
    const encoded = encodeURIComponent(texto);
    const cleanNumber = (CONFIG.WHATSAPP_NUMBER || '').replace(/\D/g, '');
    return cleanNumber
      ? `https://wa.me/${cleanNumber}?text=${encoded}`
      : `https://api.whatsapp.com/send?text=${encoded}`;
  }

  function activarTab(tabName) {
    const esMascotas = tabName === 'mascotas';
    const panelT = document.getElementById('panelTienda');
    const panelM = document.getElementById('panelMascotas');
    const btnT = document.getElementById('tabBtnTienda');
    const btnM = document.getElementById('tabBtnMascotas');

    if (panelT) panelT.hidden = esMascotas;
    if (panelM) panelM.hidden = !esMascotas;
    if (btnT) {
      btnT.classList.toggle('active', !esMascotas);
      btnT.setAttribute('aria-selected', !esMascotas ? 'true' : 'false');
    }
    if (btnM) {
      btnM.classList.toggle('active', esMascotas);
      btnM.setAttribute('aria-selected', esMascotas ? 'true' : 'false');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function initTabs() {
    document.querySelectorAll('.nav-tab-btn, .js-go-tab').forEach((el) => {
      el.addEventListener('click', (e) => {
        const target = el.getAttribute('data-tab');
        if (!target) return;
        if (el.tagName === 'A') e.preventDefault();
        activarTab(target);
        if (window.history && window.history.replaceState) {
          window.history.replaceState(null, '', target === 'mascotas' ? '#mascotas' : '#tienda');
        }
      });
    });

    if (window.location.hash === '#mascotas') {
      activarTab('mascotas');
    }
  }

  function initLightbox() {
    const box = document.getElementById('imgLightbox');
    const imgEl = document.getElementById('lightboxImg');
    const capEl = document.getElementById('lightboxCaption');
    if (!box || !imgEl) return;

    document.querySelectorAll('.js-lightbox-img').forEach((thumb) => {
      thumb.addEventListener('click', () => {
        imgEl.src = thumb.currentSrc || thumb.src;
        imgEl.alt = thumb.alt || '';
        if (capEl) capEl.textContent = thumb.alt || '';
        box.hidden = false;
      });
    });

    box.addEventListener('click', () => {
      box.hidden = true;
      imgEl.src = '';
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !box.hidden) {
        box.hidden = true;
        imgEl.src = '';
      }
    });
  }

  function obtenerTier(totalJuguetes) {
    if (totalJuguetes >= 20) return { key: 'off30', pct: 30, label: '30% OFF' };
    if (totalJuguetes >= 10) return { key: 'off15', pct: 15, label: '15% OFF' };
    return { key: 'base', pct: 0, label: '0% OFF' };
  }

  function calcularTotales() {
    const totalJuguetes = qty.P + qty.M + qty.G + qty.GG;
    const totalPelotas = extras.pelotaChica + extras.pelotaGrande;
    const tier = obtenerTier(totalJuguetes);

    let subtotalBase = 0;
    let subtotalJuguetes = 0;
    ['P', 'M', 'G', 'GG'].forEach((k) => {
      subtotalBase += qty[k] * PRECIOS[k].base;
      subtotalJuguetes += qty[k] * PRECIOS[k][tier.key];
    });

    const montoPelotas =
      extras.pelotaChica * PRECIOS.pelotaChica +
      extras.pelotaGrande * PRECIOS.pelotaGrande;

    return {
      totalJuguetes,
      totalPelotas,
      totalItems: totalJuguetes + totalPelotas,
      tier,
      ahorro: Math.max(0, subtotalBase - subtotalJuguetes),
      montoPelotas,
      totalGeneral: subtotalJuguetes + montoPelotas,
    };
  }

  function actualizarStockUI(key) {
    const stockEl = document.getElementById('stock-' + key);
    const cardEl = document.getElementById('card-' + key);
    const s = STOCK[key];
    const activo = ACTIVO[key];

    if (stockEl) {
      stockEl.classList.remove('is-low', 'is-out');
      if (!activo || s === 0) {
        stockEl.textContent = 'Sin stock';
        stockEl.classList.add('is-out');
        stockEl.hidden = false;
      } else if (s !== null) {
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
    const { totalJuguetes, totalPelotas, totalItems, tier, ahorro, totalGeneral } = info;
    const topeAlcanzado = totalItems >= LIMITES.MAX_TOTAL_ORDER;

    ['P', 'M', 'G', 'GG'].forEach((k) => {
      const valEl = document.getElementById('val-' + k);
      const cardEl = document.getElementById('card-' + k);
      const priceEl = document.getElementById('price-' + k);
      const oldEl = document.getElementById('oldPrice-' + k);
      const hintEl = document.getElementById('hint-' + k);

      if (valEl) valEl.textContent = String(qty[k]);
      if (cardEl) cardEl.classList.toggle('product-has-qty', qty[k] > 0);
      if (priceEl) priceEl.textContent = formatARS(PRECIOS[k][tier.key]);
      if (oldEl) {
        oldEl.textContent = formatARS(PRECIOS[k].base);
        oldEl.hidden = tier.pct === 0;
      }
      if (hintEl) {
        hintEl.textContent = tier.pct > 0 ? `${tier.pct}% OFF` : 'x1 u.';
      }
      actualizarStockUI(k);

      const maxK = maxPermitidoPara(k);
      const minusBtn = document.querySelector(`.js-qty-size[data-size="${k}"][data-delta="-1"]`);
      const plusBtn = document.querySelector(`.js-qty-size[data-size="${k}"][data-delta="1"]`);
      if (minusBtn) minusBtn.disabled = qty[k] <= 0;
      if (plusBtn) plusBtn.disabled = qty[k] >= maxK || topeAlcanzado;
    });

    ['pelotaChica', 'pelotaGrande'].forEach((k) => {
      const valEl = document.getElementById('val-' + k);
      const cardEl = document.getElementById('card-' + k);
      const priceEl = document.getElementById('price-' + k);
      if (valEl) valEl.textContent = String(extras[k]);
      if (cardEl) cardEl.classList.toggle('product-has-qty', extras[k] > 0);
      if (priceEl) priceEl.textContent = formatARS(PRECIOS[k]);
      actualizarStockUI(k);

      const maxK = maxPermitidoPara(k);
      const minusBtn = document.querySelector(`.js-qty-extra[data-extra="${k}"][data-delta="-1"]`);
      const plusBtn = document.querySelector(`.js-qty-extra[data-extra="${k}"][data-delta="1"]`);
      if (minusBtn) minusBtn.disabled = extras[k] <= 0;
      if (plusBtn) plusBtn.disabled = extras[k] >= maxK || topeAlcanzado;
    });

    const packSurtidoEl = document.getElementById('packPrice-surtido');
    if (packSurtidoEl) {
      const totalSurtido = 5 * PRECIOS.P.off30 + 5 * PRECIOS.M.off30 + 5 * PRECIOS.G.off30 + 5 * PRECIOS.GG.off30;
      packSurtidoEl.textContent = formatARS(totalSurtido);
    }
    const packVariadoEl = document.getElementById('packPrice-variado');
    if (packVariadoEl) {
      const totalVariado = 8 * PRECIOS.P.off30 + 6 * PRECIOS.M.off30 + 4 * PRECIOS.G.off30 + 2 * PRECIOS.GG.off30;
      packVariadoEl.textContent = formatARS(totalVariado);
    }

    const packSurtidoBtn = document.getElementById('packBtn-surtido');
    if (packSurtidoBtn) {
      packSurtidoBtn.disabled = ['P', 'M', 'G', 'GG'].some((k) => maxPermitidoPara(k) === 0);
    }
    const packVariadoBtn = document.getElementById('packBtn-variado');
    if (packVariadoBtn) {
      packVariadoBtn.disabled = ['P', 'M', 'G', 'GG'].some((k) => maxPermitidoPara(k) === 0);
    }

    const cardBase = document.getElementById('tierCardBase');
    const card15 = document.getElementById('tierCard15');
    const card30 = document.getElementById('tierCard30');
    if (cardBase) cardBase.classList.toggle('active', tier.pct === 0);
    if (card15) card15.classList.toggle('active', tier.pct === 15);
    if (card30) card30.classList.toggle('active', tier.pct === 30);

    const hintEl = document.getElementById('savingsHintText');
    const badgeEl = document.getElementById('discountBadge');
    const progressEl = document.getElementById('savingsProgress');

    if (hintEl && badgeEl && progressEl) {
      const pctBar = Math.min(100, Math.round((totalJuguetes / 20) * 100));
      progressEl.style.width = `${pctBar}%`;

      if (totalJuguetes >= 20) {
        hintEl.textContent = '🔥 ¡Desbloqueaste el máximo descuento (30% OFF)!';
        badgeEl.textContent = '30% OFF';
        badgeEl.classList.add('is-max');
      } else if (totalJuguetes >= 10) {
        hintEl.textContent = `🎉 Tenés 15% OFF. ¡Sumá ${20 - totalJuguetes} más y bajás al 30% OFF!`;
        badgeEl.textContent = '15% OFF';
        badgeEl.classList.remove('is-max');
      } else if (totalJuguetes > 0) {
        hintEl.textContent = `Sumá ${10 - totalJuguetes} juguetes más para activar 15% OFF`;
        badgeEl.textContent = 'Precio unidad';
        badgeEl.classList.remove('is-max');
      } else {
        hintEl.textContent = 'Agregá juguetes o pelotas para armar tu pedido';
        badgeEl.textContent = '0% OFF';
        badgeEl.classList.remove('is-max');
      }
    }

    const totalUnitsEl = document.getElementById('totalUnits');
    const totalBallsEl = document.getElementById('totalBalls');
    const savedEl = document.getElementById('savedAmountText');
    const totalPriceEl = document.getElementById('totalPrice');
    const submitBtn = document.getElementById('submitBtn');

    if (totalUnitsEl) totalUnitsEl.textContent = String(totalJuguetes);
    if (totalBallsEl) totalBallsEl.textContent = String(totalPelotas);
    if (savedEl) {
      savedEl.textContent = ahorro > 0 ? `✨ Estás ahorrando ${formatARS(ahorro)} en este pedido` : '';
    }
    if (totalPriceEl) totalPriceEl.textContent = formatARS(totalGeneral);
    if (submitBtn) submitBtn.disabled = totalItems === 0;
  }

  function applyPack(packName) {
    limpiarErrorFormulario();
    packSeleccionado = packName;
    const req = packName === 'Pack Surtido (x20)'
      ? { P: 5, M: 5, G: 5, GG: 5 }
      : { P: 8, M: 6, G: 4, GG: 2 };

    let limitado = false;
    ['P', 'M', 'G', 'GG'].forEach((k) => {
      const maxK = maxPermitidoPara(k);
      if (req[k] > maxK) limitado = true;
      qty[k] = Math.min(req[k], maxK);
    });

    const totalPelotasActual = extras.pelotaChica + extras.pelotaGrande;
    if (totalPelotasActual + qty.P + qty.M + qty.G + qty.GG > LIMITES.MAX_TOTAL_ORDER) {
      extras.pelotaChica = 0;
      extras.pelotaGrande = 0;
    }

    actualizarUI();
    if (limitado) {
      mostrarErrorFormulario('Ajustamos el pack según el stock disponible en este momento.');
    }
    const orderForm = document.getElementById('orderForm');
    if (orderForm) orderForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function describirModalidad(info) {
    if (packSeleccionado) {
      if (packSeleccionado === 'Pack Surtido (x20)' && qty.P === 5 && qty.M === 5 && qty.G === 5 && qty.GG === 5) {
        return 'Pack Surtido (x20)';
      }
      if (packSeleccionado === 'Pack Variado (x20)' && qty.P === 8 && qty.M === 6 && qty.G === 4 && qty.GG === 2) {
        return 'Pack Variado (x20)';
      }
    }
    if (info.tier.pct === 30) return 'Surtido 30% OFF (20+ u.)';
    if (info.tier.pct === 15) return 'Surtido 15% OFF (10-19 u.)';
    if (info.totalJuguetes > 0) return 'Por unidad (1-9 u.)';
    return 'Pelotas / Accesorios';
  }

  function construirResumenMascotas(payload, info, pedidoId) {
    const headId = pedidoId ? ` (${pedidoId})` : '';
    const lineas = [
      `🐾 *NUEVO PEDIDO — VICKY GURUMIS MASCOTAS${headId}*`,
      `• *Cliente:* ${payload.cliente}`,
      `• *Contacto:* ${payload.contacto}`,
      `• *Selección:* ${payload.tipoCombo}`,
    ];
    if (info.totalJuguetes > 0) {
      lineas.push(`• *Tamaños (${info.totalJuguetes} u.):* Pequeño ${payload.cantP} | Mediano ${payload.cantM} | Grande ${payload.cantG} | Gigante ${payload.cantGG}`);
    }
    lineas.push(`• *Adicionales / Notas:* ${payload.adicionalesTexto}`);
    if (info.ahorro > 0) {
      lineas.push(`• *Ahorro aplicado:* ${formatARS(info.ahorro)}`);
    }
    lineas.push(`• *Total estimado:* ${formatARS(info.totalGeneral)}`);
    lineas.push('• _Nota: Colores y formas ilustrativos según disponibilidad._');
    return lineas.join('\n');
  }

  function construirResumenVicky(payload, pedidoId) {
    const headId = pedidoId ? ` (${pedidoId})` : '';
    return [
      `🧶 *NUEVA CONSULTA VICKY GURUMIS${headId}*`,
      `• *Cliente:* ${payload.cliente}`,
      `• *Contacto:* ${payload.contacto}`,
      `• *Producto:* ${payload.tipoCombo}`,
      `• *Detalle:* ${payload.adicionalesTexto}`,
    ].join('\n');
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
    if (receiptEl) receiptEl.textContent = resumenTexto.replace(/\*/g, '').replace(/_/g, '');
    if (waBtn) waBtn.href = buildWhatsAppUrl(resumenTexto);

    if (formEl) formEl.hidden = true;
    if (successEl) {
      successEl.hidden = false;
      successEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function mostrarExitoVicky(resumenTexto, titulo, bajada) {
    ultimoResumenVicky = resumenTexto;
    const formEl = document.getElementById('vickyForm');
    const successEl = document.getElementById('vickySuccessScreen');
    const receiptEl = document.getElementById('vickyReceipt');
    const titleEl = document.getElementById('vickySuccessTitle');
    const leadEl = document.getElementById('vickySuccessLead');
    const waBtn = document.getElementById('vickyWaBtn');

    if (titleEl && titulo) titleEl.textContent = titulo;
    if (leadEl && bajada) leadEl.textContent = bajada;
    if (receiptEl) receiptEl.textContent = resumenTexto.replace(/\*/g, '').replace(/_/g, '');
    if (waBtn) waBtn.href = buildWhatsAppUrl(resumenTexto);

    if (formEl) formEl.hidden = true;
    if (successEl) {
      successEl.hidden = false;
      successEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  async function enviarBackend(payload) {
    guardarRespaldoLocal(payload);

    if (window.google && window.google.script && window.google.script.run) {
      return new Promise((resolve, reject) => {
        window.google.script.run
          .withSuccessHandler((resp) => resolve(Object.assign({ via: 'gas_internal' }, resp || {})))
          .withFailureHandler((err) => reject(new Error(err?.message || 'Error en Apps Script interno')))
          .guardarPedido(payload);
      });
    }

    if (CONFIG.APPS_SCRIPT_WEBHOOK_URL) {
      const response = await fetch(CONFIG.APPS_SCRIPT_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        redirect: 'follow',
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
        err.precios = data.precios || null;
        throw err;
      }
      if (!response.ok) {
        throw new Error('No se pudo registrar en Google Sheets.');
      }
      return Object.assign({ via: 'webhook' }, data || {});
    }

    return { via: 'static_only' };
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
        }, 2200);
      } catch (_) {
        copyBtn.textContent = 'No se pudo copiar';
      }
    });
  }

  function wireEvents() {
    document.querySelectorAll('.js-apply-pack').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pack = btn.getAttribute('data-pack');
        if (pack) applyPack(pack);
      });
    });

    document.querySelectorAll('.js-qty-size').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-size');
        const delta = Number(btn.getAttribute('data-delta') || 0);
        if (!key) return;
        limpiarErrorFormulario();
        if (delta > 0) {
          const infoActual = calcularTotales();
          if (infoActual.totalItems >= LIMITES.MAX_TOTAL_ORDER) {
            mostrarErrorFormulario(`El máximo por pedido web es de ${LIMITES.MAX_TOTAL_ORDER} unidades. Para pedidos más grandes escribinos por WhatsApp.`);
            return;
          }
          const maxK = maxPermitidoPara(key);
          if (qty[key] >= maxK) {
            mostrarErrorFormulario(maxK === 0 ? 'Sin stock disponible para ese producto.' : `Máximo disponible para este tamaño: ${maxK} u.`);
            return;
          }
        }
        packSeleccionado = '';
        qty[key] = Math.max(0, Math.min(maxPermitidoPara(key), qty[key] + delta));
        actualizarUI();
      });
    });

    document.querySelectorAll('.js-qty-extra').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-extra');
        const delta = Number(btn.getAttribute('data-delta') || 0);
        if (!key) return;
        limpiarErrorFormulario();
        if (delta > 0) {
          const infoActual = calcularTotales();
          if (infoActual.totalItems >= LIMITES.MAX_TOTAL_ORDER) {
            mostrarErrorFormulario(`El máximo por pedido web es de ${LIMITES.MAX_TOTAL_ORDER} unidades. Para pedidos más grandes escribinos por WhatsApp.`);
            return;
          }
          const maxK = maxPermitidoPara(key);
          if (extras[key] >= maxK) {
            mostrarErrorFormulario(maxK === 0 ? 'Sin stock disponible para esa pelota.' : `Máximo disponible: ${maxK} u.`);
            return;
          }
        }
        extras[key] = Math.max(0, Math.min(maxPermitidoPara(key), extras[key] + delta));
        actualizarUI();
      });
    });

    document.querySelectorAll('.js-vicky-select').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prod = btn.getAttribute('data-producto');
        const sel = document.getElementById('vickyProducto');
        const form = document.getElementById('vickyForm');
        const successEl = document.getElementById('vickySuccessScreen');
        if (successEl) successEl.hidden = true;
        if (form) form.hidden = false;
        if (sel && prod) sel.value = prod;
        if (form) form.scrollIntoView({ behavior: 'smooth', block: 'start' });
        const det = document.getElementById('vickyDetalle');
        if (det) det.focus();
      });
    });

    wireCopy('copyOrderBtn', () => ultimoResumenMascotas);
    wireCopy('vickyCopyBtn', () => ultimoResumenVicky);

    const newOrderBtn = document.getElementById('newOrderBtn');
    if (newOrderBtn) {
      newOrderBtn.addEventListener('click', () => {
        packSeleccionado = '';
        Object.assign(qty, { P: 0, M: 0, G: 0, GG: 0 });
        Object.assign(extras, { pelotaChica: 0, pelotaGrande: 0 });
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

    const vickyNewBtn = document.getElementById('vickyNewBtn');
    if (vickyNewBtn) {
      vickyNewBtn.addEventListener('click', () => {
        const form = document.getElementById('vickyForm');
        const successEl = document.getElementById('vickySuccessScreen');
        if (form) {
          form.reset();
          form.hidden = false;
        }
        if (successEl) successEl.hidden = true;
      });
    }

    const orderForm = document.getElementById('orderForm');
    if (orderForm) {
      orderForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        limpiarErrorFormulario();

        const websiteHp = (document.getElementById('websiteHp')?.value || '').trim();
        if (websiteHp !== '') {
          return;
        }

        const info = calcularTotales();
        if (info.totalItems === 0) {
          mostrarErrorFormulario('Seleccioná al menos 1 juguete o pelota para continuar.');
          return;
        }
        if (info.totalItems > LIMITES.MAX_TOTAL_ORDER) {
          mostrarErrorFormulario(`El máximo por pedido web es de ${LIMITES.MAX_TOTAL_ORDER} unidades. Para pedidos mayores escribinos por WhatsApp.`);
          return;
        }

        const excesoStock = ['P', 'M', 'G', 'GG'].some((k) => qty[k] > maxPermitidoPara(k)) ||
          ['pelotaChica', 'pelotaGrande'].some((k) => extras[k] > maxPermitidoPara(k));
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

        const listaExtras = [];
        if (extras.pelotaChica > 0) listaExtras.push(`${extras.pelotaChica} Pelota Chica/Med.`);
        if (extras.pelotaGrande > 0) listaExtras.push(`${extras.pelotaGrande} Pelota Grande XL`);
        const otroTxt = (document.getElementById('otrosProductos')?.value || '').trim();
        if (otroTxt) listaExtras.push(`Nota: ${otroTxt}`);

        const payload = {
          origen: 'mascotas_trapillo',
          cliente: cliente,
          contacto: contacto,
          tipoCombo: describirModalidad(info),
          cantP: qty.P,
          cantM: qty.M,
          cantG: qty.G,
          cantGG: qty.GG,
          cantPelotaChica: extras.pelotaChica,
          cantPelotaGrande: extras.pelotaGrande,
          adicionalesTexto: listaExtras.join(' | ') || 'Ninguno',
          montoAdicional: info.montoPelotas,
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

          if (resp.precios) {
            aplicarCatalogo(resp.precios);
          }

          const resumen = construirResumenMascotas(payload, info, resp.pedidoId);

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
            if (err.precios) aplicarCatalogo(err.precios);
            mostrarErrorFormulario(err.message || 'No se pudo procesar el pedido. Revisá los datos e intentá de nuevo.');
            return;
          }
          const resumen = construirResumenMascotas(payload, info, '');
          alert('No se pudo registrar automáticamente (' + (err?.message || 'Error de conexión') + '). Igual podés enviarlo por WhatsApp.');
          mostrarExitoMascotas(
            resumen,
            '⚠️ Tu pedido está listo para WhatsApp',
            'Hubo un error de conexión al guardar en la planilla; envialo por WhatsApp para confirmarlo.'
          );
        }
      });
    }

    const vickyForm = document.getElementById('vickyForm');
    if (vickyForm) {
      vickyForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = {
          origen: 'vicky_gurumis',
          cliente: (document.getElementById('vickyCliente')?.value || '').trim(),
          contacto: (document.getElementById('vickyContacto')?.value || '').trim(),
          tipoCombo: (document.getElementById('vickyProducto')?.value || 'Vicky GurumiS').trim(),
          cantP: 0,
          cantM: 0,
          cantG: 0,
          cantGG: 0,
          adicionalesTexto: (document.getElementById('vickyDetalle')?.value || '').trim(),
          montoAdicional: 0,
          totalEstimado: 0,
        };

        setLoading(true);
        try {
          const resp = await enviarBackend(payload);
          setLoading(false);
          const resumen = construirResumenVicky(payload, resp.pedidoId);

          mostrarExitoVicky(
            resumen,
            '✅ ¡Consulta registrada con éxito!',
            'Guardamos tu consulta en nuestra base de datos. También podés escribirnos directo por WhatsApp.'
          );
        } catch (err) {
          setLoading(false);
          const resumen = construirResumenVicky(payload, '');
          alert('No se pudo guardar automáticamente (' + (err?.message || 'Error') + '). Enviala por WhatsApp.');
          mostrarExitoVicky(
            resumen,
            '⚠️ Consulta lista para WhatsApp',
            'Enviala por WhatsApp para recibir respuesta rápida.'
          );
        }
      });
    }
  }

  function aplicarCatalogo(p) {
    if (!p || typeof p !== 'object') return;

    ['P', 'M', 'G', 'GG'].forEach((k) => {
      const item = p[k];
      if (!item) return;
      if (Number(item.base) > 0) {
        PRECIOS[k].base = Number(item.base);
        PRECIOS[k].off15 = Number(item.off15) > 0 ? Number(item.off15) : Math.round((PRECIOS[k].base * 0.85) / 50) * 50;
        PRECIOS[k].off30 = Number(item.off30) > 0 ? Number(item.off30) : Math.round((PRECIOS[k].base * 0.70) / 50) * 50;
      }
      ACTIVO[k] = item.activo !== false;
      STOCK[k] = (item.stock !== undefined && item.stock !== null && !isNaN(Number(item.stock)))
        ? Math.max(0, Math.floor(Number(item.stock)))
        : null;
      qty[k] = Math.min(qty[k], maxPermitidoPara(k));

      if (item.fotoUrl && (/^(https?:|img\/)/i).test(item.fotoUrl)) {
        const imgEl = document.getElementById('img-' + k);
        if (imgEl) imgEl.src = item.fotoUrl;
      }
    });

    ['pelotaChica', 'pelotaGrande'].forEach((k) => {
      const item = p[k];
      if (!item) return;
      if (Number(item.base) > 0) {
        PRECIOS[k] = Number(item.base);
      }
      ACTIVO[k] = item.activo !== false;
      STOCK[k] = (item.stock !== undefined && item.stock !== null && !isNaN(Number(item.stock)))
        ? Math.max(0, Math.floor(Number(item.stock)))
        : null;
      extras[k] = Math.min(extras[k], maxPermitidoPara(k));

      if (item.fotoUrl && (/^(https?:|img\/)/i).test(item.fotoUrl)) {
        const imgEl = document.getElementById('img-' + k);
        if (imgEl) imgEl.src = item.fotoUrl;
      }
    });

    actualizarUI();
  }

  async function cargarPreciosDesdeSheet() {
    if (!CONFIG.APPS_SCRIPT_WEBHOOK_URL) return;
    try {
      const res = await fetch(CONFIG.APPS_SCRIPT_WEBHOOK_URL + '?action=precios', {
        method: 'GET',
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = await res.json();
      if (!data || data.status !== 'ok' || !data.precios) return;
      aplicarCatalogo(data.precios);
    } catch (_) {
      // Mantiene los precios locales si Apps Script todavía no se actualizó o no hay red
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    initTabs();
    initLightbox();
    wireEvents();
    generarDesafioHumano();
    actualizarUI();
    cargarPreciosDesdeSheet();
  });
})();
