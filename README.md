# Vicky GurumiS — Tienda de Mascotas, Amigurumis e Hilados

**Actualizado:** 2026-12-17  
Sitio público de **Vicky GurumiS** (`https://mariavictoria.github.io/VickyGurumiS/`), con catálogo interactivo de **🐾 Accesorios para Mascotas** (`index.html`), sección **🧶 Amigurumis e Hilados** (`home.html`) y backend actual en Google Sheets + Google Apps Script (`apps-script/Code.gs`).

---

## Arquitectura Actual

1. **Tienda Mascotas ([index.html](file:///d:/DESARROLLOS/VICTORIA/VickyGurumiS/index.html) + [app.js](file:///d:/DESARROLLOS/VICTORIA/VickyGurumiS/assets/js/app.js) + [mascotas.css](file:///d:/DESARROLLOS/VICTORIA/VickyGurumiS/assets/css/mascotas.css)):**
   - **Catálogo en vivo desde Google Sheets:** carga desde `APPS_SCRIPT_WEBHOOK_URL` (`doGet`) los productos activos de `Precios Web`, fotos ilimitadas por modelo (`foto_url`, `foto_url_2..N`), escala dinámica de descuentos por cantidad (`Calculadora de Precios!M16:N22`) y configuración (`Config_Tienda`).
   - **Vistas de selección:** grilla agrupada por producto/tamaño, vista por modelos con fotos y botón **Ver todos** en el menú lateral para explorar todas las fotos juntas.
   - **Regla de Stock Crítico (`stock <= 0`):** no oculta el producto; al sumarlo al carrito muestra alerta de elaboración artesanal (**entre 5 a 7 días hábiles a partir de la imputación del pago**) y recomienda modelos en stock inmediato del mismo precio o valores cercanos.
   - **Checkout y Comunidad:** validación obligatoria de DNI (7–11 dígitos), celular y email; ruleta navideña post-pedido; galería *Comunidad* (`Fotos_Clientes`) con moderación (`aprobada = SI/NO`).
   - **WhatsApp:** `+54 9 351 218-2548`.

2. **Amigurumis e Hilados ([home.html](file:///d:/DESARROLLOS/VICTORIA/VickyGurumiS/home.html)):**
   - Catálogo visual con consulta directa por WhatsApp.

3. **Backend Google Sheets + Apps Script ([Code.gs](file:///d:/DESARROLLOS/VICTORIA/VickyGurumiS/apps-script/Code.gs)):**
   - **Sincronización unificada (`sincronizarPreciosConExcel` / `alCambiarPlanilla`):** vincula `Catálogo Visual` → `Precios Web` + `Packs Web`, importa imágenes insertadas en celda a Drive (`fotos_catalogo`) y purga filas o fotos quitadas.
   - **Registro de pedidos (`guardarPedido`):** escribe en `Pedidos Clientes` (`gid=1003`, con detalle completo de productos + fotos en columna `J` y columnas dinámicas `DNI` y `Modelos / Fotos`), registra en `BaseDatos_Log` y respalda en Google Drive (`VickyGurumiS_BaseDatos`).
   - **Flujo exacto de 3 emails (`MailApp`):**
     1. **Mail #1 (único inicial):** pedido completo + resultado de la ruleta + alias/CBU (`registrarPremioRuleta_`, con respaldo cron a los 10 min vía `despacharEmailsPedidosSinRuleta_`).
     2. **Mail #2 (Pago acreditado + preparación):** al cambiar `Estado` a **`Pagado`** (`alEditarEstadoPedido` con `DocumentLock` independiente).
     3. **Mail #3 (Entrega + Factura PDF):** al cambiar `Estado` a **`Entregado`**, adjuntando el PDF cargado en `Factura (Link Drive)`.

---

## Hoja de Ruta Próxima: Migración a Django + PostgreSQL

Para reemplazar las limitaciones de Apps Script/Sheets (cuota de correos, locks concurrentes, seguridad server-side y falta de anti-spam multicapa), está planificada la unificación hacia el proyecto Django existente en [VickyGurumiS_Panel](file:///d:/DESARROLLOS/VICTORIA/VickyGurumiS_Panel/).  
Ver el plan completo en [PLAN_MIGRACION_DJANGO_POSTGRES.md](file:///d:/DESARROLLOS/VICTORIA/VickyGurumiS_Panel/PLAN_MIGRACION_DJANGO_POSTGRES.md).

---

## Publicación de Cambios en GitHub Pages (`main`)

```powershell
cd D:\DESARROLLOS\VICTORIA\VickyGurumiS
git status -sb
git add index.html home.html README.md .gitignore assets/ apps-script/Code.gs apps-script/appsscript.json
git commit -m "chore: update VickyGurumiS docs and storefront"
git push origin main
```
