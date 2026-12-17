/**
 * Google Apps Script — API + Base de Datos (Vicky GurumiS & Trapillo Mayorista)
 *
 * Qué guarda cada vez que un cliente envía un pedido o consulta desde GitHub Pages:
 *   1. Google Sheet (1iamNsMN3AyCfDtbGYGTjkFgLNGwKpQAaT6RwxJPedA0):
 *      - Si es Trapillo Mayorista -> hoja gid=1003 (o "Pedidos Clientes"), columnas B..O.
 *      - Si es Vicky GurumiS -> pestaña "Consultas VickyGurumiS" (la crea si no existe).
 *      - Siempre -> pestaña normalizada "BaseDatos_Log" con ID único y JSON completo.
 *   2. Google Drive (carpeta "VickyGurumiS_BaseDatos" junto a esta planilla o en Mi Unidad):
 *      - base_datos_pedidos.json (Base de datos JSON acumulativa)
 *      - base_datos_pedidos.csv  (Exportación CSV UTF-8 lista para Excel / BI)
 *
 * Pasos de instalación (1 sola vez):
 *   1. Abrí tu planilla -> Extensiones -> Apps Script y pegá este archivo completo.
 *   2. Guardá (Ctrl+S), elegí arriba la función "probarConexionYCrearDB" y hacé clic en "Ejecutar"
 *      para autorizar los permisos de Google Sheets y Google Drive.
 *   3. Implementar -> Nueva implementación -> Tipo: "Aplicación web"
 *      - Ejecutar como: "Yo"
 *      - Quién tiene acceso: "Cualquier usuario"
 *   4. Copiá la URL terminada en /exec y pegala en APPS_SCRIPT_WEBHOOK_URL dentro de assets/js/app.js.
 */

const SPREADSHEET_ID = '1iamNsMN3AyCfDtbGYGTjkFgLNGwKpQAaT6RwxJPedA0';
const TARGET_SHEET_GID = 1003;
const FALLBACK_SHEET_NAME = 'Pedidos Clientes';
const CONSULTAS_SHEET_NAME = 'Consultas VickyGurumiS';
const DB_LOG_SHEET_NAME = 'BaseDatos_Log';
const PRECIOS_SHEET_NAME = 'Precios Web';
const PACKS_SHEET_NAME = 'Packs Web';
const STOCK_MAESTRO_SHEET_NAME = 'Stock_Maestro';
const MATERIA_PRIMA_SHEET_NAME = 'Materia_Prima';
const FOTOS_CLIENTES_SHEET_NAME = 'Fotos_Clientes';
const CONFIG_TIENDA_SHEET_NAME = 'Config_Tienda';
const MIN_DEMORA_DIAS_HABILES = 7;
const DEFAULT_TIENDA_EMAIL = 'victoriaurcola@gmail.com';
const DEFAULT_TIENDA_WHATSAPP = '5493512182548';
const DEFAULT_TIENDA_WHATSAPP_DISPLAY = '+54 9 351 218-2548';

const DRIVE_DB_FOLDER_NAME = 'VickyGurumiS_BaseDatos';
const DRIVE_FOTOS_FOLDER_NAME = 'fotos_catalogo';
const DRIVE_FOTOS_CLIENTES_FOLDER_NAME = 'fotos_clientes';
const DRIVE_FACTURAS_FOLDER_NAME = 'facturas';
const STORE_PUBLIC_URL = 'https://mariavictoria.github.io/VickyGurumiS/';
const DRIVE_DB_JSON_NAME = 'base_datos_pedidos.json';
const DRIVE_DB_CSV_NAME = 'base_datos_pedidos.csv';
const DRIVE_CATALOGO_JSON_NAME = 'catalogo_backup.json';
const MAX_PACKS_RANDOM_ACTIVOS = 12;
const CATALOGO_CACHE_KEY = 'VICKY_CATALOGO_PUBLICO_V1';
const CATALOGO_CACHE_TTL_SEC = 120;

function invalidarCacheCatalogo_() {
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      const cache = CacheService.getScriptCache();
      if (cache && typeof cache.remove === 'function') {
        cache.remove(CATALOGO_CACHE_KEY);
      }
    }
  } catch (_) {
    // Sin caché disponible en el entorno de ejecución
  }
}

const TRAMOS_DESCUENTO = [
  { min: 20, pct: 30, key: 'off30' },
  { min: 15, pct: 22, key: 'off22' },
  { min: 10, pct: 15, key: 'off15' },
  { min: 9, pct: 13, key: 'off13' },
  { min: 7, pct: 11, key: 'off11' },
  { min: 5, pct: 8, key: 'off8' },
  { min: 3, pct: 5, key: 'off5' },
];

function redondearArriba100_(valor) {
  const n = Number(valor) || 0;
  if (n <= 0) return 0;
  return Math.ceil(Math.round(n * 100) / 10000) * 100;
}

function obtenerTramoDescuento_(cantConDesc, tramos) {
  const lista = (Array.isArray(tramos) && tramos.length) ? tramos : TRAMOS_DESCUENTO;
  for (let i = 0; i < lista.length; i++) {
    if (cantConDesc >= lista[i].min) {
      return lista[i];
    }
  }
  return { min: 1, pct: 0, key: 'base' };
}

function leerEscalasDescuento_(ss) {
  const keysOrdenadas = ['off5', 'off8', 'off11', 'off13', 'off15', 'off22', 'off30'];
  try {
    const hojaCalc = ss ? ss.getSheetByName('Calculadora de Precios') : null;
    if (!hojaCalc || hojaCalc.getLastRow() < 22) {
      return TRAMOS_DESCUENTO.slice();
    }
    const vals = hojaCalc.getRange(16, 13, 7, 2).getValues();
    const salida = [];
    for (let i = 0; i < vals.length; i++) {
      const minCant = Math.floor(parsearNumero_(vals[i][0]));
      const rawPct = parsearNumero_(vals[i][1]);
      const pctInt = rawPct > 0 && rawPct <= 1 ? Math.round(rawPct * 100) : Math.round(rawPct);
      if (minCant > 0 && pctInt > 0) {
        salida.push({
          min: minCant,
          pct: pctInt,
          key: keysOrdenadas[i] || ('off' + pctInt),
        });
      }
    }
    if (!salida.length) return TRAMOS_DESCUENTO.slice();
    salida.sort(function (a, b) { return b.min - a.min; });
    return salida;
  } catch (_) {
    return TRAMOS_DESCUENTO.slice();
  }
}

function jsonResponse_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function abrirSpreadsheet_() {
  let ss = null;
  try {
    ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  } catch (_) {
    ss = SpreadsheetApp.getActiveSpreadsheet();
  }
  if (!ss) {
    throw new Error('No se pudo abrir la planilla de Google Sheets (' + SPREADSHEET_ID + ').');
  }
  return ss;
}

function obtenerHojaMayorista_(ss) {
  const hojas = ss.getSheets();
  for (let i = 0; i < hojas.length; i++) {
    if (hojas[i].getSheetId() === TARGET_SHEET_GID) {
      return hojas[i];
    }
  }
  const fallback = ss.getSheetByName(FALLBACK_SHEET_NAME);
  if (!fallback) {
    throw new Error(
      'No se encontró la hoja gid=' + TARGET_SHEET_GID + ' ni la pestaña "' + FALLBACK_SHEET_NAME + '".'
    );
  }
  return fallback;
}

function obtenerOCrearHoja_(ss, nombre, encabezados) {
  let hoja = ss.getSheetByName(nombre);
  if (!hoja) {
    hoja = ss.insertSheet(nombre);
    hoja.getRange(1, 1, 1, encabezados.length).setValues([encabezados]);
    hoja.setFrozenRows(1);
  }
  return hoja;
}

function generarPedidoId_(ss) {
  const fechaTag = Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'yyyyMMdd');
  const sufijo = Math.floor(1000 + Math.random() * 9000);
  return 'VG-' + fechaTag + '-' + sufijo;
}

function obtenerOCrearCarpetaDrive_() {
  let carpetaPadre = null;
  try {
    const file = DriveApp.getFileById(SPREADSHEET_ID);
    const parents = file.getParents();
    if (parents.hasNext()) {
      carpetaPadre = parents.next();
    }
  } catch (_) {
    carpetaPadre = null;
  }

  const base = carpetaPadre || DriveApp.getRootFolder();
  const existentes = base.getFoldersByName(DRIVE_DB_FOLDER_NAME);
  if (existentes.hasNext()) {
    return existentes.next();
  }
  return base.createFolder(DRIVE_DB_FOLDER_NAME);
}

function obtenerOCrearCarpetaFacturas_() {
  const padre = obtenerOCrearCarpetaDrive_();
  const existentes = padre.getFoldersByName(DRIVE_FACTURAS_FOLDER_NAME);
  if (existentes.hasNext()) {
    return existentes.next();
  }
  return padre.createFolder(DRIVE_FACTURAS_FOLDER_NAME);
}

function obtenerBlobFactura_(facturaRef, pedidoId) {
  if (typeof DriveApp === 'undefined' || !DriveApp) return null;
  const ref = String(facturaRef || '').trim();
  const pid = String(pedidoId || '').trim();
  let file = null;
  try {
    if (ref) {
      let fileId = '';
      const mPath = ref.match(/\/file\/d\/([A-Za-z0-9_-]{10,})/);
      const mParam = ref.match(/[?&]id=([A-Za-z0-9_-]{10,})/);
      if (mPath && mPath[1]) fileId = mPath[1];
      else if (mParam && mParam[1]) fileId = mParam[1];
      else if (/^[A-Za-z0-9_-]{20,}$/.test(ref)) fileId = ref;

      if (fileId && typeof DriveApp.getFileById === 'function') {
        file = DriveApp.getFileById(fileId);
      } else {
        const carpeta = obtenerOCrearCarpetaFacturas_();
        if (carpeta && typeof carpeta.getFilesByName === 'function') {
          const it = carpeta.getFilesByName(ref);
          if (it.hasNext()) file = it.next();
        }
      }
    } else if (pid) {
      const carpeta = obtenerOCrearCarpetaFacturas_();
      if (carpeta && typeof carpeta.getFiles === 'function') {
        const itAll = carpeta.getFiles();
        while (itAll.hasNext()) {
          const f = itAll.next();
          if (String(f.getName() || '').indexOf(pid) !== -1) {
            file = f;
            break;
          }
        }
      }
    }
    if (!file) return null;
    return {
      blob: file.getBlob(),
      nombre: file.getName(),
      url: typeof file.getUrl === 'function' ? file.getUrl() : '',
    };
  } catch (_) {
    return null;
  }
}

function csvEscape_(valor) {
  const txt = String(valor === null || valor === undefined ? '' : valor);
  if (txt.indexOf('"') !== -1 || txt.indexOf(',') !== -1 || txt.indexOf('\n') !== -1 || txt.indexOf('\r') !== -1) {
    return '"' + txt.replace(/"/g, '""') + '"';
  }
  return txt;
}

function inicializarArchivosDrive_(carpeta) {
  const jsonFiles = carpeta.getFilesByName(DRIVE_DB_JSON_NAME);
  if (!jsonFiles.hasNext()) {
    const initJson = {
      sistema: 'Vicky GurumiS & Trapillo Mayorista',
      spreadsheetId: SPREADSHEET_ID,
      ultimaActualizacion: new Date().toISOString(),
      totalRegistros: 0,
      registros: [],
    };
    carpeta.createFile(DRIVE_DB_JSON_NAME, JSON.stringify(initJson, null, 2), MimeType.PLAIN_TEXT);
  }

  const csvFiles = carpeta.getFilesByName(DRIVE_DB_CSV_NAME);
  if (!csvFiles.hasNext()) {
    const header = '\uFEFFpedido_id,fecha_iso,origen,cliente,contacto,tipo_combo,cant_P,cant_M,cant_G,cant_GG,adicionales,monto_adicional,total_estimado,hoja_destino,fila_destino,estado\n';
    carpeta.createFile(DRIVE_DB_CSV_NAME, header, MimeType.CSV);
  }
}

function guardarEnDriveDB_(registro) {
  const carpeta = obtenerOCrearCarpetaDrive_();
  inicializarArchivosDrive_(carpeta);
  try {
    obtenerOCrearCarpetaFacturas_();
  } catch (_) {
    // No bloquear diagnóstico si la carpeta no pudo crearse
  }

  // 1. Actualizar JSON acumulativo
  const jsonFile = carpeta.getFilesByName(DRIVE_DB_JSON_NAME).next();
  let dbObj = {
    sistema: 'Vicky GurumiS & Trapillo Mayorista',
    spreadsheetId: SPREADSHEET_ID,
    ultimaActualizacion: registro.fechaIso,
    totalRegistros: 0,
    registros: [],
  };
  try {
    const parsed = JSON.parse(jsonFile.getBlob().getDataAsString('UTF-8'));
    if (parsed && Array.isArray(parsed.registros)) {
      dbObj = parsed;
    }
  } catch (_) {
    // Si estuviera vacío o corrupto, reinicia conservando estructura válida
  }
  dbObj.ultimaActualizacion = registro.fechaIso;
  dbObj.registros.push(registro);
  dbObj.totalRegistros = dbObj.registros.length;
  jsonFile.setContent(JSON.stringify(dbObj, null, 2));

  // 2. Actualizar CSV acumulativo (UTF-8 con BOM para abrir directo en Excel)
  const csvFile = carpeta.getFilesByName(DRIVE_DB_CSV_NAME).next();
  const csvActual = csvFile.getBlob().getDataAsString('UTF-8');
  const filaCsv = [
    registro.pedidoId,
    registro.fechaIso,
    registro.origen,
    registro.cliente,
    registro.contacto,
    registro.tipoCombo,
    registro.cantP,
    registro.cantM,
    registro.cantG,
    registro.cantGG,
    registro.adicionalesTexto,
    registro.montoAdicional,
    registro.totalEstimado,
    registro.hojaDestino,
    registro.filaDestino,
    registro.estado,
  ].map(csvEscape_).join(',') + '\n';
  csvFile.setContent(csvActual + filaCsv);

  return {
    folderName: carpeta.getName(),
    folderUrl: carpeta.getUrl(),
    totalRegistros: dbObj.totalRegistros,
  };
}

function obtenerOCrearHojaConfigTienda_(ss) {
  let hoja = ss.getSheetByName(CONFIG_TIENDA_SHEET_NAME);
  const colsEsperadas = ['clave', 'valor', 'descripcion'];
  const defaults = [
    ['demora_dias_habiles', MIN_DEMORA_DIAS_HABILES, 'Demora actual de elaboración en días hábiles (mínimo 7). Cambiá este número para actualizar toda la web y los emails.'],
    ['email_tienda', DEFAULT_TIENDA_EMAIL, 'Email donde llegan las copias de todos los pedidos web.'],
    ['mensaje_demora', 'Cuentan desde la imputación del pago. Si tu pedido está listo antes, ¡te avisamos!', 'Aclaración complementaria de demora y pago.'],
    ['alias_pago', '', 'Alias para depósito/transferencia (solo se muestra al cliente DESPUÉS de confirmar su pedido).'],
    ['cbu_pago', '', 'CBU o CVU opcional para depósito/transferencia (oculto hasta confirmar el pedido).'],
    ['titular_pago', '', 'Nombre del titular de la cuenta (opcional).'],
    ['entidad_pago', '', 'Banco o billetera virtual (opcional, ej: Naranja X).'],
    ['video_comunidad_url', '', 'URL del video destacado en la sección Comunidad (YouTube, Google Drive o assets/video/comunidad.mp4). Opcional.'],
  ];
  if (!hoja) {
    hoja = ss.insertSheet(CONFIG_TIENDA_SHEET_NAME);
    const iniciales = [colsEsperadas].concat(defaults);
    hoja.getRange(1, 1, iniciales.length, colsEsperadas.length).setValues(iniciales);
    hoja.setFrozenRows(1);
    return hoja;
  }

  const lastRow = hoja.getLastRow();
  const existentes = {};
  if (lastRow >= 2) {
    const keysCol = hoja.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < keysCol.length; i++) {
      const k = String(keysCol[i][0] || '').trim().toLowerCase();
      if (k) existentes[k] = true;
    }
  }
  for (let i = 0; i < defaults.length; i++) {
    if (!existentes[defaults[i][0]]) {
      hoja.appendRow(defaults[i]);
    }
  }
  return hoja;
}

function leerConfigTienda_(ss) {
  const hoja = obtenerOCrearHojaConfigTienda_(ss);
  const lastRow = hoja.getLastRow();
  const cfgMap = {};
  if (lastRow >= 2) {
    const vals = hoja.getRange(2, 1, lastRow - 1, Math.min(3, Math.max(2, hoja.getLastColumn()))).getValues();
    for (let i = 0; i < vals.length; i++) {
      const k = String(vals[i][0] || '').trim().toLowerCase();
      if (k) cfgMap[k] = vals[i][1];
    }
  }
  const demoraRaw = Math.floor(parsearNumero_(cfgMap.demora_dias_habiles) || MIN_DEMORA_DIAS_HABILES);
  const demoraDiasHabiles = Math.max(MIN_DEMORA_DIAS_HABILES, demoraRaw);
  const emailTienda = String(cfgMap.email_tienda || DEFAULT_TIENDA_EMAIL).trim();
  const mensajeDemora = String(
    cfgMap.mensaje_demora || 'Cuentan desde la imputación del pago. Si tu pedido está listo antes, ¡te avisamos!'
  ).trim();
  return {
    demoraDiasHabiles: demoraDiasHabiles,
    emailTienda: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailTienda) ? emailTienda : DEFAULT_TIENDA_EMAIL,
    mensajeDemora: mensajeDemora,
    aliasPago: String(cfgMap.alias_pago || '').trim(),
    cbuPago: String(cfgMap.cbu_pago || '').trim(),
    titularPago: String(cfgMap.titular_pago || '').trim(),
    entidadPago: String(cfgMap.entidad_pago || '').trim(),
    videoComunidadUrl: String(cfgMap.video_comunidad_url || '').trim(),
  };
}

function formatearTextoDemora_(demora) {
  const d = Math.floor(Number(demora) || MIN_DEMORA_DIAS_HABILES);
  return d <= 7 ? 'entre 5 a 7 días hábiles' : (d + ' días hábiles');
}

function construirDatosPagoPublicos_(configTienda) {
  if (!configTienda) return null;
  const datos = {};
  if (configTienda.aliasPago) datos.alias = configTienda.aliasPago;
  if (configTienda.cbuPago) datos.cbu = configTienda.cbuPago;
  if (configTienda.titularPago) datos.titular = configTienda.titularPago;
  if (configTienda.entidadPago) datos.entidad = configTienda.entidadPago;
  return Object.keys(datos).length > 0 ? datos : null;
}

function construirBloquePremioHtml_(premioInfo, totalOrig, esc) {
  if (!premioInfo || !premioInfo.premioLabel) return { html: '', txt: '', waLine: '', descuento: 0, totalFinal: totalOrig };
  const premioLabel = String(premioInfo.premioLabel || '').trim();
  const premioTipo = String(premioInfo.premioTipo || '').trim();
  const codigoCupon = String(premioInfo.codigoCupon || '').trim();
  const descuento = Math.max(0, Number(premioInfo.descuentoAplicado) || 0);
  const totalFinal = Math.max(0, totalOrig - descuento);
  const descuentoFmt = '$' + Math.round(descuento).toLocaleString('es-AR');
  const totalFinalFmt = '$' + Math.round(totalFinal).toLocaleString('es-AR');

  const esTipoCupon = premioTipo && premioTipo.indexOf('cup') !== -1;
  const esTipoJuguete = premioTipo === 'toyP';
  const esTipoDescuento = premioTipo && premioTipo.indexOf('off') !== -1 && !esTipoCupon;
  const esSeguiParticipando = premioTipo === 'nada' || (!esTipoCupon && !esTipoJuguete && !esTipoDescuento);

  const premioColorMap = {
    'off5_hoy': '#27AE60', 'off7_hoy': '#2ECC71', 'off10_hoy': '#1ABC9C',
    'toyP': '#C93B4B', 'cup5': '#E67E22', 'cup8': '#D35400', 'cup10ref': '#8E44AD',
    'nada': '#95A5A6',
  };
  const premioColor = premioColorMap[premioTipo] || '#C93B4B';

  let premioHtml =
    '<div style="background:linear-gradient(135deg,#FFF0F3,#FFF8E7);border:2px dashed ' + premioColor + ';border-radius:12px;padding:14px 16px;margin:14px 0;text-align:center;">' +
      '<p style="margin:0 0 4px;font-size:13px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:' + premioColor + ';">🎄 ¡Tu premio de la ruleta!</p>' +
      '<p style="margin:0 0 6px;font-size:17px;font-weight:800;color:#27211E;">' + esc(premioLabel) + '</p>';

  if (esTipoDescuento && descuento > 0) {
    premioHtml +=
      '<p style="margin:4px 0 0;font-size:13px;color:#6B625B;">Descuento aplicado en este pedido: <strong>−' + esc(descuentoFmt) + '</strong></p>';
  } else if (esTipoJuguete) {
    premioHtml +=
      '<p style="margin:4px 0 0;font-size:13px;color:#6B625B;">¡Sumamos un juguete Pequeño de regalo al preparar tu pedido! 🐾</p>';
  } else if (esTipoCupon && codigoCupon) {
    premioHtml +=
      '<p style="margin:4px 0 0;font-size:13px;color:#6B625B;">Guardá este código para tu próxima compra (mín. $8.000, no acumulable con descuentos por cantidad):</p>' +
      '<p style="background:#FFF0F3;border:1px dashed ' + premioColor + ';border-radius:6px;padding:8px 12px;font-size:15px;font-weight:800;letter-spacing:0.5px;color:' + premioColor + ';margin:8px 0 0;">' + esc(codigoCupon) + '</p>';
  } else if (esSeguiParticipando) {
    premioHtml +=
      '<p style="margin:4px 0 0;font-size:13px;color:#6B625B;">¡Gracias por participar! La suerte te espera en tu próximo pedido 🐾</p>';
  }
  premioHtml += '</div>';

  const textoPremioTxt = esTipoDescuento && descuento > 0
    ? ('• Premio ruleta: ' + premioLabel + ' (−' + descuentoFmt + ' → Importe final a transferir: ' + totalFinalFmt + ')')
    : esTipoCupon && codigoCupon
    ? ('• Premio ruleta: ' + premioLabel + ' | Código cupón: ' + codigoCupon)
    : esTipoJuguete
    ? ('• Premio ruleta: ¡Juguete P de regalo! Lo sumamos al preparar tu pedido.')
    : ('• Premio ruleta: ' + premioLabel);

  const waLine = '• *Premio ruleta:* ' + premioLabel + (codigoCupon ? (' (Código: ' + codigoCupon + ')') : '');
  return {
    html: premioHtml,
    txt: textoPremioTxt,
    waLine: waLine,
    descuento: descuento,
    totalFinal: totalFinal,
    esTipoDescuento: esTipoDescuento,
  };
}

