# Vicky GurumiS — Accesorios para Mascotas, Amigurumis e Hilados

Sitio oficial de **Vicky GurumiS** (`https://mariavictoria.github.io/VickyGurumiS/`), con **🐾 Accesorios para Mascotas** como portada principal (`index.html`), **🧶 Amigurumis e Hilados** en `home.html`, y **catálogo, precios, stock, fotos y packs renderizados 100% desde Google Sheets**.

## Estructura del sitio

1. **Portada (`index.html`) — 🐾 Accesorios para Mascotas:**
   - **Cero precios ni productos hardcodeados:** al cargar la página, `assets/js/app.js` consulta `APPS_SCRIPT_WEBHOOK_URL` (`doGet`) y dibuja todas las categorías, tarjetas, precios, stock y packs directamente desde tu Google Sheet.
   - Pie de foto discreto debajo de cada imagen aclarando que foto, color y forma son ilustrativos según stock y que lo elegible es el tamaño.
   - **Seguridad y anti-abuso:** tope de 50 u. por producto y 100 u. totales por pedido web, verificación rápida humana (suma), casilla de confirmación, campo honeypot y límite de frecuencia tanto en navegador como en Apps Script.
   - WhatsApp configurado: `+54 9 351 218-2548` (`5493512182548`).
2. **Pestaña Amigurumis e Hilados (`home.html`):**
   - Catálogo visual de Trapillo, Hilados de Algodón Premium Peinado y Amigurumis.
3. **Vinculación por fórmulas con tu Excel real (`apps-script/Code.gs`):**
   - Tu flujo maestro (`PRECIO` → `Combos x20` → `Catálogo Visual` + `Stock e Inventario`) se conecta mediante fórmulas reales hacia **`Precios Web`** y **`Packs Web`** ejecutando `probarConexionYCrearDB` (o `sincronizarPreciosConExcel`) en Apps Script.
   - **Pestaña `Precios Web` (12 columnas):**
     `codigo | categoria | etiqueta | producto | descripcion | precio_base | precio_15_off | precio_30_off | aplica_descuento | stock | foto_url | activo`
   - **Pestaña `Packs Web` (7 columnas):**
     `codigo | titulo | etiqueta | descripcion | items | precio_fijo | activo`
     *(Vinculada a `='Combos x20'!F11` para `Mix Parejo (x20)` y `='Combos x20'!F12` para `Mix Comercial (x20)`, coincidiendo con las fórmulas de `Pedidos Clientes`.)*
   - **Fotos reales:** Podés pegar rutas `img/mascotas/...` o URLs `https://...` en `foto_url`, o subir fotos con nombre por código a `img/mascotas/`.
   - **Pedidos y respaldo:** Guarda cada pedido en `Pedidos Clientes` (`gid=1003`), `BaseDatos_Log`, respeta fórmulas de `Stock e Inventario` (y descuenta celdas numéricas manuales) y respalda JSON + CSV en Google Drive (`VickyGurumiS_BaseDatos`).

## Cómo publicar cambios en GitHub (`MariaVictoria/VickyGurumiS`)

```powershell
cd D:\DESARROLLOS\VICTORIA\VickyGurumiS
git push origin victoriaurcola
```
Luego aprobá el Pull Request hacia `main` en GitHub.
