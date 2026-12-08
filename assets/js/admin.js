/* ==========================================================================
   Vicky GurumiS — Admin Web Directo (Google Drive + Google Sheets sin Git)
   ========================================================================== */
(function () {
  'use strict';

  const WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbwzAdBw4So-kSncXfNlMBEcXie7hCNIReiDzltiZQeSd-xPmz43D3preihaV6HGJpJD/exec';
  const STORAGE_TOKEN_KEY = 'vicky_admin_web_token';
  const PLACEHOLDER_IMG =
    'data:image/svg+xml;charset=UTF-8,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">' +
        '<rect width="120" height="120" rx="14" fill="#F2F6F4"/>' +
        '<text x="60" y="68" text-anchor="middle" font-size="36">🐾</text>' +
      '</svg>'
    );

  let adminToken = '';
  let activeTab = 'catalogo';
  let catalogo = [];
  let packs = [];
  let pedidos = [];

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatARS(val) {
    return '$' + Math.round(Number(val) || 0).toLocaleString('es-AR');
  }

  function showToast(msg, isError) {
    const el = document.getElementById('adminToast');
    if (!el) return;
    el.textContent = msg;
    el.className = isError ? 'flash-item error' : 'flash-item';
    el.classList.remove('is-hidden');
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  async function postAdmin(payload) {
    const res = await fetch(WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(Object.assign({}, payload, { adminToken })),
    });
    if (!res.ok) throw new Error('Error HTTP ' + res.status);
    const data = await res.json();
    if (!data || data.result === 'error') {
      const rawErr = String((data && data.error) || 'Error en Google Apps Script.');
      if (rawErr.indexOf('nombre o tienda') !== -1 || rawErr.indexOf('al menos 1 producto') !== -1) {
        throw new Error('Tu Google Apps Script online está en una versión anterior. Entrá a script.google.com -> Implementar -> Administrar implementaciones -> Editar (lápiz) -> Nueva versión -> Implementar.');
      }
      throw new Error(rawErr);
    }
    return data;
  }

  function comprimirImagenABase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Archivo de imagen inválido.'));
        img.onload = () => {
          const maxDim = 1100;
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
          const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
          const base64 = dataUrl.split(',')[1] || '';
          resolve({ mimeType: 'image/jpeg', base64, previewUrl: dataUrl });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function renderKPIs() {
    const activos = catalogo.filter((p) => p.activo !== false).length;
    const stockTotal = catalogo.reduce((acc, p) => acc + (p.stock != null ? Number(p.stock) : 0), 0);
    const pendientes = pedidos.filter((p) => p.estado === 'Pendiente').length;
    const conFoto = catalogo.filter((p) => Boolean(String(p.fotoUrl || '').trim())).length;

    const kAct = document.getElementById('kpiActivos');
    const kStk = document.getElementById('kpiStock');
    const kPen = document.getElementById('kpiPendientes');
    const kFot = document.getElementById('kpiFotos');
    if (kAct) kAct.textContent = String(activos);
    if (kStk) kStk.textContent = String(stockTotal);
    if (kPen) kPen.textContent = String(pendientes);
    if (kFot) kFot.textContent = `${conFoto}/${catalogo.length}`;
  }

  function renderCatalogo() {
    const tbody = document.getElementById('tbodyCatalogo');
    if (!tbody) return;
    if (!catalogo.length) {
      tbody.innerHTML = '<tr><td colspan="7">Sin productos en Precios Web.</td></tr>';
      return;
    }

    tbody.innerHTML = catalogo
      .map((p) => {
        const src = p.fotoUrl ? escapeHtml(p.fotoUrl) : PLACEHOLDER_IMG;
        const stockTxt = p.stock === null || p.stock === undefined ? 'Sin tope' : `${p.stock} u.`;
        const badgeCls = p.activo === false || p.stock === 0 ? 'badge-crit' : (p.stock !== null && p.stock <= 5 ? 'badge-warn' : 'badge-ok');
        const estadoTxt = p.activo === false ? 'Oculto' : (p.stock === 0 ? 'Sin stock' : 'Activo');

        return `
          <tr class="js-filter-row">
            <td><img src="${src}" alt="${escapeHtml(p.producto)}" class="thumb-mini"></td>
            <td><strong>${escapeHtml(p.codigo)}</strong></td>
            <td>
              <span class="table-title">${escapeHtml(p.producto)}</span>
              <span class="table-meta">${escapeHtml(p.categoria || '')}</span>
            </td>
            <td class="table-price">${formatARS(p.base)} <span class="table-meta">/ ${formatARS(p.off15)} / ${formatARS(p.off30)}</span></td>
            <td>${escapeHtml(stockTxt)}</td>
            <td><span class="badge-status ${badgeCls}">${estadoTxt}</span></td>
            <td class="td-right">
              <button type="button" class="btn btn-secondary btn-compact js-edit-prod" data-codigo="${escapeHtml(p.codigo)}">
                📷 Editar / Foto
              </button>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function renderPacks() {
    const tbody = document.getElementById('tbodyPacks');
    if (!tbody) return;
    if (!packs.length) {
      tbody.innerHTML = '<tr><td colspan="6">Sin packs configurados en Packs Web.</td></tr>';
      return;
    }
    tbody.innerHTML = packs
      .map((pk) => {
        const comp = Object.keys(pk.items || {}).map((k) => `${k}:${pk.items[k]}`).join(', ');
        return `
          <tr class="js-filter-row">
            <td><strong>${escapeHtml(pk.codigo)}</strong></td>
            <td><span class="table-title">${escapeHtml(pk.titulo)}</span><span class="table-meta">${escapeHtml(pk.etiqueta || '')}</span></td>
            <td>${escapeHtml(comp)}</td>
            <td class="table-price">${pk.precioFijo ? formatARS(pk.precioFijo) : 'Auto'}</td>
            <td><span class="badge-status badge-ok">Activo</span></td>
            <td class="td-right">
              <button type="button" class="btn btn-secondary btn-compact js-edit-pack" data-codigo="${escapeHtml(pk.codigo)}">✏️ Editar</button>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function renderPedidos() {
    const tbody = document.getElementById('tbodyPedidos');
    if (!tbody) return;
    if (!pedidos.length) {
      tbody.innerHTML = '<tr><td colspan="6">Sin pedidos registrados todavía.</td></tr>';
      return;
    }
    const lista = pedidos.slice().reverse();
    tbody.innerHTML = lista
      .map((ped) => {
        const badgeCls = ped.estado === 'Cancelado' ? 'badge-crit' : (ped.estado === 'Pendiente' ? 'badge-warn' : 'badge-ok');
        const opts = ['Pendiente', 'Pagado', 'Entregado', 'Cancelado']
          .map((e) => `<option value="${e}" ${ped.estado === e ? 'selected' : ''}>${e}</option>`)
          .join('');
        return `
          <tr class="js-filter-row">
            <td><strong>${escapeHtml(ped.pedidoId)}</strong><br><span class="table-meta">${escapeHtml(String(ped.fechaIso || '').slice(0, 10))}</span></td>
            <td><span class="table-title">${escapeHtml(ped.cliente)}</span><span class="table-meta">${escapeHtml(ped.contacto)}</span></td>
            <td><span class="table-meta">${escapeHtml(ped.detalle)}</span></td>
            <td class="table-price">${formatARS(ped.totalEstimado)}</td>
            <td><span class="badge-status ${badgeCls}">${escapeHtml(ped.estado)}</span></td>
            <td class="td-right">
              <div class="inline-actions">
                <select class="select-inline js-order-select" data-id="${escapeHtml(ped.pedidoId)}">${opts}</select>
                <button type="button" class="btn btn-lavanda btn-compact js-order-save" data-id="${escapeHtml(ped.pedidoId)}">Aplicar</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function switchTab(tab) {
    activeTab = tab;
    document.querySelectorAll('.js-admin-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tab);
    });
    const tCat = document.getElementById('tabCatalogo');
    const tPck = document.getElementById('tabPacks');
    const tPed = document.getElementById('tabPedidos');
    if (tCat) tCat.classList.toggle('is-hidden', tab !== 'catalogo');
    if (tPck) tPck.classList.toggle('is-hidden', tab !== 'packs');
    if (tPed) tPed.classList.toggle('is-hidden', tab !== 'pedidos');

    const newBtn = document.getElementById('openNewBtn');
    const newLbl = document.getElementById('openNewBtnLabel');
    if (newBtn) newBtn.classList.toggle('is-hidden', tab === 'pedidos');
    if (newLbl) newLbl.textContent = tab === 'packs' ? 'Nuevo Pack' : 'Nuevo Producto';
  }

  function openProductDrawer(prod) {
    const drawer = document.getElementById('entityDrawer');
    const fProd = document.getElementById('productDrawerForm');
    const fPack = document.getElementById('packDrawerForm');
    if (!drawer || !fProd || !fPack) return;

    fPack.classList.add('is-hidden');
    fProd.classList.remove('is-hidden');

    const title = document.getElementById('drawerTitle');
    if (title) title.textContent = prod ? `Editar: ${prod.producto}` : 'Nuevo Producto';

    document.getElementById('prodCodigo').value = prod ? prod.codigo : '';
    document.getElementById('prodCodigo').readOnly = Boolean(prod);
    document.getElementById('prodCategoria').value = prod ? (prod.categoria || '') : 'Elegí por tamaño';
    document.getElementById('prodNombre').value = prod ? (prod.producto || '') : '';
    document.getElementById('prodEtiqueta').value = prod ? (prod.etiqueta || '') : '';
    document.getElementById('prodDescripcion').value = prod ? (prod.descripcion || '') : '';
    document.getElementById('prodBase').value = prod ? (prod.base || '') : '';
    document.getElementById('prodOff15').value = prod && prod.aplicaDescuento ? (prod.off15 || '') : '';
    document.getElementById('prodOff30').value = prod && prod.aplicaDescuento ? (prod.off30 || '') : '';
    document.getElementById('prodStock').value = prod && prod.stock !== null && prod.stock !== undefined ? prod.stock : '';
    document.getElementById('prodFotoUrl').value = prod ? (prod.fotoUrl || '') : '';
    document.getElementById('prodActivo').checked = prod ? prod.activo !== false : true;
    document.getElementById('prodAplicaDesc').checked = prod ? prod.aplicaDescuento !== false : true;
    document.getElementById('prodFotoFile').value = '';
    document.getElementById('prodFotoPreview').src = (prod && prod.fotoUrl) ? prod.fotoUrl : PLACEHOLDER_IMG;

    drawer.classList.add('active');
  }

  function openPackDrawer(pack) {
    const drawer = document.getElementById('entityDrawer');
    const fProd = document.getElementById('productDrawerForm');
    const fPack = document.getElementById('packDrawerForm');
    if (!drawer || !fProd || !fPack) return;

    fProd.classList.add('is-hidden');
    fPack.classList.remove('is-hidden');

    const title = document.getElementById('packDrawerTitle');
    if (title) title.textContent = pack ? `Editar Pack: ${pack.titulo}` : 'Nuevo Pack';

    const comp = pack ? Object.keys(pack.items || {}).map((k) => `${k}:${pack.items[k]}`).join(', ') : 'P:5, M:5, G:5, GG:5';
    document.getElementById('packCodigo').value = pack ? pack.codigo : '';
    document.getElementById('packCodigo').readOnly = Boolean(pack);
    document.getElementById('packTitulo').value = pack ? (pack.titulo || '') : '';
    document.getElementById('packEtiqueta').value = pack ? (pack.etiqueta || '') : '30% OFF aplicado';
    document.getElementById('packPrecioFijo').value = pack && pack.precioFijo ? pack.precioFijo : '';
    document.getElementById('packItems').value = comp;
    document.getElementById('packDescripcion').value = pack ? (pack.descripcion || '') : '';
    document.getElementById('packActivo').checked = true;

    drawer.classList.add('active');
  }

  function closeDrawer() {
    const drawer = document.getElementById('entityDrawer');
    if (drawer) drawer.classList.remove('active');
  }

  async function obtenerFotosLocalesFallback() {
    const mapa = {};
    try {
      const res = await fetch(`assets/data/catalogo.json?v=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return mapa;
      const localData = await res.json();
      if (localData && Array.isArray(localData.catalogo)) {
        localData.catalogo.forEach((it) => {
          if (it && it.codigo && String(it.fotoUrl || '').trim()) {
            mapa[it.codigo] = String(it.fotoUrl).trim();
          }
        });
      }
    } catch (_) {
      // Sin catalogo.json local
    }
    return mapa;
  }

  function aplicarEstadoAdmin(data, localFotoMap) {
    const rawLista = Array.isArray(data.todosProductos) ? data.todosProductos : (data.catalogo || []);
    catalogo = rawLista.map((it) => {
      if (!String(it.fotoUrl || '').trim() && localFotoMap && localFotoMap[it.codigo]) {
        return Object.assign({}, it, { fotoUrl: localFotoMap[it.codigo] });
      }
      return it;
    });
    packs = Array.isArray(data.packs) ? data.packs : [];
    pedidos = Array.isArray(data.pedidos) ? data.pedidos : [];
    renderKPIs();
    renderCatalogo();
    renderPacks();
    renderPedidos();
  }

  async function cargarTodoAdmin() {
    const [data, localFotoMap] = await Promise.all([
      postAdmin({ action: 'admin_pull' }),
      obtenerFotosLocalesFallback(),
    ]);
    aplicarEstadoAdmin(data, localFotoMap);
  }

  function mostrarApp() {
    document.getElementById('adminLoginView').classList.add('is-hidden');
    document.getElementById('adminAppView').classList.remove('is-hidden');
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }

    const saved = localStorage.getItem(STORAGE_TOKEN_KEY);
    if (saved) {
      adminToken = saved;
      try {
        await cargarTodoAdmin();
        mostrarApp();
      } catch (_) {
        localStorage.removeItem(STORAGE_TOKEN_KEY);
        adminToken = '';
      }
    }

    document.getElementById('adminLoginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('loginErrorMsg');
      const btn = document.getElementById('loginSubmitBtn');
      errEl.classList.add('is-hidden');
      adminToken = (document.getElementById('adminTokenInput').value || '').trim();
      btn.disabled = true;
      try {
        await cargarTodoAdmin();
        if (document.getElementById('rememberTokenChk').checked) {
          localStorage.setItem(STORAGE_TOKEN_KEY, adminToken);
        }
        mostrarApp();
      } catch (err) {
        adminToken = '';
        errEl.textContent = err.message || 'Token incorrecto o falta actualizar Code.gs en Apps Script.';
        errEl.classList.remove('is-hidden');
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById('logoutBtn').addEventListener('click', () => {
      localStorage.removeItem(STORAGE_TOKEN_KEY);
      adminToken = '';
      document.getElementById('adminAppView').classList.add('is-hidden');
      document.getElementById('adminLoginView').classList.remove('is-hidden');
    });

    const syncExcelBtn = document.getElementById('syncExcelBtn');
    if (syncExcelBtn) {
      syncExcelBtn.addEventListener('click', async () => {
        syncExcelBtn.disabled = true;
        try {
          const [data, localFotoMap] = await Promise.all([
            postAdmin({ action: 'admin_sync_excel' }),
            obtenerFotosLocalesFallback(),
          ]);
          aplicarEstadoAdmin(data, localFotoMap);
          showToast('✅ Precios Web, Packs Web y Pedidos re-vinculados con tu planilla Excel.');
        } catch (err) {
          showToast(err.message, true);
        } finally {
          syncExcelBtn.disabled = false;
        }
      });
    }

    document.getElementById('refreshDataBtn').addEventListener('click', async () => {
      try {
        await cargarTodoAdmin();
        showToast('Datos actualizados desde Google Sheets y Drive.');
      } catch (err) {
        showToast(err.message, true);
      }
    });

    document.querySelectorAll('.js-admin-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
    });

    document.getElementById('openNewBtn').addEventListener('click', () => {
      if (activeTab === 'packs') openPackDrawer(null);
      else openProductDrawer(null);
    });

    document.getElementById('closeDrawerBtn').addEventListener('click', closeDrawer);
    document.getElementById('cancelDrawerBtn').addEventListener('click', closeDrawer);
    document.getElementById('closePackDrawerBtn').addEventListener('click', closeDrawer);
    document.getElementById('cancelPackDrawerBtn').addEventListener('click', closeDrawer);
    document.getElementById('entityDrawer').addEventListener('click', (e) => {
      if (e.target.id === 'entityDrawer') closeDrawer();
    });

    document.getElementById('prodFotoFile').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const comp = await comprimirImagenABase64(file);
        document.getElementById('prodFotoPreview').src = comp.previewUrl;
      } catch (err) {
        showToast(err.message, true);
      }
    });

    document.getElementById('productDrawerForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const saveBtn = document.getElementById('saveProductBtn');
      const codigo = document.getElementById('prodCodigo').value.trim();
      let fotoUrl = document.getElementById('prodFotoUrl').value.trim();
      const fileInput = document.getElementById('prodFotoFile');
      const file = fileInput.files && fileInput.files[0];

      saveBtn.disabled = true;
      saveBtn.textContent = file ? 'Subiendo foto a Drive...' : 'Guardando...';
      try {
        if (file) {
          const comp = await comprimirImagenABase64(file);
          const up = await postAdmin({
            action: 'admin_upload_image',
            codigo: codigo,
            mimeType: comp.mimeType,
            base64: comp.base64,
          });
          fotoUrl = up.fotoUrl;
          document.getElementById('prodFotoUrl').value = fotoUrl;
        }

        const stockRaw = document.getElementById('prodStock').value.trim();
        await postAdmin({
          action: 'admin_save_product',
          codigo: codigo,
          categoria: document.getElementById('prodCategoria').value.trim(),
          etiqueta: document.getElementById('prodEtiqueta').value.trim(),
          producto: document.getElementById('prodNombre').value.trim(),
          descripcion: document.getElementById('prodDescripcion').value.trim(),
          base: Number(document.getElementById('prodBase').value) || 0,
          off15: Number(document.getElementById('prodOff15').value) || 0,
          off30: Number(document.getElementById('prodOff30').value) || 0,
          aplicaDescuento: document.getElementById('prodAplicaDesc').checked,
          stock: stockRaw === '' ? '' : Number(stockRaw),
          fotoUrl: fotoUrl,
          activo: document.getElementById('prodActivo').checked,
        });

        await cargarTodoAdmin();
        closeDrawer();
        showToast(`✅ "${codigo}" guardado directo en Drive y publicado en tu tienda.`);
      } catch (err) {
        showToast(err.message, true);
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Guardar en Drive y Web';
      }
    });

    document.getElementById('packDrawerForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const saveBtn = document.getElementById('savePackBtn');
      saveBtn.disabled = true;
      try {
        await postAdmin({
          action: 'admin_save_pack',
          codigo: document.getElementById('packCodigo').value.trim(),
          titulo: document.getElementById('packTitulo').value.trim(),
          etiqueta: document.getElementById('packEtiqueta').value.trim(),
          precioFijo: Number(document.getElementById('packPrecioFijo').value) || '',
          items: document.getElementById('packItems').value.trim(),
          descripcion: document.getElementById('packDescripcion').value.trim(),
          activo: document.getElementById('packActivo').checked,
        });
        await cargarTodoAdmin();
        closeDrawer();
        showToast('✅ Pack actualizado directo en Google Sheets.');
      } catch (err) {
        showToast(err.message, true);
      } finally {
        saveBtn.disabled = false;
      }
    });

    document.addEventListener('click', async (e) => {
      const btnProd = e.target.closest('.js-edit-prod');
      if (btnProd) {
        const cod = btnProd.getAttribute('data-codigo');
        const prod = catalogo.find((x) => x.codigo === cod);
        if (prod) openProductDrawer(prod);
        return;
      }

      const btnPack = e.target.closest('.js-edit-pack');
      if (btnPack) {
        const cod = btnPack.getAttribute('data-codigo');
        const pk = packs.find((x) => x.codigo === cod);
        if (pk) openPackDrawer(pk);
        return;
      }

      const btnOrd = e.target.closest('.js-order-save');
      if (btnOrd) {
        const pid = btnOrd.getAttribute('data-id');
        const sel = document.querySelector(`.js-order-select[data-id="${CSS.escape(pid)}"]`);
        if (!sel) return;
        btnOrd.disabled = true;
        try {
          await postAdmin({ action: 'admin_order_status', pedidoId: pid, estado: sel.value });
          await cargarTodoAdmin();
          showToast(`Pedido ${pid} pasado a "${sel.value}".`);
        } catch (err) {
          showToast(err.message, true);
        } finally {
          btnOrd.disabled = false;
        }
      }
    });

    const searchEl = document.getElementById('filtroTablaInput');
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        const q = searchEl.value.trim().toLowerCase();
        document.querySelectorAll('.js-filter-row').forEach((tr) => {
          tr.classList.toggle('is-hidden', Boolean(q) && (tr.textContent || '').toLowerCase().indexOf(q) === -1);
        });
      });
    }

    const sidebar = document.getElementById('sidebarNav');
    const sbBtn = document.getElementById('sidebarToggleBtn');
    if (sidebar && sbBtn) {
      sbBtn.addEventListener('click', () => sidebar.classList.toggle('is-open'));
    }
  });
})();
