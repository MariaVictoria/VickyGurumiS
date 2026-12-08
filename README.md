# Vicky GurumiS — Accesorios para Mascotas, Amigurumis e Hilados

Sitio oficial de **Vicky GurumiS** (`https://mariavictoria.github.io/VickyGurumiS/`), con **🐾 Accesorios para Mascotas** como portada principal (`index.html`), **🧶 Amigurumis e Hilados** en `home.html`, estética boutique luminosa y conexión en vivo a **Google Sheets** + **Google Drive**.

## Estructura del sitio

1. **Portada (`index.html`) — 🐾 Accesorios para Mascotas:**
   - Compra libre desde **1 unidad** o mediante packs armados en 1 clic (`Pack Surtido (x20)` / `Pack Variado (x20)`).
   - Aviso de que fotos, colores, formas y tamaños son ilustrativos según disponibilidad artesanal (**lo elegible es el tamaño**).
   - **Fotos reales:** Podés subir tus 6 fotos dentro de `img/mascotas/` con los nombres:
     - `pequeno.jpg`
     - `mediano.jpg`
     - `grande.jpg`
     - `gigante.jpg`
     - `pelota-chica.jpg`
     - `pelota-grande.jpg`
     *(Si alguna foto todavía no existe en `img/mascotas/`, se muestra automáticamente la imagen ilustrativa `.svg` de `assets/img/`.)*
   - WhatsApp configurado: `+54 9 351 218-2548` (`5493512182548`).
2. **Pestaña Amigurumis e Hilados (`home.html`) — 🧶 Amigurumis e Hilados:**
   - Catálogo visual de Trapillo (`Algodón liso`, `Algodón degradé`, `Algodón matizado`, `Lycra matizado`), Hilados de Algodón Premium Peinado y Amigurumis.
   - Navegación directa entre `index.html` y `home.html`.
3. **Precios en vivo y Base de datos (`apps-script/Code.gs`):**
   - **Precios en vivo (`Precios Web`):** Al abrir la página, `assets/js/app.js` consulta `APPS_SCRIPT_WEBHOOK_URL` (`doGet`) y lee los precios (y `foto_url` opcional) desde la pestaña **`Precios Web`** de tu planilla `1iamNsMN3AyCfDtbGYGTjkFgLNGwKpQAaT6RwxJPedA0`.
   - **Pedidos y respaldo:** Registra cada pedido en `Pedidos Clientes` (`gid=1003`), `BaseDatos_Log` y en Google Drive (`VickyGurumiS_BaseDatos/base_datos_pedidos.json` y `base_datos_pedidos.csv`).

## Cómo publicar cambios en GitHub Pages (`MariaVictoria/VickyGurumiS`)

```powershell
cd D:\DESARROLLOS\VICTORIA\VickyGurumiS
git remote set-url origin https://github.com/MariaVictoria/VickyGurumiS.git
git push -u origin main
```
