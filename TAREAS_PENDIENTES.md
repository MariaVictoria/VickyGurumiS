# VickyGurumiS — Plan de Tareas Pendientes
Actualizado: 2026-12-08

---

## 🔴 PRIORIDAD ALTA — Bugs / Errores visibles en producción

### T1. Imágenes no se muestran — las tarjetas muestran el ícono genérico 🐾
**Problema:** Todos los productos muestran el SVG ilustrativo en lugar de fotos reales.
**Causa:** La columna `foto_url` en la hoja "Precios Web" del Google Sheet tiene el número del precio (ej: `3600`) en lugar de una URL válida de imagen.
**Solución:** Para cada producto, entrar al panel Admin → botón "📷 Editar / Foto" → subir la foto desde el celular o PC. El sistema la comprime, la sube a Google Drive y actualiza la URL automáticamente en el Sheet.
**Archivos afectados:** Google Sheet (hoja "Precios Web"), columna `foto_url`

---

### T2. El hint de mayorista en las tarjetas solo muestra 2 tramos
**Problema (ver imagen):** Las tarjetas muestran "3+: $3.500 · 20+: $2.600" — solo el primer y el último tramo.
**Lo correcto:** Mostrar los tramos intermedios más relevantes para que el cliente entienda la progresión (ej: "3+: $X · 10+: $X · 20+: $X").
**Dónde corregir:** `assets/js/app.js` → función `renderCatalogo()`, variable `wholesaleText`

---

### T3. Logo con borde/círculo rosado en navbar y footer
**Problema (ver imagen):** El logo aparece encerrado en un círculo con borde rosado en el navbar de `index.html` y en el footer. El logo original no tiene ese marco.
**Dónde corregir:**
- `assets/css/mascotas.css` → clase `.brand-avatar` → quitar `border` y cambiar `background` a `transparent`
- `assets/css/mascotas.css` → clase `.footer-logo` → quitar `border`

---

### T4. Navbar diferente entre index.html y home.html — unificar
**Problema (ver imagen):** `index.html` tiene navbar sticky moderno con logo pequeño. `home.html` tiene navbar con logo gigante centrado (170px), fondo degradé rosado, sin sticky — completamente distinto.
**Lo correcto:** Un solo navbar idéntico en ambas páginas.
**Dónde corregir:**
- `home.html` → reemplazar el `<nav class="navbar">` por el mismo `<header class="store-header">` de `index.html`
- `style.css` → los estilos `.navbar` y `.logo-img` quedan sin uso y se pueden eliminar

---

### T5. Footer diferente entre index.html y home.html — unificar
**Problema:** Mismo problema que T4 pero en el footer. Cada página tiene un footer con estructura y estilos distintos.
**Lo correcto:** Un solo footer idéntico en ambas páginas.
**Dónde corregir:** `home.html` → reemplazar el `<footer id="contacto">` por el mismo `<footer class="store-footer">` de `index.html`

---

### T6. Espacio vacío debajo del footer
**Problema (ver imagen):** Gran espacio vacío debajo del footer en `index.html`.
**Causa:** `body { padding-bottom: 104px; }` en `mascotas.css` reserva espacio para la barra flotante del carrito. Cuando el carrito está oculto ese padding queda como hueco visual.
**Dónde corregir:** `assets/css/mascotas.css` → ajustar padding-bottom o moverlo solo cuando `.cart-bar` está visible.

---

### T7. Renombrar categoría "Elegí por tamaño"
**Problema:** El título de la sección del catálogo dice "Elegí por tamaño".
**Lo correcto:** Cambiarlo a "Elegí el que más te gusta a vos y a tu mascota"
**Dónde corregir:** Columna `categoria` en la hoja "Precios Web" del Google Sheet. No tocar código.

---

### T8. Unificar todas las categorías y ordenar alfabéticamente
**Problema:** Hay dos secciones separadas: "Elegí por tamaño" y "Pelotas de Trapillo". Las pelotas quedan aparte.
**Lo correcto:** Todos los productos en una sola sección sin dividir, ordenados alfabéticamente por nombre.
**Dónde corregir:**
- Google Sheet → columna `categoria`: poner el mismo valor para todos los productos
- `assets/js/app.js` → función `renderCatalogo()`: ordenar por nombre antes de renderizar en lugar de agrupar por categoría

---

