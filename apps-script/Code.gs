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

const DRIVE_DB_FOLDER_NAME = 'VickyGurumiS_BaseDatos';
const DRIVE_DB_JSON_NAME = 'base_datos_pedidos.json';
const DRIVE_DB_CSV_NAME = 'base_datos_pedidos.csv';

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
    const contacto = String(datos.contacto || 'Sin Contacto').trim();
    const tipoCombo = String(datos.tipoCombo || (origen === 'vicky_gurumis' ? 'Vicky GurumiS' : 'Mezcla Libre')).trim();
    const cantP = Math.max(0, Math.floor(Number(datos.cantP) || 0));
    const cantM = Math.max(0, Math.floor(Number(datos.cantM) || 0));
    const cantG = Math.max(0, Math.floor(Number(datos.cantG) || 0));
    const cantGG = Math.max(0, Math.floor(Number(datos.cantGG) || 0));
    const cantPelotaChica = Math.max(0, Math.floor(Number(datos.cantPelotaChica) || 0));
    const cantPelotaGrande = Math.max(0, Math.floor(Number(datos.cantPelotaGrande) || 0));
    const adicionalesTexto = String(datos.adicionalesTexto || 'Ninguno').trim();
    const montoAdicional = Number(datos.montoAdicional) || 0;
    const totalEstimado = Number(datos.totalEstimado) || 0;

    const MAX_PER_ITEM = 50;
    const MAX_TOTAL_ORDER = 100;
    const cantidadesPorCodigo = {
      P: cantP,
      M: cantM,
      G: cantG,
      GG: cantGG,
      pelotaChica: cantPelotaChica,
      pelotaGrande: cantPelotaGrande,
    };

    let detallePrecios = null;
    let cache = null;
    let rateKey = '';
    let rateCount = 0;

    if (origen !== 'vicky_gurumis') {
      if (cliente.length < 3 || !(/[a-zA-ZáéíóúÁÉÍÓÚñÑ]{2,}/.test(cliente))) {
        return { result: 'error', error: 'Ingresá un nombre o tienda válido (mínimo 3 caracteres).' };
      }

      const digitosContacto = contacto.replace(/\D/g, '');
      const esEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contacto);
      const esTelefono = digitosContacto.length >= 8 && digitosContacto.length <= 15;
      if (!esEmail && !esTelefono) {
        return { result: 'error', error: 'Ingresá un WhatsApp (8 a 15 dígitos) o un email válido.' };
      }

      const totalItems = cantP + cantM + cantG + cantGG + cantPelotaChica + cantPelotaGrande;
      if (totalItems < 1) {
        return { result: 'error', error: 'Seleccioná al menos 1 producto para enviar el pedido.' };
      }

      const codigos = ['P', 'M', 'G', 'GG', 'pelotaChica', 'pelotaGrande'];
      for (let i = 0; i < codigos.length; i++) {
        if (cantidadesPorCodigo[codigos[i]] > MAX_PER_ITEM) {
          return {
            result: 'error',
            error: 'El máximo por producto en pedidos web es de ' + MAX_PER_ITEM + ' unidades. Para más cantidad escribinos por WhatsApp.',
          };
        }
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
      for (let i = 0; i < codigos.length; i++) {
        const cod = codigos[i];
        const cant = cantidadesPorCodigo[cod];
        if (cant <= 0) continue;
        const item = detallePrecios.mapa[cod];
        if (!item) continue;
        if (!item.activo) {
          return {
            result: 'error',
            error: item.nombre + ' no está disponible en este momento.',
            precios: detallePrecios.objeto,
          };
        }
        if (item.stock !== null && cant > item.stock) {
          return {
            result: 'error',
            error: 'Stock insuficiente para ' + item.nombre + ' (disponible: ' + item.stock + ' u.).',
            precios: detallePrecios.objeto,
          };
        }
      }
    }

    let hojaDestino = null;
    let filaDestino = null;

    if (origen === 'vicky_gurumis') {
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

      // Buscar la primera fila vacía en la columna C (Cliente), desde la fila 8
      const colC = hojaDestino.getRange('C8:C200').getValues();
      for (let i = 0; i < colC.length; i++) {
        if (colC[i][0] === '' || colC[i][0] === null) {
          filaDestino = 8 + i;
          break;
        }
      }
      if (filaDestino === null) {
        filaDestino = Math.max(201, hojaDestino.getLastRow() + 1);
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

      // Copiar fórmulas de totales (L, M, N) cuando la fila excede la plantilla inicial (20)
      if (filaDestino > 20) {
        hojaDestino.getRange('L8:N8').copyTo(hojaDestino.getRange(filaDestino, 12, 1, 3));
      }

      // Estado inicial en columna O
      hojaDestino.getRange(filaDestino, 15).setValue('Pendiente');

      // Descontar stock en Precios Web para productos con control numérico
      if (detallePrecios && detallePrecios.colStock > 0) {
        const codigosDesc = ['P', 'M', 'G', 'GG', 'pelotaChica', 'pelotaGrande'];
        for (let i = 0; i < codigosDesc.length; i++) {
          const cod = codigosDesc[i];
          const ped = cantidadesPorCodigo[cod];
          const item = detallePrecios.mapa[cod];
          if (ped > 0 && item && item.stock !== null) {
            const nuevoStock = Math.max(0, item.stock - ped);
            detallePrecios.hoja.getRange(item.row, detallePrecios.colStock).setValue(nuevoStock);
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
      contacto: contacto,
      tipoCombo: tipoCombo,
      cantP: cantP,
      cantM: cantM,
      cantG: cantG,
      cantGG: cantGG,
      adicionalesTexto: adicionalesTexto,
      montoAdicional: montoAdicional,
      totalEstimado: totalEstimado,
      hojaDestino: hojaDestino.getName(),
      filaDestino: filaDestino,
      estado: 'Pendiente',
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

    return {
      result: 'success',
      pedidoId: pedidoId,
      fila: filaDestino,
      hoja: hojaDestino.getName(),
      gid: hojaDestino.getSheetId(),
      driveOk: Boolean(driveInfo && !driveInfo.error),
      driveFolder: driveInfo && driveInfo.folderName ? driveInfo.folderName : DRIVE_DB_FOLDER_NAME,
      driveError: driveInfo && driveInfo.error ? driveInfo.error : null,
      precios: origen !== 'vicky_gurumis' ? leerPreciosObjeto_(ss) : null,
    };
  } finally {
    lock.releaseLock();
  }
}

function obtenerOCrearHojaPrecios_(ss) {
  let hoja = ss.getSheetByName(PRECIOS_SHEET_NAME);
  if (!hoja) {
    hoja = ss.insertSheet(PRECIOS_SHEET_NAME);
    const filasIniciales = [
      ['codigo', 'producto', 'precio_base', 'precio_15_off', 'precio_30_off', 'stock', 'foto_url', 'activo'],
      ['P', 'Juguete Pequeño', 2700, 2300, 1900, 20, '', 'SI'],
      ['M', 'Juguete Mediano', 3700, 3150, 2600, 20, '', 'SI'],
      ['G', 'Juguete Grande', 6700, 5700, 4700, 20, '', 'SI'],
      ['GG', 'Juguete Gigante', 8400, 7150, 5900, 20, '', 'SI'],
      ['pelotaChica', 'Pelota Chica / Mediana', 2200, '', '', 20, '', 'SI'],
      ['pelotaGrande', 'Pelota Grande XL', 3600, '', '', 20, '', 'SI'],
    ];
    hoja.getRange(1, 1, filasIniciales.length, 8).setValues(filasIniciales);
    hoja.setFrozenRows(1);
    return hoja;
  }

  const lastCol = Math.max(1, hoja.getLastColumn());
  const headers = hoja.getRange(1, 1, 1, lastCol).getValues()[0].map((h) => String(h || '').trim().toLowerCase());
  const faltantes = [];
  if (headers.indexOf('stock') === -1) faltantes.push('stock');
  if (headers.indexOf('activo') === -1) faltantes.push('activo');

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

function leerPreciosDetalle_(ss) {
  const hoja = obtenerOCrearHojaPrecios_(ss);
  const cols = mapearColumnasPrecios_(hoja);
  const lastRow = hoja.getLastRow();
  const lastCol = Math.max(1, hoja.getLastColumn());
  const objeto = {};
  const mapa = {};
  const colStock = cols.stock || 0;

  if (lastRow < 2) {
    return { hoja: hoja, colStock: colStock, objeto: objeto, mapa: mapa };
  }

  const valores = hoja.getRange(2, 1, lastRow - 1, lastCol).getValues();
  for (let i = 0; i < valores.length; i++) {
    const row = valores[i];
    const codigo = cols.codigo ? String(row[cols.codigo - 1] || '').trim() : '';
    if (!codigo) continue;

    const nombre = cols.producto ? (String(row[cols.producto - 1] || '').trim() || codigo) : codigo;
    const base = cols.precio_base ? (Number(row[cols.precio_base - 1]) || 0) : 0;
    const raw15 = cols.precio_15_off ? (Number(row[cols.precio_15_off - 1]) || 0) : 0;
    const raw30 = cols.precio_30_off ? (Number(row[cols.precio_30_off - 1]) || 0) : 0;
    const rawFoto = cols.foto_url ? String(row[cols.foto_url - 1] || '').trim() : '';
    const rawStockCell = cols.stock ? row[cols.stock - 1] : '';
    const hasStock = rawStockCell !== '' && rawStockCell !== null && !isNaN(Number(rawStockCell));
    const stock = hasStock ? Math.max(0, Math.floor(Number(rawStockCell))) : null;
    const rawActivo = cols.activo ? String(row[cols.activo - 1] || 'SI').trim().toUpperCase() : 'SI';
    const activo = rawActivo !== 'NO' && rawActivo !== 'FALSE' && rawActivo !== '0' && rawActivo !== 'INACTIVO';

    let entry = null;
    if (codigo === 'pelotaChica' || codigo === 'pelotaGrande') {
      entry = {
        base: base,
        stock: stock,
        fotoUrl: rawFoto,
        activo: activo,
      };
    } else if (base > 0) {
      entry = {
        base: base,
        off15: raw15 > 0 ? raw15 : Math.round((base * 0.85) / 50) * 50,
        off30: raw30 > 0 ? raw30 : Math.round((base * 0.70) / 50) * 50,
        stock: stock,
        fotoUrl: rawFoto,
        activo: activo,
      };
    }

    if (entry) {
      objeto[codigo] = entry;
      mapa[codigo] = {
        row: i + 2,
        nombre: nombre,
        stock: stock,
        activo: activo,
      };
    }
  }

  return { hoja: hoja, colStock: colStock, objeto: objeto, mapa: mapa };
}

function leerPreciosObjeto_(ss) {
  return leerPreciosDetalle_(ss).objeto;
}

function probarConexionYCrearDB() {
  const ss = abrirSpreadsheet_();
  const hoja = obtenerHojaMayorista_(ss);
  obtenerOCrearHojaPrecios_(ss);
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

  const resumen = {
    ok: true,
    spreadsheet: ss.getName(),
    hojaMayorista: hoja.getName(),
    gid: hoja.getSheetId(),
    hojaPrecios: PRECIOS_SHEET_NAME,
    driveFolder: carpeta.getName(),
    driveUrl: carpeta.getUrl(),
  };
  Logger.log(JSON.stringify(resumen, null, 2));
  return resumen;
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({ result: 'error', error: 'Solicitud sin cuerpo JSON.' });
    }
    const datos = JSON.parse(e.postData.contents);
    const res = guardarPedido(datos);
    return jsonResponse_(res);
  } catch (err) {
    return jsonResponse_({ result: 'error', error: err.message || String(err) });
  }
}

function doGet() {
  try {
    const ss = abrirSpreadsheet_();
    const sheet = obtenerHojaMayorista_(ss);
    const carpeta = obtenerOCrearCarpetaDrive_();
    const precios = leerPreciosObjeto_(ss);
    return jsonResponse_({
      status: 'ok',
      mensaje: 'API Vicky GurumiS & Trapillo activa. Usar POST para registrar pedidos.',
      spreadsheetId: SPREADSHEET_ID,
      hoja: sheet.getName(),
      gid: sheet.getSheetId(),
      driveFolder: carpeta.getName(),
      precios: precios,
    });
  } catch (err) {
    return jsonResponse_({ status: 'error', error: err.message || String(err) });
  }
}
