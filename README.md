# SelectorLens (Chrome MV3)

Extensión local de Chrome (Manifest V3) en TypeScript + Vite para:
1. **Scrapear páginas completas y exportar a Excel (`.xlsx`) real**: elige qué buscas (*Trabajos*, *Montos/Precios*, *Listas/Tarjetas*, *Tablas*, *Contactos* o *Elegir 1 ejemplo*), revisa en texto plano limpio, marca qué filas y columnas quieres (o acumula varias páginas en cola) y descarga `.xlsx`.
2. **Inspeccionar el DOM estilo SelectorsHub**: overlay encapsulado en Shadow DOM, texto plano extraído (sin HTML crudo), generación de selectores CSS/XPath anti-fragilidad, validador en vivo y linter visual.

## Estructura del proyecto

```text
selector-lens/
├── manifest.json                 # Manifest V3 (permisos mínimos: activeTab, sidePanel, scripting, storage)
├── vite.config.ts                # Build ESM de background.js + sidepanel/index.html + copia de manifest/iconos
├── vite.content.config.ts        # Build IIFE autocontenido de content.js (sin chunks ni problemas de CSP)
├── vitest.config.ts              # Suite de pruebas unitarias (Vitest + jsdom)
├── public/icons/                 # Iconos PNG (16, 32, 48, 128)
├── src/
│   ├── shared/                   # Tipos y contrato discriminado de mensajería
│   ├── engine/                   # Motor puro sin chrome.*: heurísticas, CSS/XPath/JS, linter, validador,
│   │                             # extractor de texto plano/montos, scraper de página completa y escritor .xlsx nativo
│   ├── content/                  # Overlay Shadow DOM blindado, bloqueo en captura, auto-scroll y picker de ejemplo
│   ├── background/               # Service Worker: sidePanel.open síncrono, inyección activeTab y puente de eventos
│   └── sidepanel/                # UI en 2 pestañas (Scraper → Excel + Inspector), reenvío de atajos y descarga .xlsx
└── tests/                        # Pruebas unitarias y de integración DOM
```

## Compilar y verificar

```bash
pnpm install
pnpm run verify
```

Genera la extensión lista en `dist/`.

## Cargar o actualizar en Chrome (`chrome://extensions`)

1. Abre `chrome://extensions` y activa **Modo de desarrollador**.
2. **Importante si ya la habías cargado antes:** elimina la copia anterior y vuelve a pulsar **Cargar descomprimida** seleccionando `dist/`. Chrome solo registra cambios de `suggested_key` al instalar de nuevo, no con el botón Recargar.
3. Si algún atajo global aparece vacío en el panel (por ejemplo, si otro programa como AMD Adrenalin ocupa la combinación), haz clic en **Atajos** en la esquina superior del Side Panel para asignarlo en `chrome://extensions/shortcuts`.

## Atajos de teclado

### Globales (`chrome.commands`)
- `Alt + Shift + X`: Activar/desactivar el modo inspector en la pestaña actual (además `Alt + X` funciona como respaldo directo dentro de la pestaña conectada y del Side Panel).
- `Alt + Shift + S`: Abrir/enfocar el Side Panel y conectar la pestaña actual.

### Contextuales (activos tanto en la página como en el Side Panel cuando el inspector está encendido)
- **Clic** o `Space`: Congelar/descongelar el elemento bajo el cursor bloqueando eventos de la página.
- `↑` / `↓` / `←` / `→` (con elemento congelado): Navegar Padre / Primer hijo / Hermano anterior / Hermano siguiente.
- `1` / `2` / `3`: Copiar Smart CSS Selector / Relative XPath / JS Snippet.
- `Escape`: Salir del modo inspector y limpiar todos los overlays.

## Flujo recomendado para sacar un Excel

1. Abre la página (ej. bolsa de empleo o listado de precios) y haz clic en el icono de **SelectorLens** en la barra de Chrome (permiso estricto `activeTab`).
2. En la pestaña **Scraper → Excel**, elige la categoría (**Trabajos**, **Montos / Precios**, **Listas / Tarjetas**, **Tablas**, **Contactos**) y pulsa **Escanear página** (o **Scroll + Escanear** si la web carga al bajar).
3. Si la web tiene un formato especial, pulsa **Elegir 1 ejemplo** y haz clic sobre una tarjeta real en la página: detectará automáticamente todas las similares.
4. Desmarca columnas o filas que no quieras (pasa el mouse por una fila o pulsa **Ver** para resaltarla en la página).
5. Pulsa **Descargar Excel (.xlsx)** — o usa **+ Acumular en cola** para juntar varias páginas en un solo Excel.
