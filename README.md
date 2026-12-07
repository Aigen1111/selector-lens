# SelectorLens (Chrome MV3)

Extensión local de Chrome (Manifest V3) en TypeScript + Vite para inspeccionar páginas reales, generar selectores anti-fragilidad orientados a web scraping (Smart CSS, Relative XPath y JS Snippet) y validarlos en vivo desde el Side Panel.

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
│   ├── engine/                   # Motor puro sin dependencia de chrome.* (heurísticas, CSS, XPath, JS, linter, validador)
│   ├── content/                  # Overlay en Shadow DOM, bloqueo en fase de captura y keybinds contextuales
│   ├── background/               # Service Worker: comandos globales, sidePanel.open síncrono e inyección bajo demanda
│   └── sidepanel/                # UI del Side Panel: validador en vivo, linter visual y tarjetas copiables
└── tests/                        # Pruebas unitarias del motor y de integración DOM del inspector
```

## Compilar y verificar

```bash
pnpm install
pnpm run verify
```

`pnpm run verify` ejecuta:
1. `pnpm run test` (Vitest + jsdom)
2. `pnpm run typecheck` (`tsc --noEmit`)
3. `pnpm run build:app` + `pnpm run build:content` → genera la extensión lista en `dist/`.

## Cargar en Chrome (`chrome://extensions`)

1. Abre `chrome://extensions` en Google Chrome.
2. Activa **Modo de desarrollador** (esquina superior derecha).
3. Haz clic en **Cargar descomprimida** (*Load unpacked*) y selecciona la carpeta `dist/`.
4. (Opcional) Revisa o ajusta los atajos en `chrome://extensions/shortcuts`.

## Atajos de teclado

### Globales (`chrome.commands`)
- `Alt + X`: Activar/desactivar modo inspector en la pestaña actual (inyecta `content.js` automáticamente).
- `Alt + Shift + S`: Abrir/enfocar el Side Panel y conectar la pestaña actual.

### Contextuales (solo con el modo inspector encendido)
- **Clic** o `Space`: Congelar/descongelar el elemento bajo el cursor (bloqueando eventos originales de la página en fase de captura).
- `↑` / `↓` / `←` / `→` (con elemento congelado): Navegar al Padre, Primer Hijo, Hermano anterior o Hermano siguiente recalculando selectores al instante.
- `1` / `2` / `3` (con elemento congelado y sin foco en campos editables): Copiar **Smart CSS Selector** / **Relative XPath** / **JS Snippet** al portapapeles con toast visual.
- `Escape`: Salir del modo inspector y limpiar todos los overlays.

## Nota sobre permisos mínimos (`activeTab`)

La extensión no declara `host_permissions` globales ni inyecta scripts en páginas donde no la actives. Si cambias a una pestaña nueva con el Side Panel ya abierto, el panel te indicará que pulses `Alt+X`, `Alt+Shift+S` o el icono de la extensión en la barra para conceder `activeTab` en esa pestaña.
