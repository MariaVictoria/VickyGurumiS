# VickyGurumiS — Tareas Pendientes
Actualizado: 2026-12-08

---

## 🔴 ALTA

### T7. Unificar categorías y ordenar alfabéticamente
**Qué hace:** Une "Elegí por tamaño" y "Pelotas de Trapillo" en una sola sección, ordenada A→Z.
**Paso 1 — Sheet (vos):** Columna C de "Catálogo Visual" → poner el mismo texto para todos los productos (ej: `Elegí el que más te gusta a vos y a tu mascota`)
**Paso 2 — Código (yo):** Modificar `renderCatalogo()` en `app.js` para ordenar por nombre antes de renderizar en lugar de agrupar por categoría.
**Archivos:** `assets/js/app.js`

---

## 🟡 MEDIA

### T10. Filtros de ordenamiento del catálogo
Barra de filtros sobre el catálogo: Novedades · Más vendidos · A→Z · Mayor precio · Menor precio
Requiere agregar columnas `fecha_alta` y `vendidos` en "Catálogo Visual" del Sheet.
**Archivos:** Sheet, `Code.gs`, `index.html`, `app.js`

### T11. Pack Random con ruleta y persistencia
Botón "🎲 ¡Armame un pack sorpresa!" — genera combo aleatorio, lo guarda en "Packs Web" del Sheet, alerta en Admin cuando quedan menos de 5 packs.
**Archivos:** `index.html`, `app.js`, `Code.gs`, `admin.html`

### T12. Carrusel fotos clientes + subida + moderación Admin
Sección "La comunidad Vicky GurumiS 🐾" — clientes suben fotos, Admin aprueba, aparecen en carrusel. Links a etiquetar en IG y FB.
**Archivos:** `index.html`, `app.js`, `Code.gs`, `admin.html`, Sheet nueva hoja "Fotos_Clientes"

### T13. URL del panel Admin discreta
Renombrar `admin.html` a nombre no obvio (Victoria elige).
**URL actual:** `https://mariavictoria.github.io/VickyGurumiS/admin.html`
**Archivos:** renombrar `admin.html` + `README.md`

### T14. Mini carrusel de fotos por producto
Cada tarjeta de producto puede mostrar múltiples fotos con navegación por puntos.
Requiere agregar columnas `foto_url_2`, `foto_url_3` en "Catálogo Visual" del Sheet.
**Archivos:** Sheet, `Code.gs`, `app.js`, `assets/css/mascotas.css`
