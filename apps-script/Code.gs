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
    const cantP = Number(datos.cantP) || 0;
    const cantM = Number(datos.cantM) || 0;
    const cantG = Number(datos.cantG) || 0;
    const cantGG = Number(datos.cantGG) || 0;
    const adicionalesTexto = String(datos.adicionalesTexto || 'Ninguno').trim();
    const montoAdicional = Number(datos.montoAdicional) || 0;
    const totalEstimado = Number(datos.totalEstimado) || 0;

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
      ['codigo', 'producto', 'precio_base', 'precio_15_off', 'precio_30_off', 'foto_url'],
      ['P', 'Juguete Pequeño', 2700, 2300, 1900, ''],
      ['M', 'Juguete Mediano', 3700, 3150, 2600, ''],
      ['G', 'Juguete Grande', 6700, 5700, 4700, ''],
      ['GG', 'Juguete Gigante', 8400, 7150, 5900, ''],
      ['pelotaChica', 'Pelota Chica / Mediana', 2200, '', '', ''],
      ['pelotaGrande', 'Pelota Grande XL', 3600, '', '', ''],
    ];
    hoja.getRange(1, 1, filasIniciales.length, 6).setValues(filasIniciales);
    hoja.setFrozenRows(1);
  }
  return hoja;
}

function leerPreciosObjeto_(ss) {
  const hoja = obtenerOCrearHojaPrecios_(ss);
  const lastRow = hoja.getLastRow();
  const resultado = {};
  if (lastRow < 2) return resultado;

  const valores = hoja.getRange(2, 1, lastRow - 1, 6).getValues();
  for (let i = 0; i < valores.length; i++) {
    const codigo = String(valores[i][0] || '').trim();
    if (!codigo) continue;

    const base = Number(valores[i][2]) || 0;
    const raw15 = Number(valores[i][3]) || 0;
    const raw30 = Number(valores[i][4]) || 0;
    const fotoUrl = String(valores[i][5] || '').trim();

    if (codigo === 'pelotaChica' || codigo === 'pelotaGrande') {
      if (base > 0 || fotoUrl) {
        resultado[codigo] = { base: base, fotoUrl: fotoUrl };
      }
    } else if (base > 0) {
      resultado[codigo] = {
        base: base,
        off15: raw15 > 0 ? raw15 : Math.round((base * 0.85) / 50) * 50,
        off30: raw30 > 0 ? raw30 : Math.round((base * 0.70) / 50) * 50,
        fotoUrl: fotoUrl,
      };
    }
  }
  return resultado;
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
