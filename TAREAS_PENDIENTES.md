# VickyGurumiS — Tareas Pendientes
Actualizado: 2026-12-08
Solo contiene lo solicitado explícitamente en el chat.

---

## 🔴 ALTA — Cambios visuales pedidos

### T2. Logo — quitar círculo rosado, agrandarlo y dejarlo original
**Pedido:** "quitarle al logo el circulo rojo ese en navbar y footer" / "el logo del navbar porque fue pintado de rosa? hacelo mas grande y que quede original"
**Plan:** Quitar el `border` y `background` de `.brand-avatar` y `.footer-logo` en `mascotas.css`. Aumentar el tamaño del logo en el navbar.
**Archivos:** `assets/css/mascotas.css`

---

### T3. Navbar — unificar home.html con index.html
**Pedido:** "el navbar en home es distinto por que?? sin bordes sin color editado"
**Plan:** Reemplazar el `<nav class="navbar">` de `home.html` por el mismo `<header class="store-header">` que usa `index.html`. Marcar el tab "Amigurumis e Hilados" como activo. Eliminar estilos `.navbar` y `.logo-img` de `style.css` que quedan sin uso.
**Archivos:** `home.html`, `style.css`

---

### T4. Footer — unificar home.html con index.html
**Pedido:** "el footer tamb, hay que unificar"
**Plan:** Reemplazar el `<footer id="contacto">` de `home.html` por el mismo `<footer class="store-footer">` que usa `index.html`.
**Archivos:** `home.html`

---

### T5. Espacio vacío debajo del footer
**Pedido:** "hay un espacio horrible vacio" (imagen muestra hueco debajo del footer)
**Plan:** El `body` tiene `padding-bottom: 104px` reservado para la barra flotante del carrito. Cuando el carrito está oculto ese espacio queda como hueco. Mover ese padding para que solo se aplique cuando `.cart-bar` está visible.
**Archivos:** `assets/css/mascotas.css`

---

### T6. Categoría — renombrar "Elegí por tamaño"
**Pedido:** "cambiar el titulo que dice elegi por tamaño simplemente por elegi el que mas te gusta a vos y a tu mascota"
**Plan:** Cambiar el valor de la columna `Categoría` en la hoja "Catálogo Visual" del Sheet para todos los productos (P, M, G, GG, pelotas). El código lo toma dinámico, no hay nada que tocar en el JS.
**Archivos:** Google Sheet, hoja "Catálogo Visual"

---

### T7. Unificar categorías y ordenar alfabéticamente
**Pedido:** "no separes en otro lado las pelotas, hay que ordenarlos primero en orden alfabetico"
**Plan:** Poner la misma categoría para todos los productos en el Sheet (así no se separan en secciones distintas). Modificar `renderCatalogo()` en `app.js` para que ordene todos los productos por nombre A→Z antes de renderizar, en lugar de agrupar por categoría.
**Archivos:** Google Sheet + `assets/js/app.js`

---

## 🟡 MEDIA — Funcionalidades nuevas pedidas

### T10. Filtros de ordenamiento del catálogo
**Pedido:** "crear filtros de novedades para los ultimos subidos, mas vendidos, orden alfabetico, mayor precio, menor precio"
**Plan:**
- Agregar columnas `fecha_alta` y `vendidos` en la hoja "Catálogo Visual" del Sheet
- `Code.gs` → pasar esos campos en el JSON del catálogo
- `index.html` → barra de filtros con botones sobre `#catalogoDinamico`
- `app.js` → función de ordenamiento/filtrado que se aplica antes de `renderCatalogo()`
**Archivos:** Sheet, `apps-script/Code.gs`, `index.html`, `assets/js/app.js`

---

### T11. Pack Random "Sorpresa" con ruleta y persistencia
**Pedido:** "un apartado de que genere packs random... que tire alguna ruleta y que se forme randomly... que ademas se cree un nuevo pack existente, persista en la base y en el excel... cuando nos quedemos sin opciones me avisan en el panel admin"
**Plan:**
1. Nueva sección en la tienda con botón "🎲 ¡Armame un pack sorpresa!"
2. Genera combinación aleatoria respetando stock actual
3. Animación de ruleta mientras arma el pack
4. Nombre divertido generado ("Combo Patas Felices ✨", "El Pack del Día 🎉")
5. Cliente puede "girar de nuevo" o confirmar
6. Al confirmar → se guarda en "Packs Web" del Sheet con código `pack_random_YYYYMMDD_XXXX` y queda disponible para todos los clientes futuros
7. Cuando queden menos de 5 packs distintos → alerta visible en panel Admin
**Archivos:** `index.html`, `assets/js/app.js`, `apps-script/Code.gs`, `admin.html`

---

### T12. Carrusel de fotos de clientes + subida + redes sociales
**Pedido:** "quiero que la gente pueda compartir las fotos de sus mascotas con los juguetes, que nos etiqueten en ig, fb y que las suban al sitio" / "el carrousel de clientes felices"
**Plan:**
1. Sección "La comunidad Vicky GurumiS 🐾" en la tienda
2. Carrusel de fotos de clientes con sus mascotas usando los juguetes
3. Formulario para subir foto desde la tienda
4. Botones para etiquetar en Instagram (@vicky_gurumis) y Facebook
5. Las fotos solo se muestran si el Admin las aprueba
6. Admin → nueva pestaña "📸 Fotos Clientes" para aprobar/rechazar
**Archivos:** `index.html`, `assets/js/app.js`, `apps-script/Code.gs`, `admin.html`
**Sheet nuevo:** hoja "Fotos_Clientes" con columnas `id | fecha | nombre | url_foto | aprobada`

---

### T13. URL del panel Admin — hacerla discreta
**Pedido:** "dame el link para entrar que no lo recuerdo y que no sea obvio que nos van a hackear"
**URL actual:** `https://mariavictoria.github.io/VickyGurumiS/admin.html`
**Plan:** Renombrar `admin.html` a un nombre que elija Victoria (ej: `gestion-vg.html`). El archivo ya tiene `noindex/nofollow` así que Google no lo indexa. Solo hay que actualizar la referencia en `README.md`.
**Archivos:** renombrar `admin.html` + `README.md`

---

## 📋 TABLA RESUMEN

| # | Lo que pediste | En el doc |
|---|----------------|-----------|
| Cambiar título "Elegí por tamaño" | → T6 |
| No separar pelotas, ordenar A→Z | → T7 |
| Filtros: novedades, vendidos, precio, alfabético | → T10 |
| Pack Random con ruleta, persistencia, alerta admin | → T11 |
| Fotos clientes, etiquetar IG/FB, subir al sitio + carrusel | → T12 |
| URL admin discreta | → T13 |
| Quitar círculo rosado del logo, agrandarlo, dejarlo original | → T2 |
| Navbar diferente en home.html — unificar | → T3 |
| Footer diferente en home.html — unificar | → T4 |
| Espacio vacío horrible debajo del footer | → T5 |