function enviarEmailsPedido_(registro, detalleItems, configTienda, premioInfo) {
  const resultado = { clienteEnviado: false, tiendaEnviado: false, error: null };
  if (typeof MailApp === 'undefined' || !MailApp || typeof MailApp.sendEmail !== 'function') {
    return resultado;
  }
  try {
    const demora = configTienda ? configTienda.demoraDiasHabiles : MIN_DEMORA_DIAS_HABILES;
    const txtDemora = formatearTextoDemora_(demora);
    const msgDemora = configTienda && configTienda.mensajeDemora
      ? configTienda.mensajeDemora
      : 'Cuentan desde la imputación del pago. Si tu pedido está listo antes, ¡te avisamos!';
    const datosPago = construirDatosPagoPublicos_(configTienda);
    const etiquetaItem = function (it) {
      const base = it.nombreCompleto || it.nombre || it.codigo;
      if (!it.modelo) return base;
      return base + ' — Modelo ' + it.modelo + (it.fotoSlot ? (' (Foto ' + it.fotoSlot + ')') : '');
    };
    const lineasProd = (detalleItems || []).map(function (it) {
      return '• ' + it.cantidad + 'x ' + etiquetaItem(it) + ': $' + Math.round(it.subtotal).toLocaleString('es-AR');
    });
    const sinDemora = registro.tieneDemora === false;
    const demoraTxt = sinDemora
      ? 'Stock disponible — Sin demora de elaboración (se coordina entrega/envío apenas se acredite el pago).'
      : ('Elaboración artesanal a pedido: ' + txtDemora + ' contados a partir de la imputación del pago; si está antes, ¡te avisamos!');
    const esc = function (s) {
      return String(s == null ? '' : s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    };

    const premioEfectivo = (premioInfo && premioInfo.premioLabel)
      ? premioInfo
      : (registro.premioRuleta && registro.premioRuleta.premioLabel ? registro.premioRuleta : null);
    const totalOrig = Number(registro.totalEstimado) || 0;
    const premioBlock = construirBloquePremioHtml_(premioEfectivo, totalOrig, esc);
    const totalOrigFmt = '$' + Math.round(totalOrig).toLocaleString('es-AR');
    const totalFinalFmt = '$' + Math.round(premioBlock.totalFinal).toLocaleString('es-AR');
    const descuentoFmt = '$' + Math.round(premioBlock.descuento).toLocaleString('es-AR');
    const tieneDescuentoRuleta = premioBlock.esTipoDescuento && premioBlock.descuento > 0;
    const totalFmt = tieneDescuentoRuleta ? totalFinalFmt : totalOrigFmt;

    const notasParaMostrar = registro.notasCliente !== undefined
      ? String(registro.notasCliente || '').trim()
      : (registro.adicionalesTexto && registro.adicionalesTexto !== 'Ninguno' ? String(registro.adicionalesTexto).trim() : '');
    const waLineas = [
      '🐾 *NUEVO PEDIDO — VICKY GURUMIS MASCOTAS (' + registro.pedidoId + ')*',
      '• *Cliente:* ' + registro.cliente,
      registro.dni ? ('• *DNI:* ' + registro.dni) : '',
      '• *WhatsApp:* ' + registro.contacto,
      registro.email ? ('• *Email:* ' + registro.email) : '',
      '• *Modalidad:* ' + registro.tipoCombo,
    ].concat(
      (detalleItems || []).map(function (it) {
        return '• *' + etiquetaItem(it) + ':* ' + it.cantidad + ' u. ($' + Math.round(it.subtotal).toLocaleString('es-AR') + ')';
      })
    ).concat([
      notasParaMostrar ? ('• *Notas / Adicionales:* ' + notasParaMostrar) : '',
      premioBlock.waLine || '',
      tieneDescuentoRuleta
        ? ('• *Subtotal:* ' + totalOrigFmt + ' (−' + descuentoFmt + ' ruleta) → *Total a transferir:* ' + totalFinalFmt)
        : ('• *Total estimado:* ' + totalOrigFmt),
      sinDemora
        ? '• *Disponibilidad:* ✅ Stock disponible (sin demora de elaboración).'
        : ('• *Demora estimada:* ' + txtDemora + ' a partir de la imputación del pago; si está antes, ¡te avisamos!.'),
    ]);
    if (datosPago) {
      waLineas.push('');
      waLineas.push('💳 *DATOS PARA ABONAR (DEPÓSITO / TRANSFERENCIA):*');
      if (datosPago.alias) waLineas.push('• *Alias:* ' + datosPago.alias);
      if (datosPago.cbu) waLineas.push('• *CBU / CVU:* ' + datosPago.cbu);
      if (datosPago.titular) waLineas.push('• *Titular:* ' + datosPago.titular);
      if (datosPago.entidad) waLineas.push('• *Entidad:* ' + datosPago.entidad);
      waLineas.push('• *Importe a transferir:* ' + totalFmt);
    }
    waLineas.push('• _Realizo el pago y adjunto el comprobante por acá para comenzar la elaboración._');
    const waTextoComprobante = waLineas.filter(function (l) { return l !== ''; }).join('\n');
    const waTiendaUrl = 'https://wa.me/' + DEFAULT_TIENDA_WHATSAPP + '?text=' + encodeURIComponent(waTextoComprobante);

    const lineasPagoTxt = [];
    if (datosPago) {
      lineasPagoTxt.push('DATOS PARA ABONAR (DEPÓSITO / TRANSFERENCIA):');
      if (datosPago.alias) lineasPagoTxt.push('• Alias: ' + datosPago.alias);
      if (datosPago.cbu) lineasPagoTxt.push('• CBU / CVU: ' + datosPago.cbu);
      if (datosPago.titular) lineasPagoTxt.push('• Titular: ' + datosPago.titular);
      if (datosPago.entidad) lineasPagoTxt.push('• Entidad: ' + datosPago.entidad);
      lineasPagoTxt.push('• Importe a transferir: ' + totalFmt);
      lineasPagoTxt.push('• Paso siguiente: Enviá tu comprobante al WhatsApp ' + DEFAULT_TIENDA_WHATSAPP_DISPLAY + ' tocando acá: ' + waTiendaUrl);
    } else {
      lineasPagoTxt.push('CÓMO SEGUIR CON EL PAGO:');
      lineasPagoTxt.push('• Reenvianos este pedido al WhatsApp ' + DEFAULT_TIENDA_WHATSAPP_DISPLAY + ' tocando acá: ' + waTiendaUrl);
    }

    const textoCliente = [
      '¡Hola ' + registro.cliente + '!',
      '',
      'Recibimos tu solicitud de pedido #' + registro.pedidoId + ' en Vicky GurumiS 🐾',
      'Estado actual: PENDIENTE DE PAGO (cuando recibamos tu comprobante e imputemos el pago te confirmamos el inicio de preparación por email).',
      '',
      'DATOS DEL CLIENTE Y PEDIDO:',
      '• Cliente: ' + registro.cliente,
      registro.dni ? ('• DNI: ' + registro.dni) : '',
      '• WhatsApp: ' + registro.contacto,
      registro.email ? ('• Email: ' + registro.email) : '',
      '• Modalidad: ' + registro.tipoCombo,
      lineasProd.length ? lineasProd.join('\n') : ('• ' + registro.tipoCombo),
      notasParaMostrar ? ('• Notas / Adicionales: ' + notasParaMostrar) : '',
      premioBlock.txt || '',
      tieneDescuentoRuleta
        ? ('• Subtotal original: ' + totalOrigFmt + ' | Descuento ruleta: −' + descuentoFmt + ' | TOTAL A TRANSFERIR: ' + totalFinalFmt)
        : ('• Total a transferir: ' + totalOrigFmt),
      '',
    ].concat(lineasPagoTxt).concat([
      '',
      'DISPONIBILIDAD Y DEMORA:',
      '• ' + demoraTxt,
      sinDemora ? '' : ('• ' + msgDemora),
      '',
      '¡Gracias por elegir tejidos artesanales hechos con amor! 💕',
      'Vicky GurumiS',
    ]).filter(function (l) { return l !== ''; }).join('\n');

    const itemsHtml = (detalleItems || []).map(function (it) {
      const hasUrl = /^https?:\/\//i.test(String(it.fotoUrl || '').trim());
      const thumbHtml = hasUrl
        ? '<img src="' + esc(it.fotoUrl) + '" alt="' + esc(etiquetaItem(it)) + '" width="48" height="48" style="width:48px;height:48px;object-fit:cover;border-radius:8px;vertical-align:middle;margin-right:10px;border:1px solid #EADBCE;">'
        : '';
      return '<li style="margin-bottom:8px;list-style:none;">' + thumbHtml + '<strong>' + it.cantidad + 'x ' + esc(etiquetaItem(it)) + '</strong> — $' + Math.round(it.subtotal).toLocaleString('es-AR') + '</li>';
    }).join('');
    let pagoHtml = '';
    if (datosPago) {
      pagoHtml =
        '<div style="background:#FCEEF1;border:1px solid #E27387;border-radius:10px;padding:12px 14px;margin:14px 0;">' +
          '<p style="margin:0 0 6px;"><strong>💳 Datos para abonar tu pedido (' + esc(totalFmt) + '):</strong></p>' +
          (tieneDescuentoRuleta
            ? '<p style="margin:0 0 6px;font-size:12px;color:#6B625B;">(Subtotal ' + esc(totalOrigFmt) + ' − descuento ruleta ' + esc(descuentoFmt) + ' = <strong>' + esc(totalFinalFmt) + '</strong>)</p>'
            : '') +
          (datosPago.alias ? '<p style="margin:0 0 4px;"><strong>Alias:</strong> ' + esc(datosPago.alias) + '</p>' : '') +
          (datosPago.cbu ? '<p style="margin:0 0 4px;"><strong>CBU / CVU:</strong> ' + esc(datosPago.cbu) + '</p>' : '') +
          (datosPago.titular ? '<p style="margin:0 0 4px;"><strong>Titular:</strong> ' + esc(datosPago.titular) + '</p>' : '') +
          (datosPago.entidad ? '<p style="margin:0 0 4px;"><strong>Entidad:</strong> ' + esc(datosPago.entidad) + '</p>' : '') +
          '<p style="margin:0 0 6px;"><strong>Importe a transferir:</strong> ' + esc(totalFmt) + '</p>' +
          '<p style="margin:8px 0 6px;">📎 Una vez abonado, enviá tu comprobante por WhatsApp al <strong>' + esc(DEFAULT_TIENDA_WHATSAPP_DISPLAY) + '</strong>:</p>' +
          '<p style="margin:4px 0 0;"><a href="' + esc(waTiendaUrl) + '" style="display:inline-block;background:#25D366;color:#FFFFFF;font-weight:700;text-decoration:none;padding:11px 18px;border-radius:10px;">💬 Enviar comprobante por WhatsApp</a></p>' +
        '</div>';
    } else {
      pagoHtml =
        '<div style="background:#FCEEF1;border:1px solid #E27387;border-radius:10px;padding:12px 14px;margin:14px 0;">' +
          '<p style="margin:0 0 6px;"><strong>💳 Pago:</strong> Reenvianos el pedido por WhatsApp al <strong>' + esc(DEFAULT_TIENDA_WHATSAPP_DISPLAY) + '</strong> para recibir el link/datos de pago y adjuntarnos el comprobante.</p>' +
          '<p style="margin:4px 0 0;"><a href="' + esc(waTiendaUrl) + '" style="display:inline-block;background:#25D366;color:#FFFFFF;font-weight:700;text-decoration:none;padding:11px 18px;border-radius:10px;">💬 Enviar comprobante por WhatsApp</a></p>' +
        '</div>';
    }
    const notasHtml = notasParaMostrar
      ? ('<p style="margin:0 0 4px;"><strong>Notas:</strong> ' + esc(notasParaMostrar) + '</p>')
      : '';
    const htmlCliente =
      '<div style="font-family:Arial,sans-serif;color:#27211E;max-width:560px;line-height:1.5;">' +
        '<h2 style="color:#D05F74;margin-bottom:4px;">¡Recibimos tu solicitud, ' + esc(registro.cliente) + '!</h2>' +
        '<p style="margin-top:0;color:#6B625B;">Solicitud <strong>#' + esc(registro.pedidoId) + '</strong> registrada en Vicky GurumiS.</p>' +
        '<div style="background:#FFF6E5;border:1px solid #E5B95C;border-radius:10px;padding:10px 14px;margin:12px 0;">' +
          '<p style="margin:0;color:#6B4A00;"><strong>⏳ Estado actual: PENDIENTE DE PAGO.</strong> Apenas recibamos tu comprobante e imputemos el pago te enviamos la confirmación e inicio de preparación (y al entregar te enviamos tu factura).</p>' +
        '</div>' +
        '<div style="background:#FAF7F2;border:1px solid #EADBCE;border-radius:10px;padding:10px 14px;margin:12px 0;">' +
          '<p style="margin:0 0 4px;"><strong>Cliente:</strong> ' + esc(registro.cliente) + '</p>' +
          (registro.dni ? '<p style="margin:0 0 4px;"><strong>DNI:</strong> ' + esc(registro.dni) + '</p>' : '') +
          '<p style="margin:0 0 4px;"><strong>WhatsApp:</strong> ' + esc(registro.contacto) + '</p>' +
          (registro.email ? '<p style="margin:0 0 4px;"><strong>Email:</strong> ' + esc(registro.email) + '</p>' : '') +
          '<p style="margin:0 0 4px;"><strong>Modalidad:</strong> ' + esc(registro.tipoCombo) + '</p>' +
          notasHtml +
        '</div>' +
        '<ul>' + (itemsHtml || ('<li>' + esc(registro.tipoCombo) + '</li>')) + '</ul>' +
        '<p><strong>Total del pedido:</strong> ' + esc(totalOrigFmt) +
          (tieneDescuentoRuleta ? (' → <strong>Con premio ruleta: ' + esc(totalFinalFmt) + '</strong>') : '') + '</p>' +
        premioBlock.html +
        pagoHtml +
        '<div style="background:#EBF4F0;border:1px solid #C5DDD1;border-radius:10px;padding:12px 14px;margin:14px 0;">' +
          (sinDemora
            ? '<p style="margin:0;"><strong>✅ Stock disponible:</strong> tu pedido <strong>no tiene demora de elaboración</strong>. Apenas acreditemos el pago coordinamos la entrega o envío.</p>'
            : ('<p style="margin:0 0 4px;"><strong>⏳ Elaboración artesanal a pedido:</strong> sin stock inmediato, por lo que llevará <strong>' + txtDemora + '</strong> a partir de la imputación del pago.</p>' +
               '<p style="margin:0;">' + esc(msgDemora) + '</p>')) +
        '</div>' +
      '</div>';

    const subjectCliente = (premioEfectivo && premioEfectivo.premioLabel)
      ? ('🐾 Tu pedido #' + registro.pedidoId + ' + Resultado de tu Ruleta — Vicky GurumiS')
      : ('⏳ Recibimos tu solicitud de pedido #' + registro.pedidoId + ' (Pendiente de pago) — Vicky GurumiS');

    if (registro.email && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(registro.email)) {
      try {
        MailApp.sendEmail({
          to: registro.email,
          subject: subjectCliente,
          body: textoCliente,
          htmlBody: htmlCliente,
          replyTo: configTienda && configTienda.emailTienda ? configTienda.emailTienda : undefined,
        });
        resultado.clienteEnviado = true;
      } catch (errC) {
        resultado.error = errC && errC.message ? errC.message : String(errC);
      }
    }

    const emailTienda = configTienda && configTienda.emailTienda ? configTienda.emailTienda : '';
    if (emailTienda && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailTienda)) {
      const waDigits = String(registro.contacto || '').replace(/\D/g, '');
      const waClientLink = waDigits.length >= 8 ? ('https://wa.me/' + waDigits) : '';
      const textoTienda = [
        '🛒 NUEVO PEDIDO WEB #' + registro.pedidoId,
        '',
        '• Cliente: ' + registro.cliente,
        registro.dni ? ('• DNI: ' + registro.dni) : '',
        '• WhatsApp / Tel: ' + registro.contacto + (waClientLink ? (' (' + waClientLink + ')') : ''),
        '• Email cliente: ' + (registro.email || 'No informado'),
        '• Modalidad: ' + registro.tipoCombo,
        notasParaMostrar ? ('• Notas / Adicionales: ' + notasParaMostrar) : '',
        premioBlock.txt || '',
        '',
        'DETALLE:',
        lineasProd.length ? lineasProd.join('\n') : ('• ' + registro.tipoCombo),
        tieneDescuentoRuleta
          ? ('• TOTAL ORIGINAL: ' + totalOrigFmt + ' (−' + descuentoFmt + ' ruleta) → IMPORTE FINAL: ' + totalFinalFmt)
          : ('• TOTAL ESTIMADO: ' + totalOrigFmt),
        sinDemora
          ? '• Disponibilidad informada al cliente: ✅ Stock disponible (sin demora de elaboración).'
          : ('• Demora informada al cliente: ' + txtDemora + ' a partir de la imputación del pago.'),
      ].filter(function (l) { return l !== ''; }).join('\n');

      const itemsTiendaHtml = (detalleItems || []).map(function (it) {
        const rawUrl = String(it.fotoUrl || '').trim();
        const hasUrl = /^https?:\/\//i.test(rawUrl);
        const thumbHtml = hasUrl
          ? '<img src="' + esc(rawUrl) + '" alt="' + esc(etiquetaItem(it)) + '" width="56" height="56" style="width:56px;height:56px;object-fit:cover;border-radius:8px;vertical-align:middle;margin-right:10px;border:1px solid #EADBCE;">'
          : '';
        const verFotoLink = hasUrl
          ? ' · <a href="' + esc(rawUrl) + '" target="_blank" style="color:#D05F74;">Ver foto</a>'
          : '';
        return '<li style="margin-bottom:10px;list-style:none;">' + thumbHtml + '<strong>' + it.cantidad + 'x ' + esc(etiquetaItem(it)) + '</strong> — $' + Math.round(it.subtotal).toLocaleString('es-AR') + verFotoLink + '</li>';
      }).join('');
      const htmlTienda =
        '<div style="font-family:Arial,sans-serif;color:#27211E;max-width:600px;line-height:1.5;">' +
          '<h2 style="color:#D05F74;margin-bottom:6px;">🛒 Nuevo pedido web #' + esc(registro.pedidoId) + '</h2>' +
          '<div style="background:#FAF7F2;border:1px solid #EADBCE;border-radius:10px;padding:10px 14px;margin:10px 0;">' +
            '<p style="margin:0 0 4px;"><strong>Cliente:</strong> ' + esc(registro.cliente) + '</p>' +
            (registro.dni ? '<p style="margin:0 0 4px;"><strong>DNI:</strong> ' + esc(registro.dni) + '</p>' : '') +
            '<p style="margin:0 0 4px;"><strong>WhatsApp / Tel:</strong> ' + esc(registro.contacto) + (waClientLink ? (' (<a href="' + esc(waClientLink) + '">Abrir WhatsApp</a>)') : '') + '</p>' +
            '<p style="margin:0 0 4px;"><strong>Email cliente:</strong> ' + esc(registro.email || 'No informado') + '</p>' +
            '<p style="margin:0 0 4px;"><strong>Modalidad:</strong> ' + esc(registro.tipoCombo) + '</p>' +
            (registro.modelosTexto ? '<p style="margin:0 0 4px;"><strong>Modelos / Fotos:</strong> ' + esc(registro.modelosTexto) + '</p>' : '') +
            notasHtml +
          '</div>' +
          '<h3 style="margin:12px 0 6px;">Detalle de modelos pedidos:</h3>' +
          '<ul style="padding-left:0;">' + (itemsTiendaHtml || ('<li>' + esc(registro.tipoCombo) + '</li>')) + '</ul>' +
          premioBlock.html +
          '<p style="font-size:15px;"><strong>IMPORTE A TRANSFERIR:</strong> ' + esc(totalFmt) +
            (tieneDescuentoRuleta ? (' <span style="font-size:12px;color:#6B625B;">(original ' + esc(totalOrigFmt) + ' − ' + esc(descuentoFmt) + ' ruleta)</span>') : '') + '</p>' +
          '<p style="color:#6B625B;">' + (sinDemora
            ? '✅ Disponibilidad informada al cliente: <strong>Stock disponible (sin demora de elaboración)</strong>.'
            : ('⏳ Demora informada al cliente: <strong>' + txtDemora + '</strong> a partir de la imputación del pago.')) + '</p>' +
        '</div>';

      try {
        MailApp.sendEmail({
          to: emailTienda,
          subject: '🛒 Nuevo pedido #' + registro.pedidoId + ' — ' + registro.cliente + ' (' + totalFmt + ')' + (premioEfectivo && premioEfectivo.premioLabel ? (' · 🎲 ' + premioEfectivo.premioLabel) : ''),
          body: textoTienda,
          htmlBody: htmlTienda,
          replyTo: registro.email || undefined,
        });
        resultado.tiendaEnviado = true;
      } catch (errT) {
        resultado.error = (resultado.error ? resultado.error + ' | ' : '') + (errT && errT.message ? errT.message : String(errT));
      }
    }
  } catch (errGlobalMail) {
    resultado.error = errGlobalMail && errGlobalMail.message ? errGlobalMail.message : String(errGlobalMail);
  }
  return resultado;
}

function asegurarColumnasSeguimientoPedidos_(hojaPedidos) {
  if (!hojaPedidos) return;
  try {
    const titulos = ['Email Cliente', 'Factura (Link Drive)', 'Notificaciones'];
    const actual = hojaPedidos.getRange(7, 16, 1, 3).getValues()[0];
    let cambio = false;
    for (let i = 0; i < 3; i++) {
      if (!String(actual[i] || '').trim()) {
        actual[i] = titulos[i];
        cambio = true;
      }
    }
    if (cambio) {
      hojaPedidos.getRange(7, 16, 1, 3).setValues([actual]);
    }
  } catch (_) {
    // No bloquear guardado si la hoja mock tiene menos columnas
  }
}

function buscarRegistroPedidoEnLog_(ss, filaNum, clienteNombre, nuevoEstado) {
  const info = {
    logRow: 0,
    pedidoId: 'FILA-' + filaNum,
    email: '',
    dni: '',
    contacto: '',
    tipoCombo: '',
    totalEstimado: 0,
    adicionalesTexto: '',
    cantP: 0,
    cantM: 0,
    cantG: 0,
    cantGG: 0,
    tieneDemora: true,
    items: null,
    premioRuleta: null,
  };
  try {
    const logSheet = ss.getSheetByName(DB_LOG_SHEET_NAME);
    if (!logSheet || logSheet.getLastRow() < 2) return info;
    const lastRow = logSheet.getLastRow();
    const lastCol = Math.max(11, logSheet.getLastColumn());
    const vals = logSheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
    let matchIdx = -1;
    for (let i = vals.length - 1; i >= 0; i--) {
      const hojaDest = String(vals[i][7] || '').trim();
      const filaDest = Number(vals[i][8]) || 0;
      const cliLog = String(vals[i][3] || '').trim().toLowerCase();
      if (hojaDest === FALLBACK_SHEET_NAME && filaDest === filaNum) {
        if (!clienteNombre || cliLog === String(clienteNombre).trim().toLowerCase()) {
          matchIdx = i;
          break;
        }
        if (matchIdx === -1) matchIdx = i;
      }
    }
    if (matchIdx === -1) return info;

    const r = vals[matchIdx];
    info.logRow = matchIdx + 2;
    info.pedidoId = String(r[0] || info.pedidoId).trim();
    info.contacto = String(r[4] || '').trim();
    info.totalEstimado = Number(r[6]) || 0;
    try {
      const parsed = JSON.parse(String(r[10] || '{}'));
      if (parsed && typeof parsed === 'object') {
        info.email = String(parsed.email || '').trim();
        info.dni = String(parsed.dni || '').trim();
        info.tipoCombo = String(parsed.tipoCombo || '').trim();
        info.adicionalesTexto = String(parsed.adicionalesTexto || '').trim();
        info.cantP = Number(parsed.cantP) || 0;
        info.cantM = Number(parsed.cantM) || 0;
        info.cantG = Number(parsed.cantG) || 0;
        info.cantGG = Number(parsed.cantGG) || 0;
        if (parsed.tieneDemora === false) info.tieneDemora = false;
        if (Array.isArray(parsed.items)) info.items = parsed.items;
        if (parsed.premioRuleta) info.premioRuleta = parsed.premioRuleta;
        if (parsed.totalEstimado) info.totalEstimado = Number(parsed.totalEstimado) || info.totalEstimado;
      }
    } catch (_) {
      // Ignorar JSON malformado en fila histórica
    }
    if (nuevoEstado) {
      logSheet.getRange(info.logRow, 10).setValue(nuevoEstado);
    }
  } catch (_) {
    // No bloquear por error leyendo log
  }
  return info;
}

function normalizarTokenEstado_(estado) {
  const e = String(estado || '').trim();
  const low = e.toLowerCase();
  if (low === 'confirmado') return 'Confirmado';
  if (low === 'pagado') return 'Pagado';
  if (low === 'en preparación' || low === 'en preparacion') return 'En Preparación';
  if (low === 'entregado') return 'Entregado';
  if (low === 'cancelado') return 'Cancelado';
  if (low === 'pendiente') return 'Pendiente';
  return e;
}