### T9. Typo "Premiun" → "Premium" en home.html
**Problema:** La palabra "Premiun" está mal escrita y aparece dos veces en `home.html`.
**Dónde corregir:** `home.html`
- `<h2>Hilados de Algodón Premiun peinado</h2>` → "Premium"
- `<p>Algodón liso Premiun peinado ideal para ajuar de bebé y Amigurumis</p>` → "Premium"

---

## 🟡 PRIORIDAD MEDIA — Funcionalidades nuevas

### T10. Filtros de ordenamiento del catálogo
**Nueva funcionalidad:** Barra de filtros/ordenamiento sobre el catálogo con estas opciones:
- **Novedades** (últimos subidos — requiere columna `fecha_alta` en el Sheet)
- **Más vendidos** (requiere columna `vendidos` o contador en el Sheet)
- **Orden alfabético** A→Z
- **Mayor precio**
- **Menor precio**

**Dónde implementar:**
- Google Sheet "Precios Web" → agregar columnas `fecha_alta` y `vendidos`
- `index.html` → barra de filtros sobre `#catalogoDinamico`
- `assets/js/app.js` → función de ordenamiento que se aplica antes de `renderCatalogo()`

---

### T11. Pack Random "Sorpresa" con persistencia
**Nueva funcionalidad:** Sección llamativa con botón "🎲 ¡Armame un pack sorpresa!" que:
1. Genera una combinación aleatoria de productos respetando el stock actual
2. Muestra una animación de "ruleta" mientras arma el pack
3. Calcula el precio con el descuento correspondiente por cantidad
4. Muestra un nombre divertido generado (ej: "El Súper Pack del Día 🎉", "Combo Patas Felices ✨")
5. El cliente puede "girar de nuevo" para un combo diferente
6. Si confirma, el pack se **guarda permanentemente** en la hoja "Packs Web" del Sheet con código único (`pack_random_YYYYMMDD_XXXX`)
7. Ese pack queda disponible para todos los clientes futuros en la sección de Packs
8. Cuando queden menos de 5 packs distintos disponibles → el panel Admin muestra una alerta visible

**Dónde implementar:**
- `index.html` → nueva sección "Pack Sorpresa" con botón y animación
- `assets/js/app.js` → función `generarPackRandom()`
- `apps-script/Code.gs` → nueva acción `guardar_pack_random` que escribe en "Packs Web"
- `admin.html` → alerta en KPI de packs cuando quedan pocos

---

### T12. Carrusel de fotos de clientes felices (UGC)
**Nueva funcionalidad:** Sección "La comunidad Vicky GurumiS 🐾" donde:
1. Se muestra un carrusel de fotos de clientes con sus mascotas usando los juguetes
2. Los clientes pueden subir una foto de su mascota directamente desde la tienda
3. Botones para etiquetar en Instagram (@vicky_gurumis) y Facebook
4. Las fotos solo aparecen si el Admin las aprueba

**Flujo de moderación:**
- Cliente sube foto → se guarda en Google Drive (carpeta `fotos_clientes`) + se registra en hoja "Fotos_Clientes" del Sheet con `aprobada = NO`
- Admin entra al panel → nueva pestaña "📸 Fotos Clientes" → ve las fotos pendientes → aprueba o rechaza
- Solo las aprobadas aparecen en el carrusel del sitio

**Dónde implementar:**
- `index.html` → nueva sección del carrusel + formulario de subida
- `assets/js/app.js` → carga y render del carrusel + lógica de subida
- `apps-script/Code.gs` → acciones `subir_foto_cliente` y `aprobar_foto_cliente`
- `admin.html` → nueva pestaña "Fotos Clientes"
- Google Sheet → nueva hoja "Fotos_Clientes" con columnas: `id, fecha, nombre, url_foto, aprobada`

---

### T13. URL del panel Admin — hacerla discreta
**Problema:** La URL `https://mariavictoria.github.io/VickyGurumiS/admin.html` es obvia.
**El archivo ya tiene `noindex, nofollow`** así que Google no lo indexa, pero el nombre es evidente.
**Solución:** Renombrar el archivo a algo no obvio (ej: `gestion-vg.html`, `panel-victoria.html`)

**URL actual del admin:**
```
https://mariavictoria.github.io/VickyGurumiS/admin.html
```

