# Vicky GurumiS — Amigurumis, Hilados & Accesorios para Mascotas

Sitio oficial de **Vicky GurumiS** (`https://mariavictoria.github.io/VickyGurumiS/`), integrado con estética boutique luminosa y conexión en vivo a **Google Sheets** + **Google Drive**.

## Estructura del sitio

1. **Portada (`index.html`) — 🧶 Amigurumis e Hilados:**
   - Catálogo visual de Trapillo (`Algodón liso`, `Algodón degradé`, `Algodón matizado`, `Lycra matizado`), Hilados de Algodón Premium Peinado y Amigurumis.
   - Botón y pestaña superior directa hacia **🐾 Accesorios para Mascotas**.
2. **Pestaña Mascotas (`mascotas.html`) — 🐾 Accesorios para Mascotas:**
   - Compra libre desde **1 unidad** o mediante packs armados en 1 clic (`Pack Surtido x20` / `Pack Variado x20`).
   - Escala automática **"Cuanto más llevás, menos pagás"**:
     - `1 a 9 u.` → Precio por unidad
     - `10 a 19 u.` → **15% OFF automático**
     - `20 u. o más` → **30% OFF automático**
   - Aviso de que fotos, colores, formas y tamaños son ilustrativos según disponibilidad artesanal (**lo elegible es el tamaño**).
3. **Base de datos automática (`apps-script/Code.gs`):**
   - Registra pedidos y consultas en `1iamNsMN3AyCfDtbGYGTjkFgLNGwKpQAaT6RwxJPedA0` (`gid=1003` / `Pedidos Clientes`, `Consultas VickyGurumiS` y `BaseDatos_Log`).
   - Genera respaldo acumulativo JSON y CSV en Google Drive (`VickyGurumiS_BaseDatos/base_datos_pedidos.json` y `base_datos_pedidos.csv`).

## Cómo publicar cambios en GitHub Pages (`MariaVictoria/VickyGurumiS`)

```powershell
cd D:\DESARROLLOS\VICTORIA\VickyGurumiS
git status
git push origin main
```

*(La vinculación con Google Sheets y Google Drive no depende del repositorio de GitHub porque la URL `/exec` de Google Apps Script vive dentro de `assets/js/app.js`.)*