function enviarEmailCambioEstadoPedido_(ss, filaNum, nuevoEstado, soloFactura) {
  const res = { enviado: false, tipo: '', facturaAdjunta: false, motivo: '' };
  if (!ss || filaNum < 8) return res;
  const hoja = ss.getSheetByName(FALLBACK_SHEET_NAME);
  if (!hoja) return res;

  asegurarColumnasSeguimientoPedidos_(hoja);
  const maxCol = Math.max(18, hoja.getLastColumn());
  const rowVals = hoja.getRange(filaNum, 1, 1, maxCol).getValues()[0];
  const cliente = String(rowVals[2] || '').trim();
  if (!cliente) {
    res.motivo = 'Fila sin cliente';
    return res;
  }

  const estadoReal = normalizarTokenEstado_(nuevoEstado || rowVals[14]);
  const cantP = Number(rowVals[5]) || 0;
  const cantM = Number(rowVals[6]) || 0;
  const cantG = Number(rowVals[7]) || 0;
  const cantGG = Number(rowVals[8]) || 0;
  const combo = String(rowVals[4] || '').trim();
  const adicionales = String(rowVals[9] || '').trim();
  const totalReal = Number(rowVals[13]) || 0;
  const emailCol = String(rowVals[15] || '').trim();
  const facturaRef = String(rowVals[16] || '').trim();
  const notifsActualesRaw = String(rowVals[17] || '').trim();
  const tokens = notifsActualesRaw
    ? notifsActualesRaw.split(' · ').map(function (t) { return t.trim(); }).filter(Boolean)
    : [];
  const yaNotificado = function (tok) {
    return tokens.indexOf(tok) !== -1;
  };
  const agregarToken = function (tok) {
    if (tok && tokens.indexOf(tok) === -1) tokens.push(tok);
  };

  const logInfo = buscarRegistroPedidoEnLog_(ss, filaNum, cliente, estadoReal);
  const pedidoId = logInfo.pedidoId || ('FILA-' + filaNum);
  const emailCliente = emailCol || logInfo.email;
  const configTienda = leerConfigTienda_(ss);
  const demora = configTienda ? configTienda.demoraDiasHabiles : MIN_DEMORA_DIAS_HABILES;
  const datosPago = construirDatosPagoPublicos_(configTienda);
  const totalFmt = '$' + Math.round(totalReal || logInfo.totalEstimado || 0).toLocaleString('es-AR');

  if (!emailCliente || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailCliente)) {
    res.motivo = 'Sin email válido del cliente';
    return res;
  }
  if (typeof MailApp === 'undefined' || !MailApp || typeof MailApp.sendEmail !== 'function') {
    res.motivo = 'MailApp no disponible';
    return res;
  }

  const esc = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  };

  const waLinkEstado = 'https://wa.me/' + DEFAULT_TIENDA_WHATSAPP + '?text=' + encodeURIComponent(
    'Hola Vicky! Te escribo por mi pedido #' + pedidoId + ' (' + cliente + ').'
  );
  const resumenLineas = (Array.isArray(logInfo.items) && logInfo.items.length > 0)
    ? logInfo.items.map(function (it) {
        const modTxt = it.modelo ? (' — Modelo ' + it.modelo + (it.fotoSlot ? ' (Foto ' + it.fotoSlot + ')' : '')) : '';
        return '• ' + (it.nombreCompleto || it.nombre || it.codigo) + modTxt + ': ' + it.cantidad + ' u.';
      }).concat(
        adicionales && adicionales !== 'Ninguno' && adicionales.indexOf('Nota:') !== -1
          ? ['• Notas: ' + adicionales]
          : []
      )
    : [
        cantP > 0 ? ('• Pequeño (gatos / cachorros): ' + cantP + ' u.') : '',
        cantM > 0 ? ('• Mediano (perros chicos): ' + cantM + ' u.') : '',
        cantG > 0 ? ('• Grande (perros medianos): ' + cantG + ' u.') : '',
        cantGG > 0 ? ('• Gigante (perros grandes/mordida fuerte): ' + cantGG + ' u.') : '',
        adicionales && adicionales !== 'Ninguno' ? ('• Adicionales / Notas: ' + adicionales) : '',
      ].filter(Boolean);
  const sinDemora = logInfo.tieneDemora === false;
  const resumenHtml = resumenLineas.length
    ? ('<ul>' + resumenLineas.map(function (l) { return '<li>' + esc(l.replace(/^•\s*/, '')) + '</li>'; }).join('') + '</ul>')
    : '';

  let subject = '';
  let bodyTxt = '';
  let bodyHtml = '';
  let tokenAAgregar = '';
  let adjuntos = [];
  let adjuntoFactura = null;

  if (soloFactura) {
    if (estadoReal !== 'Entregado') {
      res.motivo = 'La factura se envía junto con la entrega (estado Entregado)';
      return res;
    }
    if (yaNotificado('Factura')) {
      res.motivo = 'Factura ya enviada';
      return res;
    }
    adjuntoFactura = obtenerBlobFactura_(facturaRef, pedidoId);
    if (!adjuntoFactura || !adjuntoFactura.blob) {
      res.motivo = 'No se encontró archivo de factura válido';
      return res;
    }
    adjuntos.push(adjuntoFactura.blob);
    subject = '🧾 Tu factura del pedido #' + pedidoId + ' — Vicky GurumiS';
    bodyTxt = [
      '¡Hola ' + cliente + '!',
      '',
      'Adjuntamos la factura correspondiente a tu pedido #' + pedidoId + ' (' + totalFmt + ').',
      '',
      '¡Muchas gracias por tu compra! 💕',
      'Vicky GurumiS · WhatsApp: ' + DEFAULT_TIENDA_WHATSAPP_DISPLAY,
    ].join('\n');
    bodyHtml =
      '<div style="font-family:Arial,sans-serif;color:#27211E;max-width:560px;line-height:1.5;">' +
        '<h2 style="color:#4E876E;margin-bottom:6px;">🧾 ¡Acá tenés tu factura!</h2>' +
        '<p>¡Hola <strong>' + esc(cliente) + '</strong>! Te enviamos adjunta la factura de tu pedido <strong>#' + esc(pedidoId) + '</strong> (' + esc(totalFmt) + ').</p>' +
        resumenHtml +
        '<p style="margin-top:14px;">Cualquier consulta escribinos por WhatsApp al <strong>' + esc(DEFAULT_TIENDA_WHATSAPP_DISPLAY) + '</strong> 💕</p>' +
      '</div>';
    tokenAAgregar = 'Factura';
    res.tipo = 'Factura';
  } else {
    if (['Pagado', 'Entregado', 'Cancelado'].indexOf(estadoReal) === -1) {
      res.motivo = 'Estado sin notificación automática';
      return res;
    }
    if (yaNotificado(estadoReal)) {
      res.motivo = 'Estado ya notificado previamente';
      return res;
    }

    if (estadoReal === 'Pagado') {
      const txtDemoraPago = formatearTextoDemora_(demora);
      subject = '💳 ¡Pago acreditado! Tu pedido #' + pedidoId + ' ya está en preparación — Vicky GurumiS';
      bodyTxt = [
        '¡Hola ' + cliente + '!',
        '',
        '¡Confirmamos la imputación de tu pago por ' + totalFmt + '! Tu pedido #' + pedidoId + ' ya pasó a preparación.',
        resumenLineas.join('\n'),
        logInfo.premioRuleta && logInfo.premioRuleta.premioLabel ? ('• Premio ruleta: ' + logInfo.premioRuleta.premioLabel) : '',
        '',
        sinDemora
          ? '✅ Stock disponible: Tu pedido no tiene demora de elaboración; coordinamos la entrega/envío a la brevedad y al entregar te enviamos tu factura.'
          : ('⏳ Preparación artesanal en marcha: Desde hoy corren los plazos de elaboración (' + txtDemoraPago + '). ¡Si está listo antes, te avisamos, y al entregar te enviamos tu factura!'),
        '',
        '¡Gracias por elegir Vicky GurumiS! 💕',
      ].filter(Boolean).join('\n');
      bodyHtml =
        '<div style="font-family:Arial,sans-serif;color:#27211E;max-width:560px;line-height:1.5;">' +
          '<h2 style="color:#4E876E;margin-bottom:6px;">💳 ¡Pago acreditado y pedido en preparación!</h2>' +
          '<p>¡Hola <strong>' + esc(cliente) + '</strong>! Confirmamos la imputación de tu pago de <strong>' + esc(totalFmt) + '</strong> para el pedido <strong>#' + esc(pedidoId) + '</strong>.</p>' +
          resumenHtml +
          (logInfo.premioRuleta && logInfo.premioRuleta.premioLabel
            ? '<p style="margin:6px 0;"><strong>🎲 Premio ruleta:</strong> ' + esc(logInfo.premioRuleta.premioLabel) + '</p>'
            : '') +
          '<div style="background:#EBF4F0;border:1px solid #C5DDD1;border-radius:10px;padding:12px 14px;margin:12px 0;">' +
            (sinDemora
              ? '<p style="margin:0;"><strong>✅ Stock disponible:</strong> ¡Ya coordinamos la entrega o envío de tu pedido! Cuando te lo entreguemos recibirás tu factura.</p>'
              : ('<p style="margin:0;"><strong>⏳ Desde hoy comienza la preparación artesanal (' + esc(txtDemoraPago) + ').</strong> ¡Si está listo antes te avisamos, y con la entrega te enviamos tu factura!</p>')) +
          '</div>' +
          '<p style="color:#6B625B;">Dudas o consultas: WhatsApp <strong>' + esc(DEFAULT_TIENDA_WHATSAPP_DISPLAY) + '</strong>.</p>' +
        '</div>';
    } else if (estadoReal === 'Entregado') {
      if (facturaRef && !yaNotificado('Factura')) {
        adjuntoFactura = obtenerBlobFactura_(facturaRef, pedidoId);
        if (adjuntoFactura && adjuntoFactura.blob) {
          adjuntos.push(adjuntoFactura.blob);
        }
      }
      const hasUrlFactura = /^https?:\/\//i.test(facturaRef);
      const conFacturaTxt = adjuntoFactura
        ? ('📎 Te adjuntamos en este email tu factura (' + adjuntoFactura.nombre + ').')
        : (hasUrlFactura ? ('🧾 Podés descargar tu factura acá: ' + facturaRef) : '');
      const conFacturaHtml = adjuntoFactura
        ? '<div style="background:#FCEEF1;border:1px solid #E27387;border-radius:10px;padding:12px 14px;margin:12px 0;"><strong>📎 Factura adjunta:</strong> Encontrá tu factura (<em>' + esc(adjuntoFactura.nombre) + '</em>) adjunta en este email.</div>'
        : (hasUrlFactura
            ? '<div style="background:#FCEEF1;border:1px solid #E27387;border-radius:10px;padding:12px 14px;margin:12px 0;"><strong>🧾 Tu factura:</strong> <a href="' + esc(facturaRef) + '" target="_blank" style="color:#C93B4B;font-weight:700;">Descargar factura</a></div>'
            : '');
      subject = '🎉 ¡Tu pedido #' + pedidoId + ' fue entregado!' + (adjuntoFactura ? ' (Factura adjunta)' : '') + ' — Vicky GurumiS';
      bodyTxt = [
        '¡Hola ' + cliente + '!',
        '',
        '¡Esperamos que vos y tu mascota disfruten muchísimo sus nuevos juguetes tejidos de tu pedido #' + pedidoId + '! 🐾💕',
        resumenLineas.join('\n'),
        conFacturaTxt,
        '',
        '📸 Si querés, podés subir una foto o video corto de tu mascota feliz en nuestra galería de Comunidad:',
        STORE_PUBLIC_URL + '#comunidadSection',
        '',
        '¡Gracias por apoyar el trabajo artesanal! — Vicky GurumiS',
      ].filter(Boolean).join('\n');
      bodyHtml =
        '<div style="font-family:Arial,sans-serif;color:#27211E;max-width:560px;line-height:1.5;">' +
          '<h2 style="color:#4E876E;margin-bottom:6px;">🎉 ¡Tu pedido fue entregado!</h2>' +
          '<p>¡Hola <strong>' + esc(cliente) + '</strong>! Registramos la entrega de tu pedido <strong>#' + esc(pedidoId) + '</strong>. ¡Ojalá tu mascota lo ame! 🐾💕</p>' +
          resumenHtml +
          conFacturaHtml +
          '<p style="margin:14px 0;"><a href="' + esc(STORE_PUBLIC_URL + '#comunidadSection') + '" style="display:inline-block;background:#E27387;color:#FFFFFF;font-weight:700;text-decoration:none;padding:10px 18px;border-radius:10px;">📸 Compartir foto o video en Comunidad</a></p>' +
        '</div>';
    } else if (estadoReal === 'Cancelado') {
      subject = '❌ Tu pedido #' + pedidoId + ' fue cancelado — Vicky GurumiS';
      bodyTxt = [
        '¡Hola ' + cliente + '!',
        '',
        'Te informamos que tu pedido #' + pedidoId + ' (' + totalFmt + ') quedó marcado como Cancelado.',
        'Si fue un error o querés volver a coordinar otro pedido, escribinos por WhatsApp al ' + DEFAULT_TIENDA_WHATSAPP_DISPLAY + ': ' + waLinkEstado,
        '',
        'Vicky GurumiS',
      ].join('\n');
      bodyHtml =
        '<div style="font-family:Arial,sans-serif;color:#27211E;max-width:560px;line-height:1.5;">' +
          '<h2 style="color:#6B625B;margin-bottom:6px;">❌ Pedido cancelado</h2>' +
          '<p>¡Hola <strong>' + esc(cliente) + '</strong>! Te avisamos que el pedido <strong>#' + esc(pedidoId) + '</strong> quedó en estado <strong>Cancelado</strong>.</p>' +
          '<p>Si creés que hubo un error o querés armarlo de nuevo, escribinos por WhatsApp: <a href="' + esc(waLinkEstado) + '">' + esc(DEFAULT_TIENDA_WHATSAPP_DISPLAY) + '</a>.</p>' +
        '</div>';
    }

    tokenAAgregar = estadoReal;
    res.tipo = estadoReal;
  }

  try {
    const mailOpts = {
      to: emailCliente,
      subject: subject,
      body: bodyTxt,
      htmlBody: bodyHtml,
      replyTo: configTienda && configTienda.emailTienda ? configTienda.emailTienda : undefined,
    };
    if (adjuntos.length) {
      mailOpts.attachments = adjuntos;
      res.facturaAdjunta = true;
    }
    MailApp.sendEmail(mailOpts);
    agregarToken(tokenAAgregar);
    if (adjuntos.length) agregarToken('Factura');
    hoja.getRange(filaNum, 18).setValue(tokens.join(' · '));
    res.enviado = true;
  } catch (errSend) {
    res.motivo = errSend && errSend.message ? errSend.message : String(errSend);
  }
  return res;
}

function alEditarEstadoPedido(e) {
  if (!e || !e.range) return;
  const rango = e.range;
  const sheet = typeof rango.getSheet === 'function' ? rango.getSheet() : null;
  if (!sheet) return;
  const sheetName = sheet.getName();
  if (
    sheetName === 'Calculadora de Precios' ||
    sheetName === 'Precios Web' ||
    sheetName === CONFIG_TIENDA_SHEET_NAME
  ) {
    invalidarCacheCatalogo_();
    return;
  }
  const esHojaPedidos = sheetName === FALLBACK_SHEET_NAME ||
    (typeof sheet.getSheetId === 'function' && sheet.getSheetId() === TARGET_SHEET_GID);
  if (!esHojaPedidos) return;
  const row = rango.getRow();
  const col = rango.getColumn();
  if (row < 8 || (col !== 15 && col !== 17)) return;

  // DocumentLock separado del ScriptLock de alCambiarPlanilla para evitar contención al editar Estado
  const lock = (typeof LockService.getDocumentLock === 'function' && LockService.getDocumentLock())
    || LockService.getScriptLock();
  if (lock && typeof lock.tryLock === 'function' && !lock.tryLock(15000)) {
    if (typeof Logger !== 'undefined' && Logger && typeof Logger.log === 'function') {
      Logger.log('alEditarEstadoPedido omitido por lock timeout en fila=' + row + ' col=' + col);
    }
    return;
  }
  try {
    const ss = (typeof e.source !== 'undefined' && e.source) ? e.source : abrirSpreadsheet_();
    if (col === 15) {
      invalidarCacheCatalogo_();
    }
    const estadoCelda = sheet.getRange(row, 15).getValue();
    const res = enviarEmailCambioEstadoPedido_(ss, row, estadoCelda, col === 17);
    if (typeof Logger !== 'undefined' && Logger && typeof Logger.log === 'function') {
      Logger.log('alEditarEstadoPedido fila=' + row + ' col=' + col + ' -> ' + JSON.stringify(res));
    }
    return res;
  } finally {
    if (lock && typeof lock.releaseLock === 'function') {
      try { lock.releaseLock(); } catch (_) {}
    }
  }
}

