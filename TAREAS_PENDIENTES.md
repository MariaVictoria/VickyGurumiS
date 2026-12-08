# VickyGurumiS — Tareas Pendientes
Actualizado: 2026-12-08

---

## ✅ YA HECHO

- Banner superior: texto de descuentos corregido ("desde 3 unidades")
- Precio tachado antes de tener descuento: corregido
- Sincronización precios Excel → Sheet: ejecutada (vinculado:true, unificado:true)

---

## 🔴 ALTA — Cambios en código

### T1. Hint de mayorista — mostrar más tramos en las tarjetas
Las tarjetas muestran solo "3+: $X · 20+: $X". Mostrar también el tramo intermedio.
- `assets/js/app.js` → función `renderCatalogo()`, variable `wholesaleText`

### T2. Logo — quitar borde/círculo rosado en navbar y footer
El logo aparece con un círculo de fondo rosado y borde que no es parte del logo original.
- `assets/css/mascotas.css` → `.brand-avatar`: quitar `border`, `background` → transparent
- `assets/css/mascotas.css` → `.footer-logo`: quitar `border`

### T3. Navbar — unificar home.html con index.html
`home.html` tiene navbar completamente distinto (logo 170px, fondo rosado degradé, sin sticky).
- `home.html` → reemplazar `<nav class="navbar">` por el `<header class="store-header">` de `index.html`
- Marcar tab "Amigurumis e Hilados" como activo en home.html
- `style.css` → eliminar estilos `.navbar` y `.logo-img` que quedan sin uso

### T4. Footer — unificar home.html con index.html
El footer de `home.html` es distinto al de `index.html`.
- `home.html` → reemplazar `<footer id="contacto">` por el `<footer class="store-footer">` de `index.html`

### T5. Espacio vacío debajo del footer
Gran hueco debajo del footer en `index.html`.
- `assets/css/mascotas.css` → quitar `padding-bottom: 104px` del `body`, aplicarlo solo cuando `.cart-bar` está visible

### T6. Categoría — renombrar "Elegí por tamaño"
Cambiar el título de sección a "Elegí el que más te gusta a vos y a tu mascota".
- Hoja "Catálogo Visual" del Sheet → columna Categoría de P, M, G, GG

### T7. Unificar categorías y ordenar alfabéticamente
Productos separados en "Elegí por tamaño" y "Pelotas de Trapillo". Deben estar todos juntos en una sola sección, ordenados A→Z por nombre.
- Sheet "Catálogo Visual" → poner la misma categoría para todos los productos
- `assets/js/app.js` → `renderCatalogo()`: ordenar por nombre antes de renderizar

### T8. Typo "Premiun" → "Premium"
Aparece mal escrito dos veces en `home.html`.
- `home.html` línea con `<h2>Hilados de Algodón Premiun peinado</h2>` → Premium
- `home.html` línea con `<p>Algodón liso Premiun peinado...` → Premium

### T9. admin.html — backticks visibles en texto del login
El texto muestra `` `ADMIN_TOKEN` `` con los backticks renderizados literalmente.
- `admin.html` → cambiar `` `ADMIN_TOKEN` `` por `<code>ADMIN_TOKEN</code>`

---

## 🟡 MEDIA — Funcionalidades nuevas pedidas

### T10. Filtros de ordenamiento del catálogo
Barra de filtros sobre el catálogo con opciones:
- Novedades (últimos subidos)
- Más vendidos
- Orden alfabético A→Z
- Mayor precio
- Menor precio

Requiere:
- Sheet "Catálogo Visual" → agregar columnas `fecha_alta` y `vendidos`
- `index.html` → barra de filtros sobre `#catalogoDinamico`
- `assets/js/app.js` → función de ordenamiento antes de `renderCatalogo()`
- `apps-script/Code.gs` → pasar `fecha_alta` y `vendidos` en el JSON del catálogo

### T11. Pack Random "Sorpresa" con ruleta y persistencia
Botón "🎲 ¡Armame un pack sorpresa!" que:
1. Genera combinación aleatoria respetando stock
2. Muestra animación de ruleta
3. Calcula precio con descuento correspondiente
4. Muestra nombre divertido generado ("Combo Patas Felices ✨", etc.)
5. Cliente puede "girar de nuevo" o confirmar
6. Al confirmar → se guarda en "Packs Web" del Sheet con código `pack_random_YYYYMMDD_XXXX`
7. Queda disponible para todos los clientes futuros
8. Cuando queden menos de 5 packs distintos → alerta en panel Admin

Archivos: `index.html`, `assets/js/app.js`, `apps-script/Code.gs`, `admin.html`

### T12. Carrusel de fotos de clientes felices (UGC)
Sección "La comunidad Vicky GurumiS 🐾":
1. Carrusel de fotos de clientes con sus mascotas usando los juguetes
2. Formulario para que clientes suban su foto desde la tienda
3. Botones para etiquetar en Instagram (@vicky_gurumis) y Facebook
4. Las fotos solo aparecen si el Admin las aprueba
5. Admin → nueva pestaña "📸 Fotos Clientes" para aprobar/rechazar

Archivos: `index.html`, `assets/js/app.js`, `apps-script/Code.gs`, `admin.html`
Sheet → nueva hoja "Fotos_Clientes": `id | fecha | nombre | url_foto | aprobada`

### T13. URL del panel Admin — hacerla discreta
La URL `https://mariavictoria.github.io/VickyGurumiS/admin.html` es obvia.
El archivo ya tiene `noindex/nofollow` pero el nombre igual es evidente.
- Renombrar `admin.html` a un nombre que elija Victoria (ej: `gestion-vg.html`)
- Actualizar referencia en `README.md`

**URL actual del admin:**
```
https://mariavictoria.github.io/VickyGurumiS/admin.html
```

---

## 📋 TABLA RESUMEN

| # | Tarea | Prioridad | Dónde |
|---|-------|-----------|-------|
| T1 | Hint tarjeta: mostrar 3 tramos | 🔴 Alta | app.js |
| T2 | Logo: quitar borde rosado | 🔴 Alta | mascotas.css |
| T3 | Navbar: unificar home.html | 🔴 Alta | home.html, style.css |
| T4 | Footer: unificar home.html | 🔴 Alta | home.html |
| T5 | Espacio vacío bajo footer | 🔴 Alta | mascotas.css |
| T6 | Categoría: renombrar texto | 🔴 Alta | Google Sheet |
| T7 | Unificar categorías + orden A→Z | 🔴 Alta | Sheet + app.js |
| T8 | Typo "Premiun" → "Premium" | 🔴 Alta | home.html |
| T9 | Backticks en admin.html | 🔴 Alta | admin.html |
| T10 | Filtros de ordenamiento | 🟡 Media | index.html, app.js, Sheet, Code.gs |
| T11 | Pack Random con ruleta | 🟡 Media | index.html, app.js, Code.gs, admin.html |
| T12 | Carrusel fotos clientes UGC | 🟡 Media | index.html, app.js, Code.gs, admin.html, Sheet |
| T13 | URL admin discreta | 🟡 Media | admin.html, README.md |