**Dónde corregir:**
- Renombrar `admin.html` en el repositorio
- Actualizar el link en `README.md`

---

## 📋 RESUMEN EJECUTIVO

| # | Tarea | Prioridad | Archivos afectados |
|---|-------|-----------|-------------------|
| T1 | Imágenes no se muestran (foto_url vacía en Sheet) | 🔴 Alta | Google Sheet |
| T2 | Hint de mayorista solo muestra 2 tramos | 🔴 Alta | app.js |
| T3 | Logo con borde rosado en navbar y footer | 🔴 Alta | mascotas.css |
| T4 | Navbar diferente en home.html — unificar | 🔴 Alta | home.html, style.css |
| T5 | Footer diferente en home.html — unificar | 🔴 Alta | home.html |
| T6 | Espacio vacío debajo del footer | 🔴 Alta | mascotas.css |
| T7 | Renombrar categoría "Elegí por tamaño" | 🔴 Alta | Google Sheet |
| T8 | Unificar categorías + orden alfabético | 🔴 Alta | Google Sheet, app.js |
| T9 | Typo "Premiun" → "Premium" | 🔴 Alta | home.html |
| T10 | Filtros de ordenamiento del catálogo | 🟡 Media | index.html, app.js, Sheet |
| T11 | Pack Random con ruleta + persistencia en Sheet | 🟡 Media | index.html, app.js, Code.gs, admin.html |
| T12 | Carrusel fotos clientes + subida + moderación admin | 🟡 Media | index.html, app.js, Code.gs, admin.html, Sheet |
| T13 | Renombrar admin.html a URL discreta | 🟡 Media | admin.html, README.md |
| **T14** | **Sincronizar precios Excel → Google Sheet** | **🚨 URGENTE** | **Google Sheet** |

---

---

## 🚨 URGENTE — Precios desactualizados en producción

### T14. Sincronizar precios del Excel al Google Sheet — URGENTE
**Problema verificado:** Los precios en la tienda son $2.500 más baratos que los del Excel oficial en TODOS los productos principales.

**Comparación Excel (correcto) vs. Tienda (desactualizado):**

| Producto | Excel PVP correcto | Tienda actual | Diferencia |
|----------|--------------------|---------------|------------|
| Pequeño (P) | $6.100 | $3.600 | −$2.500 ❌ |
| Mediano (M) | $6.600 | $4.100 | −$2.500 ❌ |
| Grande (G) | $9.700 | $7.200 | −$2.500 ❌ |
| Gigante (GG) | $10.500 | $8.000 | −$2.500 ❌ |

**Precios correctos por tramo de descuento (según Excel):**

| Producto | 1 u. | 3+ (-5%) | 5+ (-8%) | 7+ (-11%) | 9+ (-13%) | 10+ (-15%) | 15+ (-22%) | 20+ (-30%) |
|----------|------|----------|----------|-----------|-----------|------------|------------|------------|
| P | $6.100 | $5.800 | $5.700 | $5.500 | $5.400 | $5.200 | $4.800 | $4.300 |
| M | $6.600 | $6.300 | $6.100 | $5.900 | $5.800 | $5.700 | $5.200 | $4.700 |
| G | $9.700 | $9.300 | $9.000 | $8.700 | $8.500 | $8.300 | $7.600 | $6.800 |
| GG | $10.500 | $10.000 | $9.700 | $9.400 | $9.200 | $9.000 | $8.200 | $7.400 |

**Packs también desactualizados:**
- Mix Parejo: tienda muestra $81.000 → correcto con nuevos precios: $115.000
- Mix Comercial: tienda muestra $69.800 → correcto con nuevos precios: $101.600

**Causa probable:** Se actualizó el precio del ovillo en el Excel (campo "Valor ovillo de trapillo") pero no se ejecutó `sincronizarPreciosConExcel` en Apps Script para propagar los cambios a la hoja "Precios Web".

**Acción inmediata:**
1. Abrir Google Sheets → Extensiones → Apps Script
2. Ejecutar la función `sincronizarPreciosConExcel` (o `probarConexionYCrearDB`)
3. Verificar que la hoja "Precios Web" muestre los precios del Excel
4. Recargar la tienda y confirmar que los precios son correctos

**Nota:** Las pelotas de trapillo no están en el Tarifario Base del Excel exportado — confirmar sus precios actuales.