function normalizarClaveTamano_(txt) {
  return String(txt || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function esProductoNoEstandar_(codNorm, nombreNorm, catNorm) {
  return (
    codNorm.indexOf('pelota') !== -1 ||
    nombreNorm.indexOf('pelota') !== -1 ||
    catNorm.indexOf('pelota') !== -1
  );
}

function clasificarTamanoEstandar_(codigo, item) {
  const codNorm = normalizarClaveTamano_(codigo);
  const etqNorm = normalizarClaveTamano_(item && item.etiqueta ? item.etiqueta : '');
  const nombreNorm = normalizarClaveTamano_(item && (item.nombre || item.producto) ? (item.nombre || item.producto) : '');
  const catNorm = normalizarClaveTamano_(item && item.categoria ? item.categoria : '');

  if (esProductoNoEstandar_(codNorm, nombreNorm, catNorm)) {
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

function formatearNombreCompletoProducto_(codigo, item) {
  const nombreRaw = String((item && (item.nombre || item.producto)) || codigo || '').trim();
  const catRaw = String((item && item.categoria) || '').trim();
  const etqRaw = String((item && item.etiqueta) || '').trim();
  const nombreNorm = normalizarClaveTamano_(nombreRaw);
  const catNorm = normalizarClaveTamano_(catRaw);
  const codNorm = normalizarClaveTamano_(codigo);

  let baseNombre = nombreRaw || String(codigo || '');
  const esCatGenerica = !catNorm || /^(elegi|catalogo|productos|general)\b/.test(catNorm);
  if (!esCatGenerica && nombreNorm.indexOf(catNorm) === -1) {
    baseNombre = catRaw + ' — ' + baseNombre;
  }

  const soloSubtituloTamano = /^(pequeno|pequena|chico|chica|mediano|mediana|grande|gigante)\b/.test(nombreNorm);
  const esCodSoloTamano = /^(p|m|g|gg|xs|s|l|xl|xxl)$/.test(codNorm);
  if (soloSubtituloTamano && codNorm && !esCodSoloTamano && nombreNorm.indexOf(codNorm) === -1) {
    const codLegible = String(codigo || '').replace(/[_-]+/g, ' ').trim();
    if (codLegible) {
      baseNombre = codLegible + ' — ' + baseNombre;
    }
  } else if (etqRaw) {
    const etqNorm = normalizarClaveTamano_(etqRaw);
    if (etqNorm && normalizarClaveTamano_(baseNombre).indexOf(etqNorm) === -1) {
      baseNombre = baseNombre + ' [' + etqRaw + ']';
    }
  }
  return baseNombre;
}

function asegurarColumnaPorEncabezado_(hojaPedidos, titulo) {
  const lastCol = Math.max(18, hojaPedidos.getLastColumn ? hojaPedidos.getLastColumn() : 18);
  const headers = hojaPedidos.getRange(7, 1, 1, lastCol).getValues()[0];
  const targetNorm = String(titulo || '').trim().toLowerCase();
  for (let c = 0; c < headers.length; c++) {
    if (String(headers[c] || '').trim().toLowerCase() === targetNorm) {
      return c + 1;
    }
  }
  const nuevaCol = Math.max(19, lastCol + 1);
  hojaPedidos.getRange(7, nuevaCol).setValue(titulo);
  return nuevaCol;
}

function guardarPedido(datos) {
  if (!datos || typeof datos !== 'object') {
    throw new Error('Payload de pedido inválido.');
  }

  if (String(datos.websiteHp || '').trim() !== '') {
    return { result: 'error', error: 'Solicitud rechazada.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    const ss = abrirSpreadsheet_();
    const tz = ss.getSpreadsheetTimeZone();
    const ahora = new Date();
    const fechaHoy = Utilities.formatDate(ahora, tz, 'yyyy-MM-dd');
    const fechaIso = ahora.toISOString();
    const pedidoId = generarPedidoId_(ss);

    const origen = String(datos.origen || 'trapillo_mayorista').trim();
    const cliente = String(datos.cliente || 'Sin Nombre').trim();
    const dniCliente = String(datos.dni || '').replace(/\D/g, '').slice(0, 11);
    const contacto = String(datos.contacto || 'Sin Contacto').trim();
    const emailCliente = String(datos.email || '').trim().slice(0, 120);
    const tipoCombo = String(datos.tipoCombo || (origen === 'vicky_gurumis' ? 'Vicky GurumiS' : 'Mezcla Libre')).trim();
    const adicionalesNota = String(datos.adicionalesTexto || '').trim();
    const configTienda = leerConfigTienda_(ss);
    const detalleItemsEmail = [];
    const MAX_PER_ITEM = 50;
    const MAX_TOTAL_ORDER = 100;

    // Arma mapa de cantidades por código y lista de variantes (modelo/fotoSlot)
    const cantidadesPorCodigo = {};
    const variantesPedidas = [];
    const variantesIdx = {};
    if (Array.isArray(datos.items) && datos.items.length > 0) {
      for (let i = 0; i < datos.items.length; i++) {
        const it = datos.items[i];
        if (!it) continue;
        const cod = String(it.codigo || '').trim();
        const cant = Math.max(0, Math.floor(Number(it.cantidad) || 0));
        if (cod && cant > 0) {
          cantidadesPorCodigo[cod] = (cantidadesPorCodigo[cod] || 0) + cant;
          const slot = Math.max(0, Math.floor(Number(it.fotoSlot) || 0));
          const mod = String(it.modelo || '').trim();
          const fUrl = String(it.fotoUrl || '').trim();
          const vKey = cod + '::' + slot;
          if (variantesIdx[vKey] !== undefined) {
            variantesPedidas[variantesIdx[vKey]].cantidad += cant;
          } else {
            variantesIdx[vKey] = variantesPedidas.length;
            variantesPedidas.push({
              codigo: cod,
              modelo: mod,
              fotoSlot: slot,
              fotoUrl: fUrl,
              cantidad: cant,
            });
          }
        }
      }
    } else {
      const legacy = {
        P: datos.cantP,
        M: datos.cantM,
        G: datos.cantG,
        GG: datos.cantGG,
        pelotaChica: datos.cantPelotaChica,
        pelotaGrande: datos.cantPelotaGrande,
      };
      const keys = Object.keys(legacy);
      for (let i = 0; i < keys.length; i++) {
        const cant = Math.max(0, Math.floor(Number(legacy[keys[i]]) || 0));
        if (cant > 0) {
          cantidadesPorCodigo[keys[i]] = cant;
          variantesPedidas.push({
            codigo: keys[i],
            modelo: '',
            fotoSlot: 0,
            fotoUrl: '',
            cantidad: cant,
          });
        }
      }
    }

    const codigosPedidos = Object.keys(cantidadesPorCodigo);
    let cantP = cantidadesPorCodigo.P || 0;
    let cantM = cantidadesPorCodigo.M || 0;
    let cantG = cantidadesPorCodigo.G || 0;
    let cantGG = cantidadesPorCodigo.GG || 0;
    let adicionalesTexto = adicionalesNota || 'Ninguno';
    let modelosTexto = '';
    let montoAdicional = Number(datos.montoAdicional) || 0;
    let totalEstimado = Number(datos.totalEstimado) || 0;

    let detallePrecios = null;
    let cache = null;
    let rateKey = '';
    let rateCount = 0;
    let totalItemsPedido = cantP + cantM + cantG + cantGG;
    let tierPedido = { pct: 0, key: 'base' };
    let tieneDemora = false;
    const itemsConDemora = [];
    let notaExtraTexto = '';

    if (origen !== 'vicky_gurumis') {
      if (cliente.length < 3 || !(/[a-zA-ZáéíóúÁÉÍÓÚñÑ]{2,}/.test(cliente))) {
        return { result: 'error', error: 'Ingresá un nombre o tienda válido (mínimo 3 caracteres).' };
      }

      if (dniCliente.length < 7 || dniCliente.length > 11) {
        return { result: 'error', error: 'Ingresá un DNI válido (7 a 8 dígitos, o CUIT/CUIL de 11 dígitos) para cerrar el pedido.' };
      }

      const digitosContacto = contacto.replace(/\D/g, '');
      const esTelefono = digitosContacto.length >= 8 && digitosContacto.length <= 15;
      if (!esTelefono) {
        return { result: 'error', error: 'Ingresá tu número de celular / WhatsApp (8 a 15 dígitos) para cerrar el pedido.' };
      }
      if (!emailCliente || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailCliente)) {
        return { result: 'error', error: 'Ingresá un email válido para enviarte la copia del pedido.' };
      }

      let totalItems = 0;
      for (let i = 0; i < codigosPedidos.length; i++) {
        const cant = cantidadesPorCodigo[codigosPedidos[i]];
        totalItems += cant;
        if (cant > MAX_PER_ITEM) {
          return {
            result: 'error',
            error: 'El máximo por producto en pedidos web es de ' + MAX_PER_ITEM + ' unidades. Para más cantidad escribinos por WhatsApp.',
          };
        }
      }
      totalItemsPedido = totalItems;
      if (totalItems < 1) {
        return { result: 'error', error: 'Seleccioná al menos 1 producto para enviar el pedido.' };
      }
      if (totalItems > MAX_TOTAL_ORDER) {
        return {
          result: 'error',
          error: 'El máximo por pedido web es de ' + MAX_TOTAL_ORDER + ' unidades. Para compras mayores escribinos directo por WhatsApp.',
        };
      }

      cache = CacheService.getScriptCache();
      const normContacto = contacto.toLowerCase().replace(/[^a-z0-9]/g, '');
      rateKey = 'vg_rl_' + normContacto;
      rateCount = Number(cache.get(rateKey) || '0');
      if (rateCount >= 2) {
        return {
          result: 'error',
          error: 'Ya recibimos pedidos recientes con ese contacto. Esperá unos minutos o escribinos por WhatsApp.',
        };
      }

      detallePrecios = leerPreciosDetalle_(ss);
      let totalConDescuento = 0;
      for (let i = 0; i < codigosPedidos.length; i++) {
        const cod = codigosPedidos[i];
        const cant = cantidadesPorCodigo[cod];
        const item = detallePrecios.mapa[cod];
        if (!item || !item.activo) {
          return {
            result: 'error',
            error: 'El producto "' + (item ? item.nombre : cod) + '" no está disponible en este momento.',
            catalogo: detallePrecios.catalogo,
            packs: leerPacksActivos_(ss),
            precios: detallePrecios.objeto,
          };
        }
        if (item.aplicaDescuento) totalConDescuento += cant;
      }

      // Recalcular totales reales del lado del servidor con los precios actuales de Precios Web y escala de Calculadora
      const escalasActivas = leerEscalasDescuento_(ss);
      const tier = obtenerTramoDescuento_(totalConDescuento, escalasActivas);
      tierPedido = tier;
      const tierKey = tier.key;
      let totalRecalculado = 0;
      let montoAdicionalReal = 0;
      const detallePorCodigo = {};
      const ordenCodigosDetalle = [];
      const modelosLista = [];
      const metaPorCodigo = {};
      const notaDirecta = String(datos.notaUsuario || '').trim();
      if (notaDirecta) {
        notaExtraTexto = notaDirecta;
      } else if (adicionalesNota && adicionalesNota !== 'Ninguno') {
        const partesNota = adicionalesNota.split('|')
          .map(function (p) { return p.trim(); })
          .filter(function (p) { return /^nota:/i.test(p); })
          .map(function (p) { return p.replace(/^nota:\s*/i, '').trim(); })
          .filter(Boolean);
        if (partesNota.length > 0) {
          notaExtraTexto = partesNota.join(' | ');
        }
      }
      cantP = 0;
      cantM = 0;
      cantG = 0;
      cantGG = 0;
      for (let i = 0; i < codigosPedidos.length; i++) {
        const cod = codigosPedidos[i];
        const cant = cantidadesPorCodigo[cod];
        const item = detallePrecios.mapa[cod];
        const unit = item.aplicaDescuento ? item[tierKey] : item.base;
        const subtotal = cant * unit;
        totalRecalculado += subtotal;

        const nombreCompleto = formatearNombreCompletoProducto_(cod, item);
        const tamano = clasificarTamanoEstandar_(cod, item);
        const sinStockInmediato = item.stock === null || item.stock === undefined || cant > item.stock;
        if (sinStockInmediato) {
          tieneDemora = true;
          itemsConDemora.push(
            item.stock > 0
              ? (nombreCompleto + ' (pedís ' + cant + ' u., hay ' + item.stock + ' en stock)')
              : (nombreCompleto + ' (a pedido)')
          );
        }

        if (tamano === 'P') {
          cantP += cant;
        } else if (tamano === 'M') {
          cantM += cant;
        } else if (tamano === 'G') {
          cantG += cant;
        } else if (tamano === 'GG') {
          cantGG += cant;
        }
        metaPorCodigo[cod] = {
          unit: unit,
          nombreCompleto: nombreCompleto,
          tamano: tamano,
          sinStockInmediato: sinStockInmediato,
        };
      }

      for (let i = 0; i < variantesPedidas.length; i++) {
        const v = variantesPedidas[i];
        const cod = v.codigo;
        const item = detallePrecios.mapa[cod];
        const meta = metaPorCodigo[cod];
        if (!item || !meta) continue;
        const subtotalVar = v.cantidad * meta.unit;

        let fotoUrlResuelta = '';
        if (Array.isArray(item.fotoSlots) && item.fotoSlots.length > 0) {
          for (let sIdx = 0; sIdx < item.fotoSlots.length; sIdx++) {
            if (item.fotoSlots[sIdx].slot === v.fotoSlot) {
              fotoUrlResuelta = item.fotoSlots[sIdx].url;
              break;
            }
          }
          if (!fotoUrlResuelta && /^https?:\/\//i.test(v.fotoUrl)) {
            fotoUrlResuelta = v.fotoUrl;
          }
          if (!fotoUrlResuelta) {
            fotoUrlResuelta = item.fotoSlots[0].url;
          }
        } else if (/^https?:\/\//i.test(v.fotoUrl)) {
          fotoUrlResuelta = v.fotoUrl;
        }

        const nombreLimpio = String(item.nombre || meta.nombreCompleto || cod).trim();
        const modeloLabel = v.fotoSlot > 0 ? (v.modelo || (cod + '-' + v.fotoSlot)) : '';
        if (v.fotoSlot > 0) {
          modelosLista.push(v.cantidad + 'x ' + nombreLimpio + ' (Foto ' + v.fotoSlot + ')');
        } else {
          modelosLista.push(v.cantidad + 'x ' + nombreLimpio + ' (Surtido)');
        }

        if (!meta.tamano) {
          montoAdicionalReal += subtotalVar;
        }

        if (!detallePorCodigo[cod]) {
          detallePorCodigo[cod] = {
            nombre: nombreLimpio,
            total: 0,
            variantes: [],
          };
          ordenCodigosDetalle.push(cod);
        }
        detallePorCodigo[cod].total += v.cantidad;
        detallePorCodigo[cod].variantes.push({
          slot: v.fotoSlot,
          cantidad: v.cantidad,
        });

        detalleItemsEmail.push({
          codigo: cod,
          modelo: modeloLabel,
          fotoSlot: v.fotoSlot,
          fotoUrl: fotoUrlResuelta,
          nombre: item.nombre,
          nombreCompleto: meta.nombreCompleto,
          tamano: meta.tamano || '',
          cantidad: v.cantidad,
          precioUnitario: meta.unit,
          subtotal: subtotalVar,
          conDemora: meta.sinStockInmediato,
        });
      }

      const listaDetallePedido = [];
      for (let i = 0; i < ordenCodigosDetalle.length; i++) {
        const entry = detallePorCodigo[ordenCodigosDetalle[i]];
        if (!entry || entry.total <= 0) continue;
        if (entry.variantes.length === 1 && entry.variantes[0].slot > 0) {
          listaDetallePedido.push(entry.total + 'x ' + entry.nombre + ' (Foto ' + entry.variantes[0].slot + ')');
        } else if (entry.variantes.length > 1) {
          const desglose = entry.variantes.map(function (vr) {
            return vr.slot > 0 ? (vr.cantidad + 'x Foto ' + vr.slot) : (vr.cantidad + 'x Surtido');
          }).join(', ');
          listaDetallePedido.push(entry.total + 'x ' + entry.nombre + ' (' + desglose + ')');
        } else {
          listaDetallePedido.push(entry.total + 'x ' + entry.nombre + ' (Surtido)');
        }
      }
      if (notaExtraTexto) {
        listaDetallePedido.push('Nota: ' + notaExtraTexto);
      }

      totalEstimado = totalRecalculado;
      montoAdicional = montoAdicionalReal;
      modelosTexto = modelosLista.length > 0 ? modelosLista.join(' | ') : '';
      adicionalesTexto = listaDetallePedido.length > 0 ? listaDetallePedido.join(' | ') : 'Ninguno';
    }

    let hojaDestino = null;
    let filaDestino = null;

    if (origen === 'vicky_gurumis') {
      if (cliente.length < 3 || !(/[a-zA-ZáéíóúÁÉÍÓÚñÑ]{2,}/.test(cliente))) {
        return { result: 'error', error: 'Ingresá un nombre válido (mínimo 3 caracteres).' };
      }
      const digitosCons = contacto.replace(/\D/g, '');
      if (digitosCons.length < 8 || digitosCons.length > 15) {
        return { result: 'error', error: 'Ingresá un número de contacto válido (8 a 15 dígitos).' };
      }
      const cacheCons = CacheService.getScriptCache();
      const keyCons = 'vg_rl_cons_' + contacto.toLowerCase().replace(/[^a-z0-9]/g, '');
      const cntCons = Number(cacheCons.get(keyCons) || '0');
      if (cntCons >= 2) {
        return { result: 'error', error: 'Ya recibimos consultas recientes con ese contacto. Esperá unos minutos.' };
      }
      cacheCons.put(keyCons, String(cntCons + 1), 600);
      if (adicionalesNota && adicionalesNota !== 'Ninguno') {
        notaExtraTexto = adicionalesNota;
      }

      hojaDestino = obtenerOCrearHoja_(ss, CONSULTAS_SHEET_NAME, [
        'ID',
        'Fecha',
        'Cliente',
        'Contacto',
        'Categoría / Producto',
        'Detalle / Consulta',
        'Estado',
      ]);
      filaDestino = Math.max(2, hojaDestino.getLastRow() + 1);
      hojaDestino.getRange(filaDestino, 1, 1, 7).setValues([[
        pedidoId,
        fechaHoy,
        cliente,
        contacto,
        tipoCombo,
        adicionalesTexto,
        'Pendiente',
      ]]);
    } else {
      hojaDestino = obtenerHojaMayorista_(ss);

      // Buscar la primera fila vacía en la columna C (Cliente), desde la fila 8 hasta fila 1000
      const maxFilaEscaneo = Math.min(1000, Math.max(8, hojaDestino.getMaxRows ? hojaDestino.getMaxRows() : 1000));
      const colC = hojaDestino.getRange(8, 3, maxFilaEscaneo - 7, 1).getValues();
      for (let i = 0; i < colC.length; i++) {
        if (colC[i][0] === '' || colC[i][0] === null) {
          filaDestino = 8 + i;
          break;
        }
      }
      if (filaDestino === null) {
        filaDestino = Math.max(maxFilaEscaneo + 1, hojaDestino.getLastRow() + 1);
      }

      // Columnas B a K: Fecha, Cliente, Contacto, Tipo Combo, P, M, G, GG, Adicionales, Monto Adicional
      hojaDestino.getRange(filaDestino, 2, 1, 10).setValues([[
        fechaHoy,
        cliente,
        contacto,
        tipoCombo,
        cantP,
        cantM,
        cantG,
        cantGG,
        adicionalesTexto,
        montoAdicional,
      ]]);

      // Columnas L..R: Total Unidades, Estado Descuento, Total Real ($), Estado, Email Cliente, Factura (Link Drive), Notificaciones
      // Se escribe totalEstimado directo para evitar que la vieja fórmula mayorista cobre de menos pedidos chicos
      asegurarColumnasSeguimientoPedidos_(hojaDestino);
      const etiquetaValidacion = tierPedido.pct > 0
        ? ('✅ ' + tierPedido.pct + '% OFF (' + totalItemsPedido + ' u.)')
        : ('Venta Minorista (' + totalItemsPedido + ' u.)');
      hojaDestino.getRange(filaDestino, 12).setValue(totalItemsPedido);
      const celdaM = hojaDestino.getRange(filaDestino, 13);
      if (!celdaM.getFormula || !celdaM.getFormula()) {
        celdaM.setValue(etiquetaValidacion);
      }
      hojaDestino.getRange(filaDestino, 14, 1, 5).setValues([[
        totalEstimado,
        'Pendiente',
        emailCliente,
        '',
        'Esperando ruleta',
      ]]);
      if (dniCliente) {
        try {
          const colDni = asegurarColumnaPorEncabezado_(hojaDestino, 'DNI');
          hojaDestino.getRange(filaDestino, colDni).setValue(dniCliente);
        } catch (_) {
          // No bloquear guardado si la hoja mock tiene restricciones de columna
        }
      }
      if (modelosTexto) {
        try {
          const colModelos = asegurarColumnaPorEncabezado_(hojaDestino, 'Modelos / Fotos');
          hojaDestino.getRange(filaDestino, colModelos).setValue(modelosTexto);
        } catch (_) {
          // No bloquear guardado si la hoja mock tiene restricciones de columna
        }
      }

      // Descontar stock en Precios Web solo en celdas con número manual (nunca pisar fórmulas como ='Stock e Inventario'!G8)
      if (detallePrecios && detallePrecios.colStock > 0) {
        for (let i = 0; i < codigosPedidos.length; i++) {
          const cod = codigosPedidos[i];
          const ped = cantidadesPorCodigo[cod];
          const item = detallePrecios.mapa[cod];
          if (ped > 0 && item && item.stock !== null) {
            const celdaStock = detallePrecios.hoja.getRange(item.row, detallePrecios.colStock);
            if (!celdaStock.getFormula()) {
              const nuevoStock = Math.max(0, item.stock - ped);
              celdaStock.setValue(nuevoStock);
            }
          }
        }
      }

      if (cache && rateKey) {
        cache.put(rateKey, String(rateCount + 1), 600);
      }
    }

    const registro = {
      pedidoId: pedidoId,
      fechaIso: fechaIso,
      origen: origen,
      cliente: cliente,
      dni: dniCliente,
      contacto: contacto,
      email: emailCliente,
      tieneDemora: origen === 'vicky_gurumis' ? true : tieneDemora,
      demoraDiasHabiles: (origen !== 'vicky_gurumis' && !tieneDemora) ? 0 : configTienda.demoraDiasHabiles,
      itemsConDemora: itemsConDemora,
      tipoCombo: tipoCombo,
      cantP: cantP,
      cantM: cantM,
      cantG: cantG,
      cantGG: cantGG,
      modelosTexto: modelosTexto,
      adicionalesTexto: adicionalesTexto,
      notasCliente: notaExtraTexto,
      montoAdicional: montoAdicional,
      totalEstimado: totalEstimado,
      items: detalleItemsEmail,
      hojaDestino: hojaDestino.getName(),
      filaDestino: filaDestino,
      estado: 'Pendiente',
      emailPedidoEnviado: false,
      premioRuleta: null,
    };

    // Registro estructurado en pestaña BaseDatos_Log
    const logSheet = obtenerOCrearHoja_(ss, DB_LOG_SHEET_NAME, [
      'pedido_id',
      'fecha_iso',
      'origen',
      'cliente',
      'contacto',
      'detalle',
      'total_estimado',
      'hoja_destino',
      'fila_destino',
      'estado',
      'payload_json',
    ]);
    logSheet.appendRow([
      pedidoId,
      fechaIso,
      origen,
      cliente,
      contacto,
      tipoCombo + ' | ' + adicionalesTexto,
      totalEstimado,
      hojaDestino.getName(),
      filaDestino,
      'Pendiente',
      JSON.stringify(registro),
    ]);

    // Respaldo / Base de datos acumulativa JSON + CSV en Google Drive
    let driveInfo = null;
    try {
      driveInfo = guardarEnDriveDB_(registro);
    } catch (driveErr) {
      driveInfo = { error: driveErr.message || String(driveErr) };
    }

    // El Mail #1 (Pedido + Ruleta + Datos de transferencia) se envía apenas el cliente gira la ruleta
    // (o a los 10 min por respaldo si cierra la pestaña antes de girar).
    const emailStatus = origen !== 'vicky_gurumis'
      ? { clienteEnviado: false, tiendaEnviado: false, esperandoRuleta: true, error: null }
      : { clienteEnviado: false, tiendaEnviado: false, esperandoRuleta: false, error: null };

    const detalleActualizado = origen !== 'vicky_gurumis' ? leerPreciosDetalle_(ss) : null;
    invalidarCacheCatalogo_();
    return {
      result: 'success',
      pedidoId: pedidoId,
      fila: filaDestino,
      hoja: hojaDestino.getName(),
      gid: hojaDestino.getSheetId(),
      driveOk: Boolean(driveInfo && !driveInfo.error),
      driveFolder: driveInfo && driveInfo.folderName ? driveInfo.folderName : DRIVE_DB_FOLDER_NAME,
      driveError: driveInfo && driveInfo.error ? driveInfo.error : null,
      emailClienteEnviado: emailStatus.clienteEnviado,
      emailTiendaEnviado: emailStatus.tiendaEnviado,
      esperandoRuleta: Boolean(emailStatus.esperandoRuleta),
      demoraDiasHabiles: configTienda.demoraDiasHabiles,
      tieneDemora: tieneDemora,
      demoraEfectiva: tieneDemora ? configTienda.demoraDiasHabiles : 0,
      itemsConDemora: itemsConDemora,
      mensajeDemora: configTienda.mensajeDemora,
      datosPago: construirDatosPagoPublicos_(configTienda),
      catalogo: detalleActualizado ? detalleActualizado.catalogo : null,
      packs: origen !== 'vicky_gurumis' ? leerPacksActivos_(ss) : null,
      precios: detalleActualizado ? detalleActualizado.objeto : null,
    };
  } finally {
    lock.releaseLock();
  }
}

function obtenerOCrearHojaPrecios_(ss) {
  let hoja = ss.getSheetByName(PRECIOS_SHEET_NAME);
  const colsEsperadas = [
    'codigo', 'categoria', 'etiqueta', 'producto', 'descripcion',
    'precio_base', 'precio_15_off', 'precio_30_off', 'aplica_descuento',
    'stock', 'foto_url', 'activo',
    'precio_5_off', 'precio_8_off', 'precio_11_off', 'precio_13_off', 'precio_22_off',
    'foto_url_2', 'foto_url_3', 'foto_url_4', 'foto_url_5', 'foto_url_6',
    'fecha_alta', 'vendidos',
  ];
  if (!hoja) {
    hoja = ss.insertSheet(PRECIOS_SHEET_NAME);
    const pad22 = function (arr) {
      while (arr.length < colsEsperadas.length) arr.push('');
      return arr;
    };
    const filasIniciales = [
      colsEsperadas,
      pad22(['P', 'Elegí por tamaño', 'Tamaño P', 'Pequeño', 'Ideal para gatos, cachorros y mascotas chicas.', 2700, 2300, 1900, 'SI', 20, '', 'SI']),
      pad22(['M', 'Elegí por tamaño', 'Tamaño M', 'Mediano', 'El clásico todoterreno para mascotas medianas y juegos diarios.', 3700, 3150, 2600, 'SI', 20, '', 'SI']),
      pad22(['G', 'Elegí por tamaño', 'Tamaño G', 'Grande', 'Trenzado reforzado de trapillo para juegos intensos y tironeos.', 6700, 5700, 4700, 'SI', 20, '', 'SI']),
      pad22(['GG', 'Elegí por tamaño', 'Tamaño GG', 'Gigante', 'Formato extra resistente pensado para mascotas grandes y con mucha energía.', 8400, 7150, 5900, 'SI', 20, '', 'SI']),
      pad22(['pelotaChica', 'Pelotas de Trapillo', '', 'Pelota Chica / Mediana', 'Liviana, ideal para gatos y mascotas chicas; rebota suave y no raya pisos.', 2200, '', '', 'NO', 20, '', 'SI']),
      pad22(['pelotaGrande', 'Pelotas de Trapillo', '', 'Pelota Grande XL', 'Tamaño XL tejido compacto para mascotas medianas y grandes.', 3600, '', '', 'NO', 20, '', 'SI']),
    ];
    hoja.getRange(1, 1, filasIniciales.length, colsEsperadas.length).setValues(filasIniciales);
    hoja.setFrozenRows(1);
    return hoja;
  }

  const lastCol = Math.max(1, hoja.getLastColumn());
  const headers = hoja.getRange(1, 1, 1, lastCol).getValues()[0].map((h) => String(h || '').trim().toLowerCase());
  const faltantes = [];
  for (let i = 0; i < colsEsperadas.length; i++) {
    if (headers.indexOf(colsEsperadas[i]) === -1) {
      faltantes.push(colsEsperadas[i]);
    }
  }

  if (faltantes.length > 0) {
    const startCol = lastCol + 1;
    hoja.getRange(1, startCol, 1, faltantes.length).setValues([faltantes]);
    const lastRow = hoja.getLastRow();
    const idxActivoRel = faltantes.indexOf('activo');
    if (idxActivoRel !== -1 && lastRow >= 2) {
      const activos = [];
      for (let r = 2; r <= lastRow; r++) {
        activos.push(['SI']);
      }
      hoja.getRange(2, startCol + idxActivoRel, activos.length, 1).setValues(activos);
    }
  }
  return hoja;
}

function mapearColumnasPrecios_(hoja) {
  const lastCol = Math.max(1, hoja.getLastColumn());
  const headers = hoja.getRange(1, 1, 1, lastCol).getValues()[0];
  const mapa = {};
  for (let c = 0; c < headers.length; c++) {
    const key = String(headers[c] || '').trim().toLowerCase();
    if (key) mapa[key] = c + 1;
  }
  return mapa;
}

function esVerdadero_(valor, valorPorDefecto) {
  if (valor === '' || valor === null || valor === undefined) return valorPorDefecto;
  const s = String(valor).trim().toUpperCase();
  if (s === 'NO' || s === 'FALSE' || s === '0' || s === 'INACTIVO') return false;
  return true;
}

function parsearNumero_(valor) {
  if (typeof valor === 'number') {
    return isFinite(valor) ? valor : 0;
  }
  if (valor === null || valor === undefined || typeof valor === 'boolean') return 0;
  let s = String(valor).trim().replace(/\$/g, '').replace(/\s+/g, '');
  if (!s) return 0;
  if (!/^-?[\d.,]+$/.test(s)) return 0;
  if (s.indexOf(',') !== -1 && s.indexOf('.') !== -1) {
    s = s.replace(/\./g, '').replace(/,/g, '.');
  } else if (s.indexOf(',') !== -1) {
    s = s.replace(/,/g, '.');
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }
  const n = Number(s);
  return isFinite(n) ? n : 0;
}

function esStockNumerico_(valor) {
  if (valor === '' || valor === null || valor === undefined || typeof valor === 'boolean') return false;
  if (typeof valor === 'number') return isFinite(valor);
  const s = String(valor).trim().replace(/\$/g, '').replace(/\s+/g, '');
  return /^-?[\d.,]+$/.test(s);
}

function resolverCodigoFilaCatalogo_(rawCod, rawProd) {
  const cod = String(rawCod || '').trim();
  if (cod) return cod;
  const prod = String(rawProd || '').trim();
  if (!prod) return '';
  const slug = prod
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return slug;
}

function asegurarCodigoUnico_(baseCod, rawProd, codigosUsados) {
  const base = String(baseCod || '').trim();
  if (!base) return '';
  if (!codigosUsados[base]) {
    codigosUsados[base] = true;
    return base;
  }
  const slugProd = resolverCodigoFilaCatalogo_('', rawProd);
  const candidatoBase = (slugProd && slugProd !== base)
    ? (base + '_' + slugProd).slice(0, 40)
    : base;
  if (!codigosUsados[candidatoBase]) {
    codigosUsados[candidatoBase] = true;
    return candidatoBase;
  }
  let n = 2;
  while (codigosUsados[candidatoBase + '_' + n]) {
    n++;
  }
  const finalCod = candidatoBase + '_' + n;
  codigosUsados[finalCod] = true;
  return finalCod;
}

function obtenerColumnasFotoDinamicas_(colsMap, minMaxSlot) {
  const colBySlot = {};
  let maxSlot = Math.max(1, Number(minMaxSlot) || 6);
  const map = colsMap && typeof colsMap === 'object' ? colsMap : {};

  const slot1Candidates = ['imagen_de_ejemplo', 'foto_url', 'foto_url_1', 'foto_1'];
  for (let i = 0; i < slot1Candidates.length; i++) {
    if (map[slot1Candidates[i]]) {
      colBySlot[1] = map[slot1Candidates[i]];
      break;
    }
  }

  const keys = Object.keys(map);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const m = /^(?:foto_url|foto)_(\d+)$/.exec(k);
    if (!m) continue;
    const slot = parseInt(m[1], 10);
    if (slot >= 2) {
      if (!colBySlot[slot] || k.indexOf('foto_url_') === 0) {
        colBySlot[slot] = map[k];
      }
      if (slot > maxSlot) maxSlot = slot;
    }
  }

  return { maxSlot: maxSlot, colBySlot: colBySlot };
}

function leerPreciosDetalle_(ss) {
  const hoja = obtenerOCrearHojaPrecios_(ss);
  const cols = mapearColumnasPrecios_(hoja);
  const fotoMeta = obtenerColumnasFotoDinamicas_(cols, 6);
  const lastRow = hoja.getLastRow();
  const lastCol = Math.max(1, hoja.getLastColumn());
  const objeto = {};
  const mapa = {};
  const catalogo = [];
  const colStock = cols.stock || 0;

  if (lastRow < 2) {
    return { hoja: hoja, colStock: colStock, objeto: objeto, mapa: mapa, catalogo: catalogo };
  }

  const escalasActivas = leerEscalasDescuento_(ss);
  const escalasMap = {};
  for (let t = 0; t < escalasActivas.length; t++) {
    escalasMap[escalasActivas[t].key] = escalasActivas[t].pct;
  }

  const etiquetasDefault = { P: 'Tamaño P', M: 'Tamaño M', G: 'Tamaño G', GG: 'Tamaño GG' };
  const descDefault = {
    P: 'Ideal para gatos, cachorros y mascotas chicas.',
    M: 'El clásico todoterreno para mascotas medianas y juegos diarios.',
    G: 'Trenzado reforzado de trapillo para juegos intensos y tironeos.',
    GG: 'Formato extra resistente pensado para mascotas grandes y con mucha energía.',
    pelotaChica: 'Liviana, ideal para gatos y mascotas chicas; rebota suave y no raya pisos.',
    pelotaGrande: 'Tamaño XL tejido compacto para mascotas medianas y grandes.',
  };

  const valores = hoja.getRange(2, 1, lastRow - 1, lastCol).getValues();
  const codigosUsados = {};
  for (let i = 0; i < valores.length; i++) {
    const row = valores[i];
    const rawCod = cols.codigo ? String(row[cols.codigo - 1] || '').trim() : '';
    const rawProd = cols.producto ? String(row[cols.producto - 1] || '').trim() : '';
    const baseCod = resolverCodigoFilaCatalogo_(rawCod, rawProd);
    const codigo = asegurarCodigoUnico_(baseCod, rawProd, codigosUsados);
    if (!codigo) continue;

    const nombre = rawProd || codigo;
    const base = cols.precio_base ? parsearNumero_(row[cols.precio_base - 1]) : 0;
    const raw5 = cols.precio_5_off ? parsearNumero_(row[cols.precio_5_off - 1]) : 0;
    const raw8 = cols.precio_8_off ? parsearNumero_(row[cols.precio_8_off - 1]) : 0;
    const raw11 = cols.precio_11_off ? parsearNumero_(row[cols.precio_11_off - 1]) : 0;
    const raw13 = cols.precio_13_off ? parsearNumero_(row[cols.precio_13_off - 1]) : 0;
    const raw15 = cols.precio_15_off ? parsearNumero_(row[cols.precio_15_off - 1]) : 0;
    const raw22 = cols.precio_22_off ? parsearNumero_(row[cols.precio_22_off - 1]) : 0;
    const raw30 = cols.precio_30_off ? parsearNumero_(row[cols.precio_30_off - 1]) : 0;
    const rawStockCell = cols.stock ? row[cols.stock - 1] : '';
    const hasStock = esStockNumerico_(rawStockCell);
    const stock = hasStock ? Math.max(0, Math.floor(parsearNumero_(rawStockCell))) : null;
    const activoPlanilla = cols.activo ? esVerdadero_(row[cols.activo - 1], true) : true;
    const stockCritico = Boolean(hasStock && stock <= 0);
    // Si la fórmula de planilla puso Activo=FALSE por Stock Crítico (stock <= 0), igual se publica en la web para permitir pedidos con demora de 5 a 7 días hábiles
    const visibleWeb = Boolean(activoPlanilla || stockCritico);
    const fechaAltaRaw = cols.fecha_alta ? row[cols.fecha_alta - 1] : '';
    const fechaAlta = fechaAltaRaw instanceof Date
      ? Utilities.formatDate(fechaAltaRaw, ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd')
      : String(fechaAltaRaw || '').trim();
    const vendidos = cols.vendidos ? Math.max(0, Math.floor(parsearNumero_(row[cols.vendidos - 1]))) : 0;

    const defaultDesc = codigo === 'P' || codigo === 'M' || codigo === 'G' || codigo === 'GG' || raw15 > 0 || raw30 > 0;
    const aplicaDescuento = cols.aplica_descuento ? esVerdadero_(row[cols.aplica_descuento - 1], defaultDesc) : defaultDesc;

    const rawCat = cols.categoria ? String(row[cols.categoria - 1] || '').trim() : '';
    const categoria = rawCat || (aplicaDescuento ? 'Elegí por tamaño' : (codigo.indexOf('pelota') === 0 ? 'Pelotas de Trapillo' : 'Accesorios'));
    const rawEtq = cols.etiqueta ? String(row[cols.etiqueta - 1] || '').trim() : '';
    const etiqueta = rawEtq || etiquetasDefault[codigo] || '';
    const rawDesc = cols.descripcion ? String(row[cols.descripcion - 1] || '').trim() : '';
    const descripcion = rawDesc || descDefault[codigo] || '';

    const calcDesc = function (rawVal, pct) {
      if (!aplicaDescuento) return base;
      if (rawVal > 0) return rawVal;
      return redondearArriba100_(Math.round(base * (100 - pct)) / 100);
    };
    const off5 = calcDesc(raw5, escalasMap.off5 || 5);
    const off8 = calcDesc(raw8, escalasMap.off8 || 8);
    const off11 = calcDesc(raw11, escalasMap.off11 || 11);
    const off13 = calcDesc(raw13, escalasMap.off13 || 13);
    const off15 = calcDesc(raw15, escalasMap.off15 || 15);
    const off22 = calcDesc(raw22, escalasMap.off22 || 22);
    const off30 = calcDesc(raw30, escalasMap.off30 || 30);

    if (base > 0) {
      const fotoUrls = [];
      const fotoSlots = [];
      const fotoSeen = {};
      for (let slot = 1; slot <= fotoMeta.maxSlot; slot++) {
        const colF = fotoMeta.colBySlot[slot];
        if (!colF) continue;
        const cand = String(row[colF - 1] || '').trim();
        if (cand && /^(https?:|img\/|assets\/)/i.test(cand) && !fotoSeen[cand]) {
          fotoSeen[cand] = true;
          fotoUrls.push(cand);
          fotoSlots.push({
            slot: slot,
            id: codigo + '-' + slot,
            url: cand,
          });
        }
      }
      const fotoPrincipal = fotoUrls.length > 0 ? fotoUrls[0] : '';
      const entryObj = {
        codigo: codigo,
        categoria: categoria,
        etiqueta: etiqueta,
        producto: nombre,
        descripcion: descripcion,
        base: base,
        off5: off5,
        off8: off8,
        off11: off11,
        off13: off13,
        off15: off15,
        off22: off22,
        off30: off30,
        aplicaDescuento: aplicaDescuento,
        stock: stock,
        fotoUrl: fotoPrincipal,
        fotoUrls: fotoUrls,
        fotoSlots: fotoSlots,
        fechaAlta: fechaAlta,
        vendidos: vendidos,
        ordenOriginal: i,
        activo: visibleWeb,
        activoPlanilla: activoPlanilla,
        stockCritico: stockCritico,
      };
      objeto[codigo] = entryObj;
      mapa[codigo] = {
        row: i + 2,
        categoria: categoria,
        etiqueta: etiqueta,
        nombre: nombre,
        descripcion: descripcion,
        base: base,
        off5: off5,
        off8: off8,
        off11: off11,
        off13: off13,
        off15: off15,
        off22: off22,
        off30: off30,
        aplicaDescuento: aplicaDescuento,
        stock: stock,
        fotoSlots: fotoSlots,
        activo: visibleWeb,
        activoPlanilla: activoPlanilla,
        stockCritico: stockCritico,
      };
      if (visibleWeb) {
        catalogo.push(entryObj);
      }
    }
  }

  return { hoja: hoja, colStock: colStock, objeto: objeto, mapa: mapa, catalogo: catalogo };
}

function obtenerOCrearHojaPacks_(ss) {
  let hoja = ss.getSheetByName(PACKS_SHEET_NAME);
  const colsEsperadas = ['codigo', 'titulo', 'etiqueta', 'descripcion', 'items', 'precio_fijo', 'activo'];
  if (!hoja) {
    hoja = ss.insertSheet(PACKS_SHEET_NAME);
    const maxPctLabel = (leerEscalasDescuento_(ss)[0] || { pct: 30 }).pct + '% OFF aplicado';
    const filasIniciales = [
      colsEsperadas,
      ['pack_surtido', 'Pack Surtido (x20)', maxPctLabel, 'Equilibrado para regalar, compartir o tener variedad: 5 Pequeños + 5 Medianos + 5 Grandes + 5 Gigantes.', 'P:5, M:5, G:5, GG:5', '', 'SI'],
      ['pack_variado', 'Pack Variado (x20)', maxPctLabel, 'Más juguetes chicos y medianos para el día a día: 8 Pequeños + 6 Medianos + 4 Grandes + 2 Gigantes.', 'P:8, M:6, G:4, GG:2', '', 'SI'],
    ];
    hoja.getRange(1, 1, filasIniciales.length, colsEsperadas.length).setValues(filasIniciales);
    hoja.setFrozenRows(1);
  }
  return hoja;
}

function leerPacksActivos_(ss) {
  const hoja = obtenerOCrearHojaPacks_(ss);
  const cols = mapearColumnasPrecios_(hoja);
  const lastRow = hoja.getLastRow();
  const lastCol = Math.max(1, hoja.getLastColumn());
  const packs = [];
  if (lastRow < 2) return packs;

  const valores = hoja.getRange(2, 1, lastRow - 1, lastCol).getValues();
  for (let i = 0; i < valores.length; i++) {
    const row = valores[i];
    const activo = cols.activo ? esVerdadero_(row[cols.activo - 1], true) : true;
    if (!activo) continue;

    const codigo = cols.codigo ? String(row[cols.codigo - 1] || '').trim() : '';
    const titulo = cols.titulo ? String(row[cols.titulo - 1] || '').trim() : '';
    const itemsStr = cols.items ? String(row[cols.items - 1] || '').trim() : '';
    if (!titulo || !itemsStr) continue;

    const items = {};
    const matches = itemsStr.match(/[A-Za-z0-9_-]+\s*[:=]\s*\d+/g) || [];
    for (let j = 0; j < matches.length; j++) {
      const partes = matches[j].split(/[:=]/);
      const k = String(partes[0] || '').trim();
      const v = Math.max(0, Math.floor(Number(partes[1]) || 0));
      if (k && v > 0) items[k] = v;
    }
    if (Object.keys(items).length === 0) continue;

    let totalUnidades = 0;
    const itemKeys = Object.keys(items);
    for (let kIdx = 0; kIdx < itemKeys.length; kIdx++) {
      totalUnidades += Number(items[itemKeys[kIdx]]) || 0;
    }
    const esRandom = codigo.indexOf('pack_random_') === 0;
    let fechaCreacion = cols.fecha ? String(row[cols.fecha - 1] || '').trim() : '';
    if (!fechaCreacion) {
      const mFecha = /^pack_random_(\d{4})(\d{2})(\d{2})_/.exec(codigo);
      if (mFecha) {
        fechaCreacion = mFecha[1] + '-' + mFecha[2] + '-' + mFecha[3];
      }
    }

    const precioFijoRaw = cols.precio_fijo ? parsearNumero_(row[cols.precio_fijo - 1]) : 0;
    packs.push({
      codigo: codigo || ('pack_' + (i + 1)),
      titulo: titulo,
      etiqueta: cols.etiqueta ? String(row[cols.etiqueta - 1] || '').trim() : '',
      descripcion: cols.descripcion ? String(row[cols.descripcion - 1] || '').trim() : '',
      items: items,
      totalUnidades: totalUnidades,
      esRandom: esRandom,
      fechaCreacion: fechaCreacion,
      ordenOriginal: i,
      precioFijo: precioFijoRaw > 0 ? precioFijoRaw : null,
    });
  }
  return packs;
}

function leerPreciosObjeto_(ss) {
  return leerPreciosDetalle_(ss).objeto;
}

function normalizarEncabezado_(txt) {
  return String(txt || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\/\s-]+/g, '_')
    .replace(/[^a-z0-9_]/g, '');
}

function esCatalogoUnificado_(hojaCatalogo) {
  if (!hojaCatalogo || hojaCatalogo.getLastRow() < 4 || hojaCatalogo.getLastColumn() < 8) {
    return false;
  }
  const hdrs = hojaCatalogo.getRange(3, 1, 1, hojaCatalogo.getLastColumn()).getValues()[0];
  let hasCodigo = false;
  let hasPrecio = false;
  for (let c = 0; c < hdrs.length; c++) {
    const key = normalizarEncabezado_(hdrs[c]);
    if (key === 'codigo' || key === 'code') hasCodigo = true;
    if (key.indexOf('precio') !== -1) hasPrecio = true;
  }
  return hasCodigo && hasPrecio;
}

function hexMd5_(bytes) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, bytes)
    .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); })
    .join('');
}

