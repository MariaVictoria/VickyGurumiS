# Vicky GurumiS — Accesorios para Mascotas, Amigurumis e Hilados

Sitio oficial de **Vicky GurumiS** (`https://mariavictoria.github.io/VickyGurumiS/`), con **🐾 Accesorios para Mascotas** como portada principal (`index.html`), **🧶 Amigurumis e Hilados** en `home.html`, estética boutique luminosa y conexión en vivo a **Google Sheets** + **Google Drive**.

## Estructura del sitio

1. **Portada (`index.html`) — 🐾 Accesorios para Mascotas:**
   - Compra libre desde **1 unidad** o mediante packs armados en 1 clic (`Pack Surtido (x20)` / `Pack Variado (x20)`), aptos para todo tipo de mascotas (gatos, cachorros, perros chicos, medianos y grandes).
   - Pie de foto discreto debajo de cada imagen aclarando que foto, color y forma son ilustrativos según stock y que lo elegible es el tamaño.
   - **Fotos reales:** Podés subir tus 6 fotos dentro de `img/mascotas/` con los nombres:
     - `pequeno.jpg`
     - `mediano.jpg`
     - `grande.jpg`
     - `gigante.jpg`
     - `pelota-chica.jpg`
     - `pelota-grande.jpg`
     *(También podés pegar rutas `img/...` o links `https://...` en la columna `foto_url` de tu Google Sheet. Si falta alguna foto, se muestra el `.svg` ilustrativo de `assets/img/`.)*
   - **Seguridad y anti-abuso:** Tope de 50 u. por producto y 100 u. totales por pedido web, verificación rápida humana (suma), casilla de confirmación, campo honeypot y control de frecuencia de envío tanto en navegador como en Apps Script.
   - WhatsApp configurado: `+54 9 351 218-2548` (`5493512182548`).
2. **Pestaña Amigurumis e Hilados (`home.html`) — 🧶 Amigurumis e Hilados:**
   - Catálogo visual de Trapillo (`Algodón liso`, `Algodón degradé`, `Algodón matizado`, `Lycra matizado`), Hilados de Algodón Premium Peinado y Amigurumis.
3. **Precios, Stock y Base de datos (`apps-script/Code.gs`):**
   - **Pestaña `Precios Web` (8 columnas):** `codigo`, `producto`, `precio_base`, `precio_15_off`, `precio_30_off`, `stock`, `foto_url`, `activo`.
     - Si `stock` está vacío, no impone tope por stock; si tiene un número, se muestra y se descuenta automáticamente al confirmarse un pedido; si vale `0` o `activo = NO`, bloquea nuevas compras en la web.
   - **Pedidos y respaldo:** Registra cada pedido en `Pedidos Clientes` (`gid=1003`), `BaseDatos_Log` y en Google Drive (`VickyGurumiS_BaseDatos/base_datos_pedidos.json` y `base_datos_pedidos.csv`).

## Cómo publicar cambios en GitHub (`MariaVictoria/VickyGurumiS`)

```powershell
cd D:\DESARROLLOS\VICTORIA\VickyGurumiS
git push origin victoriaurcola
```
Luego aprobá el Pull Request hacia `main` en GitHub para actualizar GitHub Pages.