function eliminarFotoEnDrive_(codigo, slot) {
  const slug = String(codigo).replace(/[^A-Za-z0-9_-]/g, '_');
  const slotNum = Number(slot) > 1 ? Math.floor(Number(slot)) : 1;
  const prefijo = slug + (slotNum > 1 ? ('_foto' + slotNum) : '_foto');
  const carpetaFotos = obtenerOCrearCarpetaFotos_();
  const viejos = carpetaFotos.getFiles();
  while (viejos.hasNext()) {
    const f = viejos.next();
    if (f.getName().indexOf(prefijo + '.') === 0) {
      f.setTrashed(true);
    }
  }
}

function guardarFotoEnDrive_(codigo, bytes, mimeType, slot) {
  const extMap = { 'image/jpeg': '.jpg', 'image/jpg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };
  const mime = String(mimeType || 'image/jpeg').toLowerCase();
  const ext = extMap[mime] || '.jpg';
  const mimeFinal = extMap[mime] ? mime : 'image/jpeg';
  const slug = String(codigo).replace(/[^A-Za-z0-9_-]/g, '_');
  const slotNum = Number(slot) > 1 ? Math.floor(Number(slot)) : 1;
  const prefijo = slug + (slotNum > 1 ? ('_foto' + slotNum) : '_foto');
  const carpetaFotos = obtenerOCrearCarpetaFotos_();

  // Elimina fotos previas del mismo slot para mantener la carpeta limpia sin pisar otros slots
  eliminarFotoEnDrive_(codigo, slot);

  const blob = Utilities.newBlob(bytes, mimeFinal, prefijo + ext);
  const archivo = carpetaFotos.createFile(blob);
  archivo.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return { fotoUrl: 'https://lh3.googleusercontent.com/d/' + archivo.getId(), fileId: archivo.getId() };
}

/**
 * Lee imágenes insertadas "en celda" (o flotantes sobre celda) en A y foto_url_2..6 de Catálogo Visual,
 * las publica en Drive (carpeta fotos_catalogo) y detecta fotos eliminadas para limpiar Drive y Precios Web.
 */
function importarImagenesCeldasCatalogo_(hoja, catRows, desdeIdx, hastaIdx, colCodigo, fotoCols, fotosPreviasPorSlot, colProducto, codigosPorFila) {
  const salida = {
    fotos: {},
    eliminadasSlots: {},
    erroresSlots: {},
    resumen: { importadas: 0, sinCambios: 0, eliminadas: 0, errores: [] },
  };
  try {
    const props = PropertiesService.getScriptProperties();
    const numRows = Math.max(1, hastaIdx - desdeIdx);

    const marcarErrorSlot = function (cod, slot, msg) {
      if (!salida.erroresSlots[cod]) salida.erroresSlots[cod] = {};
      salida.erroresSlots[cod][slot] = true;
      salida.resumen.errores.push(msg);
    };

    const registrarImagen = function (cod, slot, blob) {
      if (!blob) return;
      const bytes = blob.getBytes();
      const hash = hexMd5_(bytes);
      const claveHash = 'IMG_HASH_' + cod + '_S' + slot;
      const prevSlotUrl = (fotosPreviasPorSlot[cod] && fotosPreviasPorSlot[cod][slot]) || '';
      if (!salida.fotos[cod]) salida.fotos[cod] = {};
      if (props.getProperty(claveHash) === hash && prevSlotUrl) {
        salida.fotos[cod][slot] = prevSlotUrl;
        salida.resumen.sinCambios++;
        return;
      }
      const guardada = guardarFotoEnDrive_(cod, bytes, blob.getContentType(), slot);
      salida.fotos[cod][slot] = guardada.fotoUrl;
      props.setProperty(claveHash, hash);
      salida.resumen.importadas++;
    };

    const colsList = Array.isArray(fotoCols) && fotoCols.length ? fotoCols : [1];
    for (let sIdx = 0; sIdx < colsList.length; sIdx++) {
      const colNum = colsList[sIdx];
      const slot = sIdx + 1;
      if (!colNum) continue;
      const valsCol = hoja.getRange(desdeIdx + 1, colNum, numRows, 1).getValues();
      for (let i = 0; i < valsCol.length; i++) {
        const celda = valsCol[i][0];
        const rowArr = catRows[desdeIdx + i] || [];
        const rIdxAbs = desdeIdx + i;
        const cod = (codigosPorFila && codigosPorFila[rIdxAbs])
          ? codigosPorFila[rIdxAbs]
          : resolverCodigoFilaCatalogo_(rowArr[colCodigo - 1], colProducto ? rowArr[colProducto - 1] : '');
        if (!cod || !celda || typeof celda !== 'object' || typeof celda.getContentUrl !== 'function') continue;
        try {
          let blob = null;
          let ultimoStatus = '';
          const contentUrl = celda.getContentUrl();
          if (contentUrl) {
            const resp = UrlFetchApp.fetch(contentUrl, {
              headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
              muteHttpExceptions: true,
            });
            if (resp.getResponseCode() === 200) {
              blob = resp.getBlob();
            } else {
              ultimoStatus = 'HTTP ' + resp.getResponseCode();
              const respSinAuth = UrlFetchApp.fetch(contentUrl, { muteHttpExceptions: true });
              if (respSinAuth.getResponseCode() === 200) {
                blob = respSinAuth.getBlob();
              } else {
                ultimoStatus = 'HTTP ' + respSinAuth.getResponseCode();
              }
            }
          }
          if (!blob) {
            const urlOrigen = typeof celda.getUrl === 'function' ? String(celda.getUrl() || '') : '';
            if (/^https?:\/\//i.test(urlOrigen)) {
              const resp2 = UrlFetchApp.fetch(urlOrigen, { muteHttpExceptions: true });
              if (resp2.getResponseCode() === 200) {
                blob = resp2.getBlob();
              } else if (!ultimoStatus) {
                ultimoStatus = 'HTTP ' + resp2.getResponseCode();
              }
            }
          }
          if (!blob) {
            marcarErrorSlot(
              cod,
              slot,
              cod + ' (slot ' + slot + '): no se pudo leer la imagen' + (ultimoStatus ? ' (' + ultimoStatus + ')' : '')
            );
            continue;
          }
          registrarImagen(cod, slot, blob);
        } catch (errImg) {
          const msgErr = errImg && errImg.message ? errImg.message : String(errImg);
          const hint = msgErr.indexOf('script.external_request') !== -1
            ? ' -> En Apps Script elegí la función "autorizarPermisosFotos" y hacé clic en Ejecutar > Revisar permisos.'
            : '';
          marcarErrorSlot(cod, slot, cod + ' (slot ' + slot + '): ' + msgErr + hint);
        }
      }
    }

    // Respaldo para imágenes insertadas "sobre las celdas" (OverGridImage) dentro del bloque A..F
    try {
      if (typeof hoja.getImages === 'function') {
        const flotantes = hoja.getImages() || [];
        for (let f = 0; f < flotantes.length; f++) {
          const ov = flotantes[f];
          const anchor = ov && typeof ov.getAnchorCell === 'function' ? ov.getAnchorCell() : null;
          if (!anchor) continue;
          const rIdx = anchor.getRow() - 1;
          const cNum = anchor.getColumn();
          if (rIdx < desdeIdx || rIdx >= hastaIdx) continue;
          const slotIdx = colsList.indexOf(cNum);
          if (slotIdx === -1) continue;
          const slot = slotIdx + 1;
          const rowArr = catRows[rIdx] || [];
          const cod = (codigosPorFila && codigosPorFila[rIdx])
            ? codigosPorFila[rIdx]
            : resolverCodigoFilaCatalogo_(rowArr[colCodigo - 1], colProducto ? rowArr[colProducto - 1] : '');
          if (!cod || (salida.fotos[cod] && salida.fotos[cod][slot])) continue;
          const urlOv = typeof ov.getUrl === 'function' ? String(ov.getUrl() || '') : '';
          if (/^https?:\/\//i.test(urlOv)) {
            const rOv = UrlFetchApp.fetch(urlOv, { muteHttpExceptions: true });
            if (rOv.getResponseCode() === 200) {
              registrarImagen(cod, slot, rOv.getBlob());
            } else {
              marcarErrorSlot(cod, slot, cod + ' (slot ' + slot + '): imagen flotante no accesible (colocala dentro de la celda)');
            }
          } else {
            marcarErrorSlot(cod, slot, cod + ' (slot ' + slot + '): imagen flotante sobre celda (clic derecho -> Colocar imagen en la celda seleccionada)');
          }
        }
      }
    } catch (_) {
      // OverGridImage no disponible o sin URL pública
    }

    // Detectar fotos quitadas del Catálogo Visual: si antes había IMG_HASH_<cod>_S<slot> y ahora la celda está vacía
    for (let r = desdeIdx; r < hastaIdx; r++) {
      const rowArr = catRows[r] || [];
      const cod = (codigosPorFila && codigosPorFila[r])
        ? codigosPorFila[r]
        : resolverCodigoFilaCatalogo_(rowArr[colCodigo - 1], colProducto ? rowArr[colProducto - 1] : '');
      if (!cod) continue;
      for (let sIdx = 0; sIdx < colsList.length; sIdx++) {
        const colNum = colsList[sIdx];
        const slot = sIdx + 1;
        if (!colNum) continue;
        if (salida.fotos[cod] && salida.fotos[cod][slot]) continue;
        if (salida.erroresSlots[cod] && salida.erroresSlots[cod][slot]) continue;
        const rawCell = (catRows[r] || [])[colNum - 1];
        if (typeof rawCell === 'string' && /^(https?:|img\/|assets\/)/i.test(rawCell.trim())) continue;

        const claveHash = 'IMG_HASH_' + cod + '_S' + slot;
        if (props.getProperty(claveHash)) {
          try {
            if (typeof props.deleteProperty === 'function') {
              props.deleteProperty(claveHash);
            } else {
              props.setProperty(claveHash, '');
            }
            eliminarFotoEnDrive_(cod, slot);
          } catch (_) {
            // Si fallara borrar en Drive igual limpiamos el enlace en Precios Web
          }
          if (!salida.eliminadasSlots[cod]) salida.eliminadasSlots[cod] = {};
          salida.eliminadasSlots[cod][slot] = true;
          salida.resumen.eliminadas++;
        }
      }
    }
  } catch (errGlobal) {
    salida.resumen.errores.push('general: ' + (errGlobal && errGlobal.message ? errGlobal.message : String(errGlobal)));
  }
  return salida;
}

function sincronizarFormulasPreciosYPacks_(ss) {
  const hojaPrecio = ss.getSheetByName('PRECIO');
  const hojaCatalogo = ss.getSheetByName('Catálogo Visual');
  const hojaStock = ss.getSheetByName('Stock e Inventario');
  const hojaCombos = ss.getSheetByName('Combos x20');

  // Si no están las hojas maestras del Excel original, al menos asegura creación de ambas tablas
  if (!hojaPrecio && !hojaCatalogo && !hojaStock && !hojaCombos) {
    obtenerOCrearHojaPrecios_(ss);
    obtenerOCrearHojaPacks_(ss);
    return { vinculado: false };
  }

  const hojaPrecios = obtenerOCrearHojaPrecios_(ss);
  const colsEsperadas = [
    'codigo', 'categoria', 'etiqueta', 'producto', 'descripcion',
    'precio_base', 'precio_15_off', 'precio_30_off', 'aplica_descuento',
    'stock', 'foto_url', 'activo',
    'precio_5_off', 'precio_8_off', 'precio_11_off', 'precio_13_off', 'precio_22_off',
    'foto_url_2', 'foto_url_3', 'foto_url_4', 'foto_url_5', 'foto_url_6',
    'fecha_alta', 'vendidos',
  ];

  // Preservar fotos ya cargadas (slots 1..N) y filas personalizadas agregadas en Precios Web
  const colsAct = mapearColumnasPrecios_(hojaPrecios);
  const fotoMetaAct = obtenerColumnasFotoDinamicas_(colsAct, 6);
  const lastRowP = hojaPrecios.getLastRow();
  const lastColP = Math.max(1, hojaPrecios.getLastColumn());
  const fotosPrevias = {};
  const fotosPreviasPorSlot = {};
  const fotosPreviasPorNombre = {};
  const filasPreviasPorCod = {};
  const esVinculadaCatalogoPorCod = {};
  let resumenImagenes = null;
  const ordenPrevioCod = [];

  if (lastRowP >= 2) {
    const valsP = hojaPrecios.getRange(2, 1, lastRowP - 1, lastColP).getValues();
    const frmsP = hojaPrecios.getRange(2, 1, lastRowP - 1, lastColP).getFormulas();
    for (let i = 0; i < valsP.length; i++) {
      const cod = colsAct.codigo ? String(valsP[i][colsAct.codigo - 1] || '').trim() : '';
      if (!cod) continue;
      let esVinculadaCatalogo = false;
      const rowFormulas = frmsP[i] || [];
      for (let fc = 0; fc < rowFormulas.length; fc++) {
        if (/cat[aá]logo visual/i.test(String(rowFormulas[fc] || ''))) {
          esVinculadaCatalogo = true;
          break;
        }
      }
      const nomPrev = colsAct.producto ? String(valsP[i][colsAct.producto - 1] || '').trim().toLowerCase() : '';
      if (!fotosPreviasPorSlot[cod]) fotosPreviasPorSlot[cod] = {};
      if (nomPrev && !fotosPreviasPorNombre[nomPrev]) fotosPreviasPorNombre[nomPrev] = {};

      for (let slot = 1; slot <= fotoMetaAct.maxSlot; slot++) {
        const cFoto = fotoMetaAct.colBySlot[slot];
        if (!cFoto) continue;
        const valF = String(valsP[i][cFoto - 1] || '').trim();
        if (/^(https?:|img\/|assets\/)/i.test(valF)) {
          if (slot === 1) fotosPrevias[cod] = valF;
          fotosPreviasPorSlot[cod][slot] = valF;
          if (nomPrev) fotosPreviasPorNombre[nomPrev][slot] = valF;
        }
      }

      const filaMapeada = [];
      for (let k = 0; k < colsEsperadas.length; k++) {
        const colIdx = colsAct[colsEsperadas[k]];
        if (colIdx) {
          const frm = frmsP[i][colIdx - 1];
          filaMapeada.push(frm || valsP[i][colIdx - 1]);
        } else {
          filaMapeada.push('');
        }
      }
      if (!filasPreviasPorCod[cod]) {
        ordenPrevioCod.push(cod);
      }
      filasPreviasPorCod[cod] = filaMapeada;
      esVinculadaCatalogoPorCod[cod] = esVinculadaCatalogo;
    }
  }

  const esUnificado = esCatalogoUnificado_(hojaCatalogo);
  let todasPrecios = [colsEsperadas];
  let filasPacks = null;
  const colsPacks = ['codigo', 'titulo', 'etiqueta', 'descripcion', 'items', 'precio_fijo', 'activo'];

  if (esUnificado) {
    const catLastRow = hojaCatalogo.getLastRow();
    const catLastCol = Math.max(11, hojaCatalogo.getLastColumn());
    const catRows = hojaCatalogo.getRange(1, 1, catLastRow, catLastCol).getValues();
    const etiquetasBase = { P: 'Tamaño P', M: 'Tamaño M', G: 'Tamaño G', GG: 'Tamaño GG' };
    const codigosEnCatalogo = {};

    // Fin de la sección de productos (antes del bloque "Packs Web")
    let finProductos = catRows.length;
    for (let r = 3; r < catRows.length; r++) {
      const colA0 = String(catRows[r][0] || '').trim().toLowerCase();
      if (colA0.indexOf('packs web') === 0 || colA0.indexOf('combos mayoristas') === 0 || colA0 === 'código' || colA0 === 'codigo') {
        finProductos = r;
        break;
      }
    }

    // Mapear encabezados de Catálogo Visual por nombre normalizado (sin acentos ni posiciones fijas)
    const catHeaders = catRows[2] || [];
    const catColIdx = {};
    for (let c = 0; c < catHeaders.length; c++) {
      const key = normalizarEncabezado_(catHeaders[c]);
      if (key && !catColIdx[key]) catColIdx[key] = c + 1; // 1-based
    }
    const findCatCol = function (candidates) {
      for (let ci = 0; ci < candidates.length; ci++) {
        if (catColIdx[candidates[ci]]) return catColIdx[candidates[ci]];
      }
      return null;
    };
    const findCatColContains = function (substr) {
      const keys = Object.keys(catColIdx);
      for (let ki = 0; ki < keys.length; ki++) {
        if (keys[ki].indexOf(substr) !== -1) return catColIdx[keys[ki]];
      }
      return null;
    };

    const colCodigo    = findCatCol(['codigo', 'code']) || 7;
    const colCategoria = findCatCol(['categoria', 'category']) || 8;
    const colProducto  = findCatCol(['producto_tamano', 'producto__tamano', 'producto', 'product']) || findCatColContains('producto') || 9;
    const colDesc      = findCatCol(['descripcion_y_medidas', 'descripcion', 'description']) || findCatColContains('descrip') || 10;
    const colPVP       = findCatCol(['precio_minorista_pvp', 'precio_minorista', 'pvp']) || findCatColContains('minorista') || 12;
    const colP10       = findCatCol(['x_10_u_15', 'x_10_u__15', 'x_10_u']) || findCatColContains('10_u') || 13;
    const colP30       = findCatCol(['mayorista_x20_30', 'mayorista_x20__30', 'mayorista']) || findCatColContains('mayorista') || 14;
    const colStock     = findCatCol(['stock']) || 15;
    const colActivo    = findCatCol(['activo', 'active']) || 16;
    const colP3        = findCatCol(['x_3_u_5', 'x_3_u__5', 'x_3_u']) || findCatColContains('3_u') || 17;
    const colP5        = findCatCol(['x_5_u_8', 'x_5_u__8', 'x_5_u']) || findCatColContains('5_u') || 18;
    const colP7        = findCatCol(['x_7_u_11', 'x_7_u__11', 'x_7_u']) || findCatColContains('7_u') || 19;
    const colP9        = findCatCol(['x_9_u_13', 'x_9_u__13', 'x_9_u']) || findCatColContains('9_u') || 20;
    const colP15       = findCatCol(['x_15_u_22', 'x_15_u__22', 'x_15_u']) || findCatColContains('15_u') || 21;
    const fotoMetaCat = obtenerColumnasFotoDinamicas_(catColIdx, 6);
    const colFechaAlta = findCatCol(['fecha_alta', 'fecha']) || null;
    const colVendidos  = findCatCol(['vendidos', 'ventas']) || null;

    if (fotoMetaCat.maxSlot > 6) {
      for (let s = 7; s <= fotoMetaCat.maxSlot; s++) {
        colsEsperadas.push('foto_url_' + s);
      }
    }

    const codigosPorFila = {};
    const codigosUsadosCat = {};
    for (let r = 3; r < finProductos; r++) {
      const rawCodR = String(catRows[r][colCodigo - 1] || '').trim();
      const rawProdR = String(catRows[r][colProducto - 1] || '').trim();
      const baseCodR = resolverCodigoFilaCatalogo_(rawCodR, rawProdR);
      const uniqueCodR = asegurarCodigoUnico_(baseCodR, rawProdR, codigosUsadosCat);
      if (uniqueCodR) codigosPorFila[r] = uniqueCodR;
    }

    const fotoCols = [];
    for (let s = 1; s <= fotoMetaCat.maxSlot; s++) {
      fotoCols.push(s === 1 ? (fotoMetaCat.colBySlot[1] || 1) : (fotoMetaCat.colBySlot[s] || null));
    }
    const imagenesCeldas = importarImagenesCeldasCatalogo_(
      hojaCatalogo,
      catRows,
      3,
      finProductos,
      colCodigo,
      fotoCols,
      fotosPreviasPorSlot,
      colProducto,
      codigosPorFila
    );
    resumenImagenes = imagenesCeldas.resumen;

    const colLetter = function (n) {
      let s = '';
      while (n > 0) {
        const rem = (n - 1) % 26;
        s = String.fromCharCode(65 + rem) + s;
        n = Math.floor((n - 1) / 26);
      }
      return s;
    };

    const resolveFotoSlot = function (cod, nombreFila, rIdx, filaExcel, slot, colSheet) {
      if (!cod) return '';
      if (imagenesCeldas.fotos[cod] && imagenesCeldas.fotos[cod][slot]) {
        return imagenesCeldas.fotos[cod][slot];
      }
      if (imagenesCeldas.eliminadasSlots && imagenesCeldas.eliminadasSlots[cod] && imagenesCeldas.eliminadasSlots[cod][slot]) {
        return '';
      }
      const rawCell = colSheet ? ((catRows[rIdx] || [])[colSheet - 1]) : '';
      if (colSheet && typeof rawCell === 'string' && /^(https?:|img\/|assets\/)/i.test(rawCell.trim())) {
        return `='Catálogo Visual'!${colLetter(colSheet)}${filaExcel}`;
      }
      const tieneImagenEnCelda = Boolean(rawCell && typeof rawCell === 'object');
      const tuvoErrorSlot = Boolean(imagenesCeldas.erroresSlots && imagenesCeldas.erroresSlots[cod] && imagenesCeldas.erroresSlots[cod][slot]);
      if (tieneImagenEnCelda || tuvoErrorSlot) {
        if (fotosPreviasPorSlot[cod] && fotosPreviasPorSlot[cod][slot]) {
          return fotosPreviasPorSlot[cod][slot];
        }
        if (nombreFila && fotosPreviasPorNombre[nombreFila] && fotosPreviasPorNombre[nombreFila][slot]) {
          return fotosPreviasPorNombre[nombreFila][slot];
        }
      }
      return '';
    };

    // TODAS las filas del catálogo quedan vinculadas por fórmula
    for (let r = 3; r < finProductos; r++) {
      const rawCod = String(catRows[r][colCodigo - 1] || '').trim();
      const rawProd = String(catRows[r][colProducto - 1] || '').trim();
      const baseCod = resolverCodigoFilaCatalogo_(rawCod, rawProd);
      const cod = codigosPorFila[r] || '';
      const nombreFila = rawProd.toLowerCase();
      const filaExcel = r + 1;
      if (cod) codigosEnCatalogo[cod] = true;
      const f = function (col) {
        return col ? `='Catálogo Visual'!${colLetter(col)}${filaExcel}` : '';
      };
      const fueDesambiguado = Boolean(cod && cod !== baseCod);
      const formulaCodigo = fueDesambiguado
        ? cod
        : (rawCod
          ? f(colCodigo)
          : (cod ? `=IF('Catálogo Visual'!${colLetter(colCodigo)}${filaExcel}<>"",'Catálogo Visual'!${colLetter(colCodigo)}${filaExcel},"${cod}")` : f(colCodigo)));

      const filaOut = [
        formulaCodigo,
        f(colCategoria),
        etiquetasBase[cod] || '',
        f(colProducto),
        f(colDesc),
        f(colPVP),
        f(colP10),
        f(colP30),
        'SI',
        f(colStock),
        resolveFotoSlot(cod, nombreFila, r, filaExcel, 1, fotoCols[0]),
        f(colActivo),
        f(colP3),
        f(colP5),
        f(colP7),
        f(colP9),
        f(colP15),
        resolveFotoSlot(cod, nombreFila, r, filaExcel, 2, fotoCols[1]),
        resolveFotoSlot(cod, nombreFila, r, filaExcel, 3, fotoCols[2]),
        resolveFotoSlot(cod, nombreFila, r, filaExcel, 4, fotoCols[3]),
        resolveFotoSlot(cod, nombreFila, r, filaExcel, 5, fotoCols[4]),
        resolveFotoSlot(cod, nombreFila, r, filaExcel, 6, fotoCols[5]),
        f(colFechaAlta),
        f(colVendidos),
      ];
      for (let s = 7; s <= fotoMetaCat.maxSlot; s++) {
        filaOut.push(resolveFotoSlot(cod, nombreFila, r, filaExcel, s, fotoCols[s - 1]));
      }
      todasPrecios.push(filaOut);
    }

    for (let i = 0; i < ordenPrevioCod.length; i++) {
      const codPrev = ordenPrevioCod[i];
      if (!codigosEnCatalogo[codPrev] && !esVinculadaCatalogoPorCod[codPrev] && filasPreviasPorCod[codPrev]) {
        const prevRow = filasPreviasPorCod[codPrev].slice(0, colsEsperadas.length);
        while (prevRow.length < colsEsperadas.length) {
          const extraColName = colsEsperadas[prevRow.length];
          const mSlot = /^foto_url_(\d+)$/.exec(extraColName);
          const slotNum = mSlot ? parseInt(mSlot[1], 10) : 0;
          const valExtra = slotNum && fotosPreviasPorSlot[codPrev] ? (fotosPreviasPorSlot[codPrev][slotNum] || '') : '';
          prevRow.push(valExtra);
        }
        todasPrecios.push(prevRow);
      }
    }

    // Buscar sección embebida "Packs Web" dentro de Catálogo Visual
    let hdrPacksIdx = -1;
    for (let r = 0; r < catRows.length; r++) {
      const cA = String(catRows[r][0] || '').trim().toLowerCase();
      const cB = String(catRows[r][1] || '').trim().toLowerCase();
      if ((cA === 'código' || cA === 'codigo') && (cB === 'título' || cB === 'titulo')) {
        hdrPacksIdx = r;
        break;
      }
    }
    if (hdrPacksIdx !== -1) {
      const tempPacks = [colsPacks];
      for (let r = hdrPacksIdx + 1; r < catRows.length; r++) {
        const codPk = String(catRows[r][0] || '').trim();
        const lowA = codPk.toLowerCase();
        if (!codPk || lowA.indexOf('combos mayoristas') === 0 || lowA.indexOf('tarifario') === 0) {
          break;
        }
        const filaPk = r + 1;
        tempPacks.push([
          codPk,
          `='Catálogo Visual'!B${filaPk}`,
          `='Catálogo Visual'!C${filaPk}`,
          `='Catálogo Visual'!D${filaPk}`,
          `='Catálogo Visual'!E${filaPk}`,
          `='Catálogo Visual'!F${filaPk}`,
          `='Catálogo Visual'!G${filaPk}`,
        ]);
      }
      if (tempPacks.length > 1) {
        filasPacks = tempPacks;
      }
    }
  } else {
    const baseCodes = { P: true, M: true, G: true, GG: true, pelotaChica: true, pelotaGrande: true };
    const refP = function (filaPrecio, filaCat, filaStk, cod, cat, etq, prod, desc, fallbackBase, fallback30, fallbackStk) {
      let pBase = fallbackBase;
      let p30 = fallback30;
      if (hojaPrecio && filaPrecio) {
        pBase = `=PRECIO!E${filaPrecio}`;
        p30 = `=PRECIO!F${filaPrecio}`;
      } else if (hojaCatalogo) {
        pBase = `='Catálogo Visual'!E${filaCat}`;
        p30 = `='Catálogo Visual'!F${filaCat}`;
      }
      const p15 = (hojaPrecio || hojaCatalogo) ? '' : Math.round((fallbackBase * 0.85) / 50) * 50;
      const stk = hojaStock ? `='Stock e Inventario'!G${filaStk}` : fallbackStk;
      const act = hojaCatalogo ? `='Catálogo Visual'!G${filaCat}` : 'SI';
      return [cod, cat, etq, prod, desc, pBase, p15, p30, 'SI', stk, fotosPrevias[cod] || '', act, '', '', '', '', '', '', '', '', '', '', '', ''];
    };

    todasPrecios = [
      colsEsperadas,
      refP(3, 4, 8, 'P', 'Elegí por tamaño', 'Tamaño P', 'Pequeño', 'Ideal para gatos, cachorros y mascotas chicas.', 2800, 1900, 25),
      refP(4, 5, 9, 'M', 'Elegí por tamaño', 'Tamaño M', 'Mediano', 'El clásico todoterreno para mascotas medianas y juegos diarios.', 3800, 2600, 25),
      refP(5, 6, 10, 'G', 'Elegí por tamaño', 'Tamaño G', 'Grande', 'Trenzado reforzado de trapillo para juegos intensos y tironeos.', 6800, 4700, 15),
      refP(6, 7, 11, 'GG', 'Elegí por tamaño', 'Tamaño GG', 'Gigante', 'Formato extra resistente pensado para mascotas grandes y con mucha energía.', 8500, 5900, 10),
      refP(null, 8, 12, 'pelotaChica', 'Pelotas de Trapillo', '', 'Pelota Chica / Mediana', 'Liviana, ideal para gatos y mascotas chicas; rebota suave y no raya pisos.', 3200, 2200, 12),
      refP(null, 9, 13, 'pelotaGrande', 'Pelotas de Trapillo', '', 'Pelota Grande XL', 'Tamaño XL tejido compacto para mascotas medianas y grandes.', 5200, 3600, 8),
    ];

    for (let i = 0; i < ordenPrevioCod.length; i++) {
      const codPrev = ordenPrevioCod[i];
      if (!baseCodes[codPrev] && filasPreviasPorCod[codPrev]) {
        todasPrecios.push(filasPreviasPorCod[codPrev]);
      }
    }
  }

  hojaPrecios.clearContents();
  hojaPrecios.getRange(1, 1, todasPrecios.length, colsEsperadas.length).setValues(todasPrecios);
  hojaPrecios.setFrozenRows(1);

  const hojaPacks = obtenerOCrearHojaPacks_(ss);
  const packsRandomPrevios = [];
  if (hojaPacks.getLastRow() >= 2) {
    const colsPkPrev = mapearColumnasPrecios_(hojaPacks);
    const valsPkPrev = hojaPacks.getRange(2, 1, hojaPacks.getLastRow() - 1, Math.max(1, hojaPacks.getLastColumn())).getValues();
    for (let i = 0; i < valsPkPrev.length; i++) {
      const rp = valsPkPrev[i];
      const codPkPrev = colsPkPrev.codigo ? String(rp[colsPkPrev.codigo - 1] || '').trim() : '';
      if (codPkPrev.indexOf('pack_random_') !== 0) continue;
      packsRandomPrevios.push([
        codPkPrev,
        colsPkPrev.titulo ? rp[colsPkPrev.titulo - 1] : '',
        colsPkPrev.etiqueta ? rp[colsPkPrev.etiqueta - 1] : '',
        colsPkPrev.descripcion ? rp[colsPkPrev.descripcion - 1] : '',
        colsPkPrev.items ? rp[colsPkPrev.items - 1] : '',
        colsPkPrev.precio_fijo ? rp[colsPkPrev.precio_fijo - 1] : '',
        colsPkPrev.activo ? rp[colsPkPrev.activo - 1] : 'SI',
      ]);
    }
  }
  if (!filasPacks) {
    const maxPctSync = (leerEscalasDescuento_(ss)[0] || { pct: 30 }).pct + '% OFF aplicado';
    filasPacks = [
      colsPacks,
      ['pack_surtido', 'Mix Parejo (x20)', maxPctSync, '5 de cada tamaño (equilibrado: 5 Pequeños + 5 Medianos + 5 Grandes + 5 Gigantes).', 'P:5, M:5, G:5, GG:5', '', 'SI'],
      ['pack_variado', 'Mix Comercial (x20)', maxPctSync, 'Mayor rotación (8 Pequeños + 6 Medianos + 4 Grandes + 2 Gigantes).', 'P:8, M:6, G:4, GG:2', '', 'SI'],
    ];
  }
  for (let rIdx = 0; rIdx < packsRandomPrevios.length; rIdx++) {
    filasPacks.push(packsRandomPrevios[rIdx]);
  }
  hojaPacks.clearContents();
  hojaPacks.getRange(1, 1, filasPacks.length, colsPacks.length).setValues(filasPacks);
  hojaPacks.setFrozenRows(1);

  SpreadsheetApp.flush();
  invalidarCacheCatalogo_();
  return {
    vinculado: true,
    unificado: esUnificado,
    filasPrecios: todasPrecios.length - 1,
    filasPacks: filasPacks.length - 1,
    imagenes: resumenImagenes,
  };
}

function alCambiarPlanilla(e) {
  const ss = (e && e.source) ? e.source : abrirSpreadsheet_();
  const changeType = e && e.changeType ? String(e.changeType) : '';
  try {
    if (changeType !== 'INSERT_GRID' && changeType !== 'REMOVE_GRID' && typeof ss.getActiveSheet === 'function') {
      const activeSheet = ss.getActiveSheet();
      const activeName = activeSheet ? String(activeSheet.getName() || '').trim() : '';
      const hojasCatalogo = {
        'Catálogo Visual': true,
        'Calculadora de Precios': true,
        'Stock e Inventario': true,
        'Precios Web': true,
        'Packs Web': true,
        'PRECIO': true,
        'Combos x20': true,
      };
      hojasCatalogo[CONFIG_TIENDA_SHEET_NAME] = true;
      if (activeName && !hojasCatalogo[activeName]) {
        return { skipped: true, reason: 'Hoja sin impacto en catálogo (' + activeName + ')' };
      }
    }
  } catch (_) {
    // Si no pudo leerse la hoja activa, continuar con sincronización normal
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(4000)) return { skipped: true };
  try {
    return sincronizarFormulasPreciosYPacks_(ss);
  } finally {
    lock.releaseLock();
  }
}

function instalarSincronizacionAutomatica() {
  const ss = abrirSpreadsheet_();
  const triggers = ScriptApp.getProjectTriggers();
  for (let i = 0; i < triggers.length; i++) {
    const fn = triggers[i].getHandlerFunction();
    if (fn === 'sincronizarPreciosConExcel' || fn === 'alCambiarPlanilla' || fn === 'alEditarEstadoPedido') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  ScriptApp.newTrigger('alCambiarPlanilla').forSpreadsheet(ss).onChange().create();
  ScriptApp.newTrigger('alEditarEstadoPedido').forSpreadsheet(ss).onEdit().create();
  ScriptApp.newTrigger('sincronizarPreciosConExcel').timeBased().everyMinutes(10).create();
  Logger.log('Sincronización automática activada: al editar la planilla (onChange/onEdit) + respaldo cada 10 minutos.');
  return {
    ok: true,
    triggers: ['alCambiarPlanilla (onChange)', 'alEditarEstadoPedido (onEdit)', 'sincronizarPreciosConExcel (cada 10 min)'],
  };
}

function despacharEmailsPedidosSinRuleta_(ss) {
  const salida = { revisados: 0, enviados: 0 };
  if (!ss) return salida;
  try {
    const logSheet = ss.getSheetByName(DB_LOG_SHEET_NAME);
    if (!logSheet || logSheet.getLastRow() < 2) return salida;
    const lastRow = logSheet.getLastRow();
    const lastCol = Math.max(11, logSheet.getLastColumn());
    const vals = logSheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
    const cfg = leerConfigTienda_(ss);
    const hojaPed = ss.getSheetByName(FALLBACK_SHEET_NAME);
    const ahoraMs = Date.now();
    const UMBRAL_MS = 10 * 60 * 1000;
    const MAX_ANTIGUEDAD_MS = 24 * 60 * 60 * 1000;

    for (let i = vals.length - 1; i >= 0; i--) {
      const r = vals[i];
      const origenRow = String(r[2] || '').trim();
      if (origenRow === 'vicky_gurumis') continue;
      let parsed = null;
      try {
        parsed = JSON.parse(String(r[10] || '{}'));
      } catch (_) {
        continue;
      }
      if (!parsed || typeof parsed !== 'object') continue;
      const fechaMs = Date.parse(String(parsed.fechaIso || r[1] || ''));
      if (!isFinite(fechaMs)) continue;
      const edadMs = ahoraMs - fechaMs;
      if (edadMs > MAX_ANTIGUEDAD_MS) break;
      if (parsed.emailPedidoEnviado !== false) continue;
      if (edadMs < UMBRAL_MS) continue;

      salida.revisados++;
      const filaPed = Number(parsed.filaDestino || r[8]) || 0;
      let yaEnviadoPorNotif = false;
      let estadoPedActual = normalizarTokenEstado_(r[9] || parsed.estado || '');
      if (hojaPed && filaPed >= 8) {
        const notifAct = String(hojaPed.getRange(filaPed, 18).getValue() || '').trim();
        const estadoCeldaPed = normalizarTokenEstado_(hojaPed.getRange(filaPed, 15).getValue());
        if (estadoCeldaPed) estadoPedActual = estadoCeldaPed;
        if (notifAct.indexOf('Pedido') !== -1) {
          yaEnviadoPorNotif = true;
        }
      }
      const yaCerrado = estadoPedActual === 'Pagado' || estadoPedActual === 'Entregado' || estadoPedActual === 'Cancelado';
      if (yaEnviadoPorNotif || yaCerrado) {
        parsed.emailPedidoEnviado = true;
        logSheet.getRange(i + 2, 11).setValue(JSON.stringify(parsed));
        continue;
      }
      const emailResFb = enviarEmailsPedido_(parsed, parsed.items || [], cfg, null);
      if (emailResFb && (emailResFb.clienteEnviado || emailResFb.tiendaEnviado)) {
        if (hojaPed && filaPed >= 8) {
          const notifPrev = String(hojaPed.getRange(filaPed, 18).getValue() || '').trim();
          const baseTok = notifPrev && notifPrev !== 'Esperando ruleta' && notifPrev !== 'Pendiente'
            ? (notifPrev + ' · Pedido')
            : 'Pedido';
          hojaPed.getRange(filaPed, 18).setValue(baseTok);
        }
        salida.enviados++;
        parsed.emailPedidoEnviado = true;
        logSheet.getRange(i + 2, 11).setValue(JSON.stringify(parsed));
      }
    }
  } catch (_) {
    // No interrumpir sincronización programada
  }
  return salida;
}

function sincronizarPreciosConExcel() {
  const ss = abrirSpreadsheet_();
  const res = sincronizarFormulasPreciosYPacks_(ss);
  const respaldoEmails = despacharEmailsPedidosSinRuleta_(ss);
  res.respaldoEmailsSinRuleta = respaldoEmails;
  Logger.log(JSON.stringify(res));
  return res;
}

function autorizarPermisosFotos() {
  // Fuerza la solicitud explícita de permisos externos y envío de emails fuera de try/catch
  UrlFetchApp.fetch('https://www.google.com/generate_204', { muteHttpExceptions: true });
  if (typeof MailApp !== 'undefined' && MailApp && typeof MailApp.getRemainingDailyQuota === 'function') {
    MailApp.getRemainingDailyQuota();
  }
  const resumen = probarConexionYCrearDB();
  resumen.autoSync = instalarSincronizacionAutomatica();
  Logger.log('autoSync=' + JSON.stringify(resumen.autoSync));
  return resumen;
}

function probarConexionYCrearDB() {
  const ss = abrirSpreadsheet_();
  const hoja = obtenerHojaMayorista_(ss);
  const configTienda = leerConfigTienda_(ss);
  const sync = sincronizarFormulasPreciosYPacks_(ss);
  obtenerOCrearHoja_(ss, DB_LOG_SHEET_NAME, [
    'pedido_id',
    'fecha_iso',
    'origen',
    'cliente',
    'contacto',
    'detalle',
    'total_estimado',
    'hoja_destino',
    'fila_destino',
    'estado',
    'payload_json',
  ]);
  const carpeta = obtenerOCrearCarpetaDrive_();
  inicializarArchivosDrive_(carpeta);
  try {
    obtenerOCrearCarpetaFacturas_();
  } catch (_) {
    // No bloquear diagnóstico si la carpeta no pudo crearse
  }

  const detalle = leerPreciosDetalle_(ss);
  const packs = leerPacksActivos_(ss);
  const hojaCatalogo = ss.getSheetByName('Catálogo Visual');
  const origenPrecios = esCatalogoUnificado_(hojaCatalogo)
    ? 'Catálogo Visual Unificado (Encabezados Dinámicos + 6 Fotos + Packs)'
    : (ss.getSheetByName('PRECIO') ? 'PRECIO (P..GG) + Catálogo Visual (Pelotas)' : 'Catálogo Visual');
  const resumenPrecios = detalle.catalogo.map((p) => {
    const nFotos = Array.isArray(p.fotoUrls) ? p.fotoUrls.length : (p.fotoUrl ? 1 : 0);
    return p.codigo + ': $' + p.base + ' | 3+ $' + p.off5 + ' | 10+ $' + p.off15 + ' | 15+ $' + p.off22 + ' | 20+ $' + p.off30 + ' (stk ' + p.stock + ', fotos ' + nFotos + ')';
  });
  const resumenPacks = packs.map((pk) => pk.titulo + ': ' + (pk.precioFijo ? ('$' + pk.precioFijo) : 'Auto'));

  const resumen = {
    ok: true,
    spreadsheet: ss.getName(),
    hojaMayorista: hoja.getName(),
    gid: hoja.getSheetId(),
    hojaPrecios: PRECIOS_SHEET_NAME,
    hojaPacks: PACKS_SHEET_NAME,
    origenPrecios: origenPrecios,
    productosActivos: detalle.catalogo.length,
    packsActivos: packs.length,
    alertaPocosPacks: packs.length < 5,
    demoraDiasHabiles: configTienda.demoraDiasHabiles,
    resumenPrecios: resumenPrecios,
    resumenPacks: resumenPacks,
    filasVinculadasPreciosWeb: sync ? sync.filasPrecios : null,
    imagenesCeldas: sync && sync.imagenes ? sync.imagenes : null,
    adminTokenConfigurado: Boolean(PropertiesService.getScriptProperties().getProperty('ADMIN_TOKEN')),
    driveFolder: carpeta.getName(),
    driveUrl: carpeta.getUrl(),
  };
  Logger.log(JSON.stringify(resumen, null, 2));
  return resumen;
}

function configurarTokenAdmin(nuevoToken) {
  const token = String(nuevoToken || '').trim();
  if (token.length < 8) {
    throw new Error('Usá un ADMIN_TOKEN de al menos 8 caracteres.');
  }
  PropertiesService.getScriptProperties().setProperty('ADMIN_TOKEN', token);
  Logger.log('ADMIN_TOKEN guardado en PropertiesService.');
  return { ok: true };
}

function validarAdminToken_(tokenRecibido) {
  const esperado = String(PropertiesService.getScriptProperties().getProperty('ADMIN_TOKEN') || '').trim();
  if (!esperado) {
    return {
      ok: false,
      error: 'ADMIN_TOKEN no configurado en Google Apps Script. Ejecutá configurarTokenAdmin("tu-token") desde Apps Script.',
    };
  }
  const actual = String(tokenRecibido || '').trim();
  if (!actual || actual !== esperado) {
    return { ok: false, error: 'Token de administrador inválido o no autorizado.' };
  }
  return { ok: true };
}

function guardarCatalogoDriveBackup_(payload) {
  const carpeta = obtenerOCrearCarpetaDrive_();
  const content = JSON.stringify({
    actualizado: new Date().toISOString(),
    spreadsheetId: SPREADSHEET_ID,
    productos: payload.productos || [],
    packs: payload.packs || [],
    materiaPrima: payload.materiaPrima || [],
  }, null, 2);
  const files = carpeta.getFilesByName(DRIVE_CATALOGO_JSON_NAME);
  if (files.hasNext()) {
    files.next().setContent(content);
  } else {
    carpeta.createFile(DRIVE_CATALOGO_JSON_NAME, content, MimeType.PLAIN_TEXT);
  }
  return { folderName: carpeta.getName(), fileName: DRIVE_CATALOGO_JSON_NAME };
}

function adminSyncCatalogo_(datos) {
  const auth = validarAdminToken_(datos.adminToken);
  if (!auth.ok) return { result: 'error', error: auth.error };

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = abrirSpreadsheet_();
    const productos = Array.isArray(datos.productos) ? datos.productos : [];
    const packs = Array.isArray(datos.packs) ? datos.packs : [];
    const materiaPrima = Array.isArray(datos.materiaPrima) ? datos.materiaPrima : [];

    // 1. Precios Web (12 columnas, valores numéricos puros)
    const hojaPrecios = obtenerOCrearHojaPrecios_(ss);
    const colsPrecios = [
      'codigo', 'categoria', 'etiqueta', 'producto', 'descripcion',
      'precio_base', 'precio_15_off', 'precio_30_off', 'aplica_descuento',
      'stock', 'foto_url', 'activo',
    ];
    const filasPrecios = [colsPrecios];
    const filasStock = [[
      'codigo', 'producto', 'peso_gr', 'stock_fisico',
      'stock_reservado', 'stock_disponible', 'stock_minimo', 'estado',
    ]];

    for (let i = 0; i < productos.length; i++) {
      const p = productos[i] || {};
      const stockFis = Math.max(0, Math.floor(Number(p.stock_fisico) || 0));
      const stockRes = Math.max(0, Math.floor(Number(p.stock_reservado) || 0));
      const stockDisp = Math.max(0, stockFis - stockRes);
      const stockMin = Math.max(0, Math.floor(Number(p.stock_minimo) || 0));
      const estadoStk = stockDisp === 0 ? 'Sin stock' : (stockDisp <= stockMin ? 'Stock Crítico' : 'OK');

      filasPrecios.push([
        String(p.codigo || '').trim(),
        String(p.categoria || '').trim(),
        String(p.etiqueta || '').trim(),
        String(p.nombre || p.producto || '').trim(),
        String(p.descripcion || '').trim(),
        Number(p.precio_base) || 0,
        Number(p.precio_15_off) || 0,
        Number(p.precio_30_off) || 0,
        p.aplica_descuento === false ? 'NO' : 'SI',
        stockDisp,
        String(p.foto_url || '').trim(),
        p.activo === false ? 'NO' : 'SI',
      ]);

      filasStock.push([
        String(p.codigo || '').trim(),
        String(p.nombre || p.producto || '').trim(),
        Number(p.peso_gr) || 0,
        stockFis,
        stockRes,
        stockDisp,
        stockMin,
        estadoStk,
      ]);
    }
    const modoFormulas = esCatalogoUnificado_(ss.getSheetByName('Catálogo Visual'));
    if (modoFormulas) {
      // Excel maestro con fórmulas de autollenado: NO se pisan Precios Web / Packs Web.
      // Solo se actualizan las fotos (foto_url) por código.
      const fotosPorCodigo = {};
      for (let i = 0; i < productos.length; i++) {
        const pf = productos[i] || {};
        const cf = String(pf.codigo || '').trim();
        const ff = String(pf.foto_url || '').trim();
        if (cf && ff) fotosPorCodigo[cf] = ff;
      }
      const cPrec = mapearColumnasPrecios_(hojaPrecios);
      if (cPrec.codigo && cPrec.foto_url && hojaPrecios.getLastRow() >= 2) {
        const codsActuales = hojaPrecios.getRange(2, cPrec.codigo, hojaPrecios.getLastRow() - 1, 1).getValues();
        for (let i = 0; i < codsActuales.length; i++) {
          const cActual = String(codsActuales[i][0] || '').trim();
          if (cActual && fotosPorCodigo[cActual]) {
            hojaPrecios.getRange(i + 2, cPrec.foto_url).setValue(fotosPorCodigo[cActual]);
          }
        }
      }
    } else {
      hojaPrecios.clearContents();
      hojaPrecios.getRange(1, 1, filasPrecios.length, colsPrecios.length).setValues(filasPrecios);
      hojaPrecios.setFrozenRows(1);
    }

    // 2. Stock_Maestro
    const hojaStockM = obtenerOCrearHoja_(ss, STOCK_MAESTRO_SHEET_NAME, filasStock[0]);
    hojaStockM.clearContents();
    hojaStockM.getRange(1, 1, filasStock.length, 8).setValues(filasStock);
    hojaStockM.setFrozenRows(1);

    // 3. Packs Web
    const hojaPacks = obtenerOCrearHojaPacks_(ss);
    const colsPacks = ['codigo', 'titulo', 'etiqueta', 'descripcion', 'items', 'precio_fijo', 'activo'];
    const filasPacks = [colsPacks];
    for (let i = 0; i < packs.length; i++) {
      const pk = packs[i] || {};
      filasPacks.push([
        String(pk.codigo || '').trim(),
        String(pk.titulo || '').trim(),
        String(pk.etiqueta || '').trim(),
        String(pk.descripcion || '').trim(),
        String(pk.items || '').trim(),
        pk.precio_fijo !== null && pk.precio_fijo !== '' && Number(pk.precio_fijo) > 0 ? Number(pk.precio_fijo) : '',
        pk.activo === false ? 'NO' : 'SI',
      ]);
    }
    if (!modoFormulas) {
      hojaPacks.clearContents();
      hojaPacks.getRange(1, 1, filasPacks.length, colsPacks.length).setValues(filasPacks);
      hojaPacks.setFrozenRows(1);
    }

    // 4. Materia_Prima
    const colsMp = ['nombre', 'stock_gramos', 'stock_minimo_gramos'];
    const filasMp = [colsMp];
    for (let i = 0; i < materiaPrima.length; i++) {
      const mp = materiaPrima[i] || {};
      filasMp.push([
        String(mp.nombre || '').trim(),
        Math.max(0, Math.floor(Number(mp.stock_gramos) || 0)),
        Math.max(0, Math.floor(Number(mp.stock_minimo_gramos) || 0)),
      ]);
    }
    const hojaMp = obtenerOCrearHoja_(ss, MATERIA_PRIMA_SHEET_NAME, colsMp);
    hojaMp.clearContents();
    hojaMp.getRange(1, 1, filasMp.length, 3).setValues(filasMp);
    hojaMp.setFrozenRows(1);

    // 5. Respaldo JSON en Google Drive
    const driveRes = guardarCatalogoDriveBackup_({
      productos: productos,
      packs: packs,
      materiaPrima: materiaPrima,
    });
    invalidarCacheCatalogo_();

    return {
      result: 'success',
      productosSincronizados: productos.length,
      packsSincronizados: packs.length,
      materiaPrimaSincronizada: materiaPrima.length,
      drive: driveRes,
    };
  } finally {
    lock.releaseLock();
  }
}

function adminPullDatos_(datos) {
  const auth = validarAdminToken_(datos.adminToken);
  if (!auth.ok) return { result: 'error', error: auth.error };

  const ss = abrirSpreadsheet_();
  const tz = ss.getSpreadsheetTimeZone();
  const hojaMayorista = obtenerHojaMayorista_(ss);
  const nombreHojaMayorista = hojaMayorista.getName();
  const detalle = leerPreciosDetalle_(ss);
  const packs = leerPacksActivos_(ss);

  const logSheet = ss.getSheetByName(DB_LOG_SHEET_NAME);
  const pedidos = [];
  const filasMayoristaEnLog = {};
  if (logSheet && logSheet.getLastRow() >= 2) {
    const vals = logSheet.getRange(2, 1, logSheet.getLastRow() - 1, 11).getValues();
    for (let i = 0; i < vals.length; i++) {
      const row = vals[i];
      if (!row[0]) continue;
      let parsed = null;
      try {
        parsed = JSON.parse(String(row[10] || '{}'));
      } catch (_) {
        parsed = {};
      }
      const hojaDest = String(row[7] || '');
      const filaDest = Number(row[8]) || 0;
      if (hojaDest === nombreHojaMayorista && filaDest > 0) {
        filasMayoristaEnLog[filaDest] = true;
      }
      pedidos.push({
        pedidoId: String(row[0] || '').trim(),
        fechaIso: String(row[1] || ''),
        origen: String(row[2] || ''),
        cliente: String(row[3] || ''),
        contacto: String(row[4] || ''),
        detalle: String(row[5] || ''),
        totalEstimado: parsearNumero_(row[6]),
        hojaDestino: hojaDest,
        filaDestino: filaDest,
        estado: String(row[9] || 'Pendiente'),
        payload: parsed,
      });
    }
  }

  // Leer también filas existentes cargadas manualmente en Pedidos Clientes (B8:O200+)
  const maxRowM = Math.max(200, hojaMayorista.getLastRow());
  if (maxRowM >= 8) {
    const valsM = hojaMayorista.getRange(8, 2, maxRowM - 7, 14).getValues();
    for (let i = 0; i < valsM.length; i++) {
      const row = valsM[i];
      const filaNum = 8 + i;
      if (filasMayoristaEnLog[filaNum]) continue;
      const clienteM = String(row[1] || '').trim();
      if (!clienteM) continue;

      const fechaRaw = row[0];
      const fechaFmt = fechaRaw instanceof Date
        ? Utilities.formatDate(fechaRaw, tz, 'yyyy-MM-dd')
        : String(fechaRaw || '').trim();
      const partesCant = [];
      if (parsearNumero_(row[4]) > 0) partesCant.push('P:' + parsearNumero_(row[4]));
      if (parsearNumero_(row[5]) > 0) partesCant.push('M:' + parsearNumero_(row[5]));
      if (parsearNumero_(row[6]) > 0) partesCant.push('G:' + parsearNumero_(row[6]));
      if (parsearNumero_(row[7]) > 0) partesCant.push('GG:' + parsearNumero_(row[7]));
      const extrasM = String(row[8] || '').trim();
      const detalleM = [
        String(row[3] || '').trim(),
        partesCant.join(' '),
        extrasM && extrasM !== 'Ninguno' ? extrasM : '',
      ].filter(Boolean).join(' | ');
      const totalN = parsearNumero_(row[12]);
      const totalEst = totalN > 0 ? totalN : (parsearNumero_(row[11]) + parsearNumero_(row[9]));

      pedidos.push({
        pedidoId: 'EXCEL-F' + filaNum,
        fechaIso: fechaFmt,
        origen: 'excel_pedidos_clientes',
        cliente: clienteM,
        contacto: String(row[2] || '').trim(),
        detalle: detalleM,
        totalEstimado: totalEst,
        hojaDestino: nombreHojaMayorista,
        filaDestino: filaNum,
        estado: String(row[13] || 'Pendiente').trim() || 'Pendiente',
        payload: {},
      });
    }
  }

  const todosProductos = Object.keys(detalle.objeto).map((k) => detalle.objeto[k]);
  return {
    result: 'success',
    catalogo: detalle.catalogo,
    todosProductos: todosProductos,
    packs: packs,
    alertaPocosPacks: packs.length < 5,
    pedidos: pedidos,
  };
}

function adminSincronizarExcel_(datos) {
  const auth = validarAdminToken_(datos.adminToken);
  if (!auth.ok) return { result: 'error', error: auth.error };
  const ss = abrirSpreadsheet_();
  sincronizarFormulasPreciosYPacks_(ss);
  const res = adminPullDatos_(datos);
  if (res && res.result === 'success') {
    res.sincronizado = true;
  }
  return res;
}

function obtenerOCrearCarpetaFotos_() {
  const dbFolder = obtenerOCrearCarpetaDrive_();
  const sub = dbFolder.getFoldersByName(DRIVE_FOTOS_FOLDER_NAME);
  if (sub.hasNext()) return sub.next();
  return dbFolder.createFolder(DRIVE_FOTOS_FOLDER_NAME);
}

function adminSubirFotoDrive_(datos) {
  const auth = validarAdminToken_(datos.adminToken);
  if (!auth.ok) return { result: 'error', error: auth.error };

  const codigo = String(datos.codigo || '').trim();
  const base64 = String(datos.base64 || '').trim();
  const mimeType = String(datos.mimeType || 'image/jpeg').trim().toLowerCase();
  if (!codigo || !base64) {
    return { result: 'error', error: 'Faltan el código de producto o la imagen.' };
  }
  const extMap = { 'image/jpeg': '.jpg', 'image/jpg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
  const ext = extMap[mimeType];
  if (!ext) {
    return { result: 'error', error: 'Formato de imagen no admitido. Usá JPG, PNG o WEBP.' };
  }

  const bytes = Utilities.base64Decode(base64);
  if (bytes.length > 4 * 1024 * 1024) {
    return { result: 'error', error: 'La imagen comprimida supera el límite de 4 MB.' };
  }

  const guardada = guardarFotoEnDrive_(codigo, bytes, mimeType);
  const fotoUrl = guardada.fotoUrl;

  // Actualizar la celda foto_url en Precios Web si ya existe ese código
  const ss = abrirSpreadsheet_();
  const hoja = obtenerOCrearHojaPrecios_(ss);
  const cols = mapearColumnasPrecios_(hoja);
  if (cols.codigo && cols.foto_url && hoja.getLastRow() >= 2) {
    const cVals = hoja.getRange(2, cols.codigo, hoja.getLastRow() - 1, 1).getValues();
    for (let i = 0; i < cVals.length; i++) {
      if (String(cVals[i][0] || '').trim() === codigo) {
        hoja.getRange(i + 2, cols.foto_url).setValue(fotoUrl);
        break;
      }
    }
  }

  invalidarCacheCatalogo_();
  return { result: 'success', fotoUrl: fotoUrl, fileId: guardada.fileId };
}

function adminGuardarProducto_(datos) {
  const auth = validarAdminToken_(datos.adminToken);
  if (!auth.ok) return { result: 'error', error: auth.error };

  const codigo = String(datos.codigo || '').trim();
  const nombre = String(datos.producto || '').trim();
  const base = Number(datos.base) || 0;
  if (!codigo || !nombre || base <= 0) {
    return { result: 'error', error: 'Código, nombre y precio base > 0 son obligatorios.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = abrirSpreadsheet_();
    const hoja = obtenerOCrearHojaPrecios_(ss);
    const cols = mapearColumnasPrecios_(hoja);
    const lastRow = hoja.getLastRow();

    let targetRow = null;
    if (cols.codigo && lastRow >= 2) {
      const cods = hoja.getRange(2, cols.codigo, lastRow - 1, 1).getValues();
      for (let i = 0; i < cods.length; i++) {
        if (String(cods[i][0] || '').trim() === codigo) {
          targetRow = i + 2;
          break;
        }
      }
    }
    if (!targetRow) {
      targetRow = Math.max(2, lastRow + 1);
    }

    const aplicaDesc = datos.aplicaDescuento !== false;
    const off15 = Number(datos.off15) > 0 ? Number(datos.off15) : (aplicaDesc ? '' : base);
    const off30 = Number(datos.off30) > 0 ? Number(datos.off30) : (aplicaDesc ? '' : base);
    const stockVal = (datos.stock === '' || datos.stock === null || datos.stock === undefined)
      ? ''
      : Math.max(0, Math.floor(Number(datos.stock)));

    const setIfCol = function (colName, val) {
      if (cols[colName]) {
        hoja.getRange(targetRow, cols[colName]).setValue(val);
      }
    };

    setIfCol('codigo', codigo);
    setIfCol('categoria', String(datos.categoria || '').trim() || 'Elegí por tamaño');
    setIfCol('etiqueta', String(datos.etiqueta || '').trim());
    setIfCol('producto', nombre);
    setIfCol('descripcion', String(datos.descripcion || '').trim());
    setIfCol('precio_base', base);
    setIfCol('precio_15_off', off15);
    setIfCol('precio_30_off', off30);
    setIfCol('aplica_descuento', aplicaDesc ? 'SI' : 'NO');
    setIfCol('stock', stockVal);
    setIfCol('foto_url', String(datos.fotoUrl || '').trim());
    setIfCol('activo', datos.activo === false ? 'NO' : 'SI');

    const detalle = leerPreciosDetalle_(ss);
    invalidarCacheCatalogo_();
    return {
      result: 'success',
      codigo: codigo,
      catalogo: detalle.catalogo,
      todosProductos: Object.keys(detalle.objeto).map((k) => detalle.objeto[k]),
    };
  } finally {
    lock.releaseLock();
  }
}

function adminGuardarPack_(datos) {
  const auth = validarAdminToken_(datos.adminToken);
  if (!auth.ok) return { result: 'error', error: auth.error };

  const codigo = String(datos.codigo || '').trim();
  const titulo = String(datos.titulo || '').trim();
  const items = String(datos.items || '').trim();
  if (!codigo || !titulo || !items) {
    return { result: 'error', error: 'Código, título y composición son obligatorios.' };
  }

  const ss = abrirSpreadsheet_();
  const hoja = obtenerOCrearHojaPacks_(ss);
  const cols = mapearColumnasPrecios_(hoja);
  const lastRow = hoja.getLastRow();

  let targetRow = null;
  if (cols.codigo && lastRow >= 2) {
    const cods = hoja.getRange(2, cols.codigo, lastRow - 1, 1).getValues();
    for (let i = 0; i < cods.length; i++) {
      if (String(cods[i][0] || '').trim() === codigo) {
        targetRow = i + 2;
        break;
      }
    }
  }
  if (!targetRow) {
    targetRow = Math.max(2, lastRow + 1);
  }

  const setPackCol = function (colName, val) {
    if (cols[colName]) hoja.getRange(targetRow, cols[colName]).setValue(val);
  };
  setPackCol('codigo', codigo);
  setPackCol('titulo', titulo);
  setPackCol('etiqueta', String(datos.etiqueta || '').trim());
  setPackCol('descripcion', String(datos.descripcion || '').trim());
  setPackCol('items', items);
  setPackCol('precio_fijo', Number(datos.precioFijo) > 0 ? Number(datos.precioFijo) : '');
  setPackCol('activo', datos.activo === false ? 'NO' : 'SI');

  invalidarCacheCatalogo_();
  return { result: 'success', packs: leerPacksActivos_(ss) };
}

function adminActualizarEstadoPedido_(datos) {
  const auth = validarAdminToken_(datos.adminToken);
  if (!auth.ok) return { result: 'error', error: auth.error };

  const pedidoId = String(datos.pedidoId || '').trim();
  const nuevoEstado = String(datos.estado || '').trim();
  if (!pedidoId || !nuevoEstado) {
    return { result: 'error', error: 'Faltan pedidoId o estado.' };
  }

  const ss = abrirSpreadsheet_();
  const matchExcel = pedidoId.match(/^EXCEL-F(\d+)$/);
  if (matchExcel) {
    const filaNum = Number(matchExcel[1]);
    if (filaNum >= 8) {
      const hojaMayorista = obtenerHojaMayorista_(ss);
      hojaMayorista.getRange(filaNum, 15).setValue(nuevoEstado);
      enviarEmailCambioEstadoPedido_(ss, filaNum, nuevoEstado, false);
      return { result: 'success', actualizado: true, pedidoId: pedidoId, estado: nuevoEstado };
    }
  }

  const logSheet = ss.getSheetByName(DB_LOG_SHEET_NAME);
  let actualizado = false;
  if (logSheet && logSheet.getLastRow() >= 2) {
    const vals = logSheet.getRange(2, 1, logSheet.getLastRow() - 1, 10).getValues();
    for (let i = 0; i < vals.length; i++) {
      if (String(vals[i][0] || '').trim() === pedidoId) {
        logSheet.getRange(i + 2, 10).setValue(nuevoEstado);
        const filaDestino = Number(vals[i][8]) || 0;
        const hojaNombre = String(vals[i][7] || '');
        if (filaDestino > 0 && hojaNombre) {
          const destSheet = ss.getSheetByName(hojaNombre);
          if (destSheet) {
            const colEstado = hojaNombre === CONSULTAS_SHEET_NAME ? 7 : 15;
            destSheet.getRange(filaDestino, colEstado).setValue(nuevoEstado);
            if (hojaNombre === FALLBACK_SHEET_NAME && filaDestino >= 8) {
              enviarEmailCambioEstadoPedido_(ss, filaDestino, nuevoEstado, false);
            }
          }
        }
        actualizado = true;
        break;
      }
    }
  }

  return { result: 'success', actualizado: actualizado, pedidoId: pedidoId, estado: nuevoEstado };
}

function obtenerOCrearHojaFotosClientes_(ss) {
  return obtenerOCrearHoja_(ss, FOTOS_CLIENTES_SHEET_NAME, [
    'id',
    'fecha',
    'nombre',
    'mascota',
    'comentario',
    'url_foto',
    'aprobada',
  ]);
}

function obtenerOCrearCarpetaFotosClientes_() {
  const dbFolder = obtenerOCrearCarpetaDrive_();
  const sub = dbFolder.getFoldersByName(DRIVE_FOTOS_CLIENTES_FOLDER_NAME);
  if (sub.hasNext()) return sub.next();
  return dbFolder.createFolder(DRIVE_FOTOS_CLIENTES_FOLDER_NAME);
}

function leerFotosClientesAprobadas_(ss) {
  const hoja = ss.getSheetByName(FOTOS_CLIENTES_SHEET_NAME);
  if (!hoja || hoja.getLastRow() < 2) return [];
  const cols = mapearColumnasPrecios_(hoja);
  const lastRow = hoja.getLastRow();
  const lastCol = Math.max(1, hoja.getLastColumn());
  const vals = hoja.getRange(2, 1, lastRow - 1, lastCol).getValues();
  const out = [];
  for (let i = 0; i < vals.length; i++) {
    const row = vals[i];
    const aprobada = cols.aprobada ? esVerdadero_(row[cols.aprobada - 1], false) : false;
    if (!aprobada) continue;
    const urlFoto = cols.url_foto ? String(row[cols.url_foto - 1] || '').trim() : '';
    if (!/^https?:\/\//i.test(urlFoto)) continue;
    const esVideo = /drive\.google\.com\/file\/d\/|youtube\.com|youtu\.be|\.(mp4|webm|mov)(\?|$)/i.test(urlFoto);
    out.push({
      id: cols.id ? String(row[cols.id - 1] || '').trim() : ('FC-' + (i + 2)),
      fecha: cols.fecha ? String(row[cols.fecha - 1] || '').trim() : '',
      nombre: cols.nombre ? String(row[cols.nombre - 1] || '').trim() : 'Cliente',
      mascota: cols.mascota ? String(row[cols.mascota - 1] || '').trim() : '',
      comentario: cols.comentario ? String(row[cols.comentario - 1] || '').trim() : '',
      urlFoto: urlFoto,
      tipo: esVideo ? 'video' : 'foto',
    });
  }
  return out.reverse();
}

function guardarPackRandom_(datos) {
  if (datos.website && String(datos.website).trim() !== '') {
    return { result: 'error', error: 'Solicitud inválida.' };
  }
  const cachePr = CacheService.getScriptCache();
  const prKey = 'vg_pr_rl_global';
  const prCount = Number(cachePr.get(prKey) || '0');
  if (prCount >= 10) {
    return { result: 'error', error: 'Demasiados packs sorpresa creados recientemente. Probá en unos minutos.' };
  }
  cachePr.put(prKey, String(prCount + 1), 600);
  const titulo = String(datos.titulo || '').trim().slice(0, 60) || 'Pack Sorpresa 🎲';
  const itemsIn = datos.items && typeof datos.items === 'object' ? datos.items : {};

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = abrirSpreadsheet_();
    const detalle = leerPreciosDetalle_(ss);
    const itemsLimpios = {};
    const partesDesc = [];
    const partesStr = [];
    let totalUnits = 0;

    const codsOrdenados = Object.keys(itemsIn).sort();
    for (let i = 0; i < codsOrdenados.length; i++) {
      const cod = String(codsOrdenados[i] || '').trim();
      const qty = Math.max(0, Math.floor(Number(itemsIn[cod]) || 0));
      const prod = detalle.objeto[cod];
      if (!prod || !prod.activo || qty <= 0) continue;
      if (prod.stock !== null && qty > prod.stock) {
        return { result: 'error', error: 'Stock insuficiente para ' + prod.producto + '.' };
      }
      itemsLimpios[cod] = qty;
      totalUnits += qty;
      partesStr.push(cod + ':' + qty);
      partesDesc.push(qty + ' ' + prod.producto);
    }

    if (totalUnits < 3 || totalUnits > 40) {
      return { result: 'error', error: 'El pack sorpresa debe tener entre 3 y 40 unidades.' };
    }

    const firmaNueva = JSON.stringify(itemsLimpios);
    const packsExistentes = leerPacksActivos_(ss);
    for (let i = 0; i < packsExistentes.length; i++) {
      const ex = packsExistentes[i];
      const normEx = {};
      Object.keys(ex.items || {}).sort().forEach(function (k) {
        normEx[k] = Number(ex.items[k]) || 0;
      });
      if (JSON.stringify(normEx) === firmaNueva) {
        return {
          result: 'success',
          reutilizado: true,
          pack: ex,
          packs: packsExistentes,
          alertaPocosPacks: packsExistentes.length < 5,
        };
      }
    }

    const hojaPacks = obtenerOCrearHojaPacks_(ss);
    const colsPk = mapearColumnasPrecios_(hojaPacks);
    const tz = ss.getSpreadsheetTimeZone();
    const fechaTag = Utilities.formatDate(new Date(), tz, 'yyyyMMdd');
    const sufijo = Math.floor(1000 + Math.random() * 9000);
    const codigo = 'pack_random_' + fechaTag + '_' + sufijo;
    const descripcion = 'Armado por ruleta: ' + partesDesc.join(' + ') + '.';
    const itemsText = partesStr.join(', ');

    // Mantener como máximo MAX_PACKS_RANDOM_ACTIVOS packs random activos desactivando los más antiguos si excede
    if (hojaPacks.getLastRow() >= 2 && colsPk.codigo && colsPk.activo) {
      const valsPk = hojaPacks.getRange(2, 1, hojaPacks.getLastRow() - 1, Math.max(1, hojaPacks.getLastColumn())).getValues();
      const filasRandomActivas = [];
      for (let i = 0; i < valsPk.length; i++) {
        const cPk = String(valsPk[i][colsPk.codigo - 1] || '').trim();
        const aPk = esVerdadero_(valsPk[i][colsPk.activo - 1], true);
        if (cPk.indexOf('pack_random_') === 0 && aPk) {
          filasRandomActivas.push(i + 2);
        }
      }
      while (filasRandomActivas.length >= MAX_PACKS_RANDOM_ACTIVOS) {
        const filaVieja = filasRandomActivas.shift();
        hojaPacks.getRange(filaVieja, colsPk.activo).setValue('NO');
      }
    }

    const nuevaFila = new Array(Math.max(7, hojaPacks.getLastColumn())).fill('');
    if (colsPk.codigo) nuevaFila[colsPk.codigo - 1] = codigo;
    if (colsPk.titulo) nuevaFila[colsPk.titulo - 1] = titulo + ' (x' + totalUnits + ')';
    if (colsPk.etiqueta) nuevaFila[colsPk.etiqueta - 1] = 'Pack Sorpresa 🎲';
    if (colsPk.descripcion) nuevaFila[colsPk.descripcion - 1] = descripcion;
    if (colsPk.items) nuevaFila[colsPk.items - 1] = itemsText;
    if (colsPk.precio_fijo) nuevaFila[colsPk.precio_fijo - 1] = '';
    if (colsPk.activo) nuevaFila[colsPk.activo - 1] = 'SI';

    hojaPacks.appendRow(nuevaFila);
    const packsActualizados = leerPacksActivos_(ss);
    const packCreado = packsActualizados.filter(function (pk) { return pk.codigo === codigo; })[0] || {
      codigo: codigo,
      titulo: titulo + ' (x' + totalUnits + ')',
      etiqueta: 'Pack Sorpresa 🎲',
      descripcion: descripcion,
      items: itemsLimpios,
      precioFijo: null,
    };

    invalidarCacheCatalogo_();
    return {
      result: 'success',
      reutilizado: false,
      pack: packCreado,
      packs: packsActualizados,
      alertaPocosPacks: packsActualizados.length < 5,
    };
  } finally {
    lock.releaseLock();
  }
}

function subirFotoCliente_(datos) {
  if (datos.website && String(datos.website).trim() !== '') {
    return { result: 'error', error: 'Solicitud inválida.' };
  }
  const nombre = String(datos.nombre || '').trim().slice(0, 60);
  const mascota = String(datos.mascota || '').trim().slice(0, 50);
  const comentario = String(datos.comentario || '').trim().slice(0, 180);
  const base64 = String(datos.base64 || '').trim();
  const mimeType = String(datos.mimeType || 'image/jpeg').trim().toLowerCase();

  if (!nombre || !base64) {
    return { result: 'error', error: 'Completá tu nombre y elegí una foto o video de tu mascota.' };
  }
  const cacheFc = CacheService.getScriptCache();
  const normNomFc = nombre.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 32) || 'anon';
  const fcUserKey = 'vg_fc_rl_' + normNomFc;
  const fcGlobalKey = 'vg_fc_rl_global';
  const fcUserCnt = Number(cacheFc.get(fcUserKey) || '0');
  const fcGlobalCnt = Number(cacheFc.get(fcGlobalKey) || '0');
  if (fcUserCnt >= 3) {
    return { result: 'error', error: 'Ya subiste varias fotos recientemente. Esperá 15 minutos.' };
  }
  if (fcGlobalCnt >= 15) {
    return { result: 'error', error: 'Demasiadas subidas en este momento. Probá más tarde.' };
  }
  cacheFc.put(fcUserKey, String(fcUserCnt + 1), 900);
  cacheFc.put(fcGlobalKey, String(fcGlobalCnt + 1), 3600);
  const extMap = {
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'video/mp4': '.mp4',
    'video/webm': '.webm',
    'video/quicktime': '.mov',
    'video/x-m4v': '.mp4',
    'video/m4v': '.mp4',
    'video/3gpp': '.mp4',
  };
  const ext = extMap[mimeType];
  if (!ext) {
    return { result: 'error', error: 'Formato no válido. Usá foto (JPG, PNG, WEBP) o video corto (MP4, WEBM, MOV).' };
  }
  const esVideo = mimeType.indexOf('video/') === 0;
  const maxBytes = esVideo ? (6 * 1024 * 1024) : (2.5 * 1024 * 1024);

  const bytes = Utilities.base64Decode(base64);
  if (bytes.length > maxBytes) {
    return {
      result: 'error',
      error: esVideo
        ? 'El video supera el máximo de 6 MB. Probá con un clip más corto.'
        : 'La foto supera el máximo de 2,5 MB.',
    };
  }

  const ss = abrirSpreadsheet_();
  const tz = ss.getSpreadsheetTimeZone();
  const fechaIso = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm');
  const idFoto = 'FC-' + Utilities.formatDate(new Date(), tz, 'yyyyMMdd-HHmmss') + '-' + Math.floor(100 + Math.random() * 900);

  const carpeta = obtenerOCrearCarpetaFotosClientes_();
  const blob = Utilities.newBlob(bytes, mimeType, idFoto + ext);
  const archivo = carpeta.createFile(blob);
  archivo.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  const urlFoto = esVideo
    ? ('https://drive.google.com/file/d/' + archivo.getId() + '/preview')
    : ('https://lh3.googleusercontent.com/d/' + archivo.getId());

  const hoja = obtenerOCrearHojaFotosClientes_(ss);
  hoja.appendRow([idFoto, fechaIso, nombre, mascota, comentario, urlFoto, 'NO']);
  invalidarCacheCatalogo_();

  return {
    result: 'success',
    id: idFoto,
    tipo: esVideo ? 'video' : 'foto',
    mensaje: esVideo
      ? '¡Gracias! Recibimos tu video; se publicará apenas Vicky lo apruebe.'
      : '¡Gracias! Recibimos tu foto; se publicará apenas Vicky la apruebe.',
  };
}

function adminModerarFotoCliente_(datos) {
  const auth = validarAdminToken_(datos.adminToken);
  if (!auth.ok) return { result: 'error', error: auth.error };

  const idFoto = String(datos.id || '').trim();
  const aprobar = datos.aprobada === true || String(datos.aprobada || '').toUpperCase() === 'SI';
  if (!idFoto) return { result: 'error', error: 'Falta el id de la foto.' };

  const ss = abrirSpreadsheet_();
  const hoja = obtenerOCrearHojaFotosClientes_(ss);
  const cols = mapearColumnasPrecios_(hoja);
  if (cols.id && cols.aprobada && hoja.getLastRow() >= 2) {
    const vals = hoja.getRange(2, cols.id, hoja.getLastRow() - 1, 1).getValues();
    for (let i = 0; i < vals.length; i++) {
      if (String(vals[i][0] || '').trim() === idFoto) {
        hoja.getRange(i + 2, cols.aprobada).setValue(aprobar ? 'SI' : 'NO');
        invalidarCacheCatalogo_();
        return { result: 'success', id: idFoto, aprobada: aprobar };
      }
    }
  }
  return { result: 'error', error: 'No se encontró la foto indicada.' };
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({ result: 'error', error: 'Solicitud sin cuerpo JSON.' });
    }
    const datos = JSON.parse(e.postData.contents);
    const action = String(datos.action || '').trim();
    if (action === 'admin_sync') {
      return jsonResponse_(adminSyncCatalogo_(datos));
    }
    if (action === 'admin_pull') {
      return jsonResponse_(adminPullDatos_(datos));
    }
    if (action === 'admin_sync_excel') {
      return jsonResponse_(adminSincronizarExcel_(datos));
    }
    if (action === 'admin_order_status') {
      return jsonResponse_(adminActualizarEstadoPedido_(datos));
    }
    if (action === 'admin_upload_image') {
      return jsonResponse_(adminSubirFotoDrive_(datos));
    }
    if (action === 'admin_save_product') {
      return jsonResponse_(adminGuardarProducto_(datos));
    }
    if (action === 'admin_save_pack') {
      return jsonResponse_(adminGuardarPack_(datos));
    }
    if (action === 'guardar_pack_random') {
      return jsonResponse_(guardarPackRandom_(datos));
    }
    if (action === 'subir_foto_cliente') {
      return jsonResponse_(subirFotoCliente_(datos));
    }
    if (action === 'admin_moderar_foto_cliente') {
      return jsonResponse_(adminModerarFotoCliente_(datos));
    }
    if (action === 'registrar_premio_ruleta') {
      return jsonResponse_(registrarPremioRuleta_(datos));
    }
    const res = guardarPedido(datos);
    return jsonResponse_(res);
  } catch (err) {
    return jsonResponse_({ result: 'error', error: err.message || String(err) });
  }
}

function doGet() {
  try {
    let cache = null;
    try {
      if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
        cache = CacheService.getScriptCache();
        const cachedJson = cache ? cache.get(CATALOGO_CACHE_KEY) : null;
        if (cachedJson) {
          return ContentService
            .createTextOutput(cachedJson)
            .setMimeType(ContentService.MimeType.JSON);
        }
      }
    } catch (_) {
      cache = null;
    }

    const ss = abrirSpreadsheet_();
    const detalle = leerPreciosDetalle_(ss);
    const packs = leerPacksActivos_(ss);
    const fotosClientes = leerFotosClientesAprobadas_(ss);
    const cfg = leerConfigTienda_(ss);
    const escalasDescuento = leerEscalasDescuento_(ss);
    const jsonStr = JSON.stringify({
      status: 'ok',
      mensaje: 'API Vicky GurumiS & Trapillo activa. Usar POST para registrar pedidos.',
      spreadsheetId: SPREADSHEET_ID,
      hoja: FALLBACK_SHEET_NAME,
      gid: TARGET_SHEET_GID,
      driveFolder: DRIVE_DB_FOLDER_NAME,
      catalogo: detalle.catalogo,
      packs: packs,
      alertaPocosPacks: packs.length < 5,
      fotosClientes: fotosClientes,
      configTienda: {
        demoraDiasHabiles: cfg.demoraDiasHabiles,
        mensajeDemora: cfg.mensajeDemora,
        videoComunidadUrl: cfg.videoComunidadUrl,
        escalasDescuento: escalasDescuento,
      },
      precios: detalle.objeto,
    });

    if (cache && jsonStr.length < 95000) {
      try {
        cache.put(CATALOGO_CACHE_KEY, jsonStr, CATALOGO_CACHE_TTL_SEC);
      } catch (_) {
        // Ignorar si supera cuota de caché
      }
    }

    return ContentService
      .createTextOutput(jsonStr)
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return jsonResponse_({ status: 'error', error: err.message || String(err) });
  }
}

/* ==========================================================================
   Ruleta de Premio — registrar resultado post-giro y enviar Mail #1 único
   Recibe: pedidoId, premioLabel, premioTipo, codigoCupon, totalEstimado,
           cliente, contacto, email, descuentoAplicado (monto en $)
   Hace:
     1. Busca el pedido completo en BaseDatos_Log y Pedidos Clientes por pedidoId
     2. Escribe el premio en la columna "Premio Ruleta" de Pedidos Clientes
     3. Envía el Mail #1 ÚNICO al cliente y a la tienda con el detalle completo del
        pedido + el premio de la ruleta + importe final a transferir
     4. Marca emailPedidoEnviado=true y "Pedido + Ruleta" en Notificaciones
   ========================================================================== */
function registrarPremioRuleta_(datos) {
  const pedidoId     = String(datos.pedidoId     || '').trim();
  const premioLabel  = String(datos.premioLabel  || '').trim().slice(0, 80);
  const premioTipo   = String(datos.premioTipo   || '').trim().slice(0, 30);
  const codigoCupon  = String(datos.codigoCupon  || '').trim().slice(0, 40);

  if (!pedidoId || !premioLabel) {
    return { result: 'error', error: 'Faltan pedidoId o premioLabel.' };
  }

  const lock = LockService.getScriptLock();
  if (lock && typeof lock.waitLock === 'function') {
    lock.waitLock(15000);
  }

  try {
    const ss = abrirSpreadsheet_();
    const cfg = leerConfigTienda_(ss);
    const logSheet = ss.getSheetByName(DB_LOG_SHEET_NAME);
    let filaLog = -1;
    let filaEncontrada = -1;
    let registroFull = null;

    if (logSheet && logSheet.getLastRow() >= 2) {
      const logLastCol = Math.max(11, logSheet.getLastColumn());
      const logVals = logSheet.getRange(2, 1, logSheet.getLastRow() - 1, logLastCol).getValues();
      for (let i = logVals.length - 1; i >= 0; i--) {
        if (String(logVals[i][0] || '').trim() === pedidoId) {
          filaLog = i + 2;
          filaEncontrada = Number(logVals[i][8]) || -1;
          try {
            const parsed = JSON.parse(String(logVals[i][10] || '{}'));
            if (parsed && typeof parsed === 'object') {
              registroFull = parsed;
            }
          } catch (_) {}
          break;
        }
      }
    }

    // Seguridad: impedir uso como open email relay con pedidoId inexistente o ajeno
    if (!registroFull || filaLog < 2) {
      return { result: 'error', error: 'Pedido no encontrado.' };
    }

    const hojaPed = ss.getSheetByName(FALLBACK_SHEET_NAME);
    let yaEnviadoNotif = false;
    let colPremio = -1;
    if (hojaPed && hojaPed.getLastRow() >= 8) {
      const headerRow = hojaPed.getRange(7, 1, 1, hojaPed.getLastColumn()).getValues()[0];
      for (let c = 0; c < headerRow.length; c++) {
        if (String(headerRow[c] || '').trim().toLowerCase() === 'premio ruleta') {
          colPremio = c + 1;
          break;
        }
      }
      if (colPremio === -1) {
        colPremio = hojaPed.getLastColumn() + 1;
        hojaPed.getRange(7, colPremio).setValue('Premio Ruleta');
      }
      if (filaEncontrada >= 8) {
        const notifAct = String(hojaPed.getRange(filaEncontrada, 18).getValue() || '').trim();
        if (notifAct.indexOf('Pedido') !== -1) {
          yaEnviadoNotif = true;
        }
      }
    }

    // Verificar duplicado ANTES de modificar la planilla
    if ((registroFull.emailPedidoEnviado === true) || Boolean(registroFull.premioRuleta && registroFull.premioRuleta.premioLabel) || yaEnviadoNotif) {
      return { result: 'success', yaEnviado: true, emailClienteEnviado: true, emailTiendaEnviado: true, sheetActualizado: false };
    }

    // Validar premio y recalcular descuento exclusivamente en servidor según el total real guardado
    const totalServer = Math.max(0, Number(registroFull.totalEstimado) || 0);
    const esMayoristaAlto = totalServer >= 25000 && String(registroFull.tipoCombo || '').indexOf('% OFF') !== -1;
    let descuentoValidado = 0;
    let tipoValido = true;
    if (premioTipo === 'off5_hoy') {
      if (esMayoristaAlto) tipoValido = false;
      else descuentoValidado = Math.min(Math.round(totalServer * 0.05), totalServer < 8000 ? 400 : 1500);
    } else if (premioTipo === 'off7_hoy') {
      if (totalServer < 8000 || esMayoristaAlto) tipoValido = false;
      else descuentoValidado = Math.min(Math.round(totalServer * 0.07), 2000);
    } else if (premioTipo === 'off10_hoy') {
      if (totalServer < 25000 || esMayoristaAlto) tipoValido = false;
      else descuentoValidado = Math.min(Math.round(totalServer * 0.10), 2500);
    } else if (premioTipo === 'toyP') {
      if (totalServer < 25000) tipoValido = false;
      else descuentoValidado = 0;
    } else if (premioTipo === 'cup5' || premioTipo === 'cup8' || premioTipo === 'cup10ref' || premioTipo === 'nada') {
      descuentoValidado = 0;
    } else {
      tipoValido = false;
    }
    if (!tipoValido) {
      return { result: 'error', error: 'Premio inválido para este pedido.' };
    }

    const premioInfo = {
      premioLabel: premioLabel,
      premioTipo: premioTipo,
      codigoCupon: codigoCupon,
      descuentoAplicado: descuentoValidado,
    };

    if (hojaPed && filaEncontrada >= 8) {
      if (colPremio > 0) {
        const premioTexto = premioLabel + (codigoCupon ? (' | Código: ' + codigoCupon) : '');
        hojaPed.getRange(filaEncontrada, colPremio).setValue(premioTexto);
      }
      if (descuentoValidado > 0) {
        const totalConRuleta = Math.max(0, totalServer - descuentoValidado);
        hojaPed.getRange(filaEncontrada, 14).setValue(totalConRuleta);
        registroFull.totalFinal = totalConRuleta;
      }
    }

    registroFull.premioRuleta = premioInfo;
    const emailRes = enviarEmailsPedido_(registroFull, registroFull.items || [], cfg, premioInfo);
    const algunMailEnviado = Boolean(emailRes && (emailRes.clienteEnviado || emailRes.tiendaEnviado));
    if (algunMailEnviado) {
      registroFull.emailPedidoEnviado = true;
    }

    if (filaLog >= 2 && logSheet) {
      try {
        logSheet.getRange(filaLog, 11).setValue(JSON.stringify(registroFull));
      } catch (_) {}
    }
    if (algunMailEnviado && hojaPed && filaEncontrada >= 8) {
      try {
        const notifPrev = String(hojaPed.getRange(filaEncontrada, 18).getValue() || '').trim();
        const extraTokens = notifPrev && notifPrev !== 'Esperando ruleta' && notifPrev !== 'Pendiente'
          ? notifPrev.split(' · ').filter(function (t) { return t && t !== 'Esperando ruleta' && t !== 'Pendiente'; })
          : [];
        const newTokens = ['Pedido + Ruleta'].concat(extraTokens);
        hojaPed.getRange(filaEncontrada, 18).setValue(newTokens.join(' · '));
      } catch (_) {}
    }

    return {
      result: 'success',
      descuentoAplicado: descuentoValidado,
      emailClienteEnviado: Boolean(emailRes && emailRes.clienteEnviado),
      emailTiendaEnviado: Boolean(emailRes && emailRes.tiendaEnviado),
      sheetActualizado: true,
    };
  } finally {
    if (lock && typeof lock.releaseLock === 'function') {
      try { lock.releaseLock(); } catch (_) {}
    }
  }
}
