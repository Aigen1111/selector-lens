import { buildTsv, buildXlsxBytes } from '../engine/xlsxExporter';
import type {
  BackgroundCommandsResponse,
  BackgroundScrapeResponse,
  BackgroundToSidePanelEvent,
  BackgroundValidationResponse,
  SidePanelToBackgroundMessage,
} from '../shared/messages';
import type {
  DomNavDirection,
  InspectorState,
  LintReport,
  PageScrapeResult,
  ScrapeColumn,
  ScrapedGroup,
  ScrapedRow,
  ScraperCategory,
  SelectorBundle,
  SelectorStrategy,
  TabConnectionStatus,
  ValidationResult,
  ValidatorQueryMode,
} from '../shared/types';

const STORAGE_MODE_KEY = 'selectorLensValidatorMode';
const STORAGE_QUEUE_KEY = 'selectorLensExcelQueue';

interface SavedQueue {
  category: ScraperCategory;
  columns: ScrapeColumn[];
  rows: Array<Record<string, string | number | null>>;
}

const CATEGORY_LABELS: Record<ScraperCategory, string> = {
  jobs: 'Trabajos',
  money: 'Montos',
  lists: 'Listas',
  tables: 'Tablas',
  contacts: 'Contactos',
  similar: 'Similares',
};

const STRATEGY_LABELS: Record<SelectorStrategy, string> = {
  testid: 'data-testid',
  id: 'ID estable',
  'semantic-attr': 'Semántico',
  text: 'Texto limpio',
  'stable-class': 'Clase estable',
  'adjacent-sibling': 'Hermano (+)',
  'parent-anchor': 'Ancla padre',
  'structural-path': 'Estructural',
};

const els = {
  connectionPill: document.getElementById('connection-pill') as HTMLSpanElement,
  connectionBanner: document.getElementById('connection-banner') as HTMLElement,
  shortcutsBanner: document.getElementById('shortcuts-banner') as HTMLElement,
  btnOpenShortcuts: document.getElementById('btn-open-shortcuts') as HTMLButtonElement,
  mainTabs: Array.from(document.querySelectorAll<HTMLButtonElement>('.main-tab')),
  viewScraper: document.getElementById('view-scraper') as HTMLElement,
  viewInspector: document.getElementById('view-inspector') as HTMLElement,

  // Scraper UI
  scraperTotalPill: document.getElementById('scraper-total-pill') as HTMLSpanElement,
  catButtons: Array.from(document.querySelectorAll<HTMLButtonElement>('.cat-btn')),
  customSelectorWrap: document.getElementById('custom-selector-wrap') as HTMLDivElement,
  scraperCustomSelector: document.getElementById('scraper-custom-selector') as HTMLInputElement,
  btnScanPage: document.getElementById('btn-scan-page') as HTMLButtonElement,
  btnScrollScan: document.getElementById('btn-scroll-scan') as HTMLButtonElement,
  btnPickExample: document.getElementById('btn-pick-example') as HTMLButtonElement,
  scraperNote: document.getElementById('scraper-note') as HTMLElement,
  scraperGroupsBar: document.getElementById('scraper-groups-bar') as HTMLElement,
  scraperGroupSelector: document.getElementById('scraper-group-selector') as HTMLElement,
  scraperGroupPills: document.getElementById('scraper-group-pills') as HTMLDivElement,
  scraperResultsPanel: document.getElementById('scraper-results-panel') as HTMLElement,
  scraperSelectedCount: document.getElementById('scraper-selected-count') as HTMLSpanElement,
  scraperColumnsList: document.getElementById('scraper-columns-list') as HTMLDivElement,
  scraperFilter: document.getElementById('scraper-filter') as HTMLInputElement,
  btnSelectAll: document.getElementById('btn-select-all') as HTMLButtonElement,
  btnSelectNone: document.getElementById('btn-select-none') as HTMLButtonElement,
  btnSelectInvert: document.getElementById('btn-select-invert') as HTMLButtonElement,
  scraperRowsList: document.getElementById('scraper-rows-list') as HTMLDivElement,
  queuePill: document.getElementById('queue-pill') as HTMLSpanElement,
  btnExportXlsx: document.getElementById('btn-export-xlsx') as HTMLButtonElement,
  btnCopyTsv: document.getElementById('btn-copy-tsv') as HTMLButtonElement,
  btnAddQueue: document.getElementById('btn-add-queue') as HTMLButtonElement,
  btnExportQueue: document.getElementById('btn-export-queue') as HTMLButtonElement,
  btnClearQueue: document.getElementById('btn-clear-queue') as HTMLButtonElement,

  // Inspector UI
  btnToggleInspector: document.getElementById('btn-toggle-inspector') as HTMLButtonElement,
  btnToggleFreeze: document.getElementById('btn-toggle-freeze') as HTMLButtonElement,
  inspectorStateBadge: document.getElementById('inspector-state-badge') as HTMLSpanElement,
  emptySelection: document.getElementById('empty-selection') as HTMLDivElement,
  selectionContent: document.getElementById('selection-content') as HTMLDivElement,
  elIdentity: document.getElementById('el-identity') as HTMLElement,
  elDims: document.getElementById('el-dims') as HTMLSpanElement,
  elBreadcrumb: document.getElementById('el-breadcrumb') as HTMLDivElement,
  elIgnored: document.getElementById('el-ignored') as HTMLDivElement,
  domNavButtons: Array.from(document.querySelectorAll<HTMLButtonElement>('[data-nav]')),
  bundleWarnings: document.getElementById('bundle-warnings') as HTMLDivElement,
  plainMoneyBadge: document.getElementById('plain-money-badge') as HTMLSpanElement,
  plainFields: document.getElementById('plain-fields') as HTMLDListElement,
  plainTextOutput: document.getElementById('plain-text-output') as HTMLPreElement,
  btnDetectSimilar: document.getElementById('btn-detect-similar') as HTMLButtonElement,
  btnCopyPlain: document.getElementById('btn-copy-plain') as HTMLButtonElement,
  cssStrategy: document.getElementById('css-strategy') as HTMLSpanElement,
  cssMatches: document.getElementById('css-matches') as HTMLSpanElement,
  cssLint: document.getElementById('css-lint') as HTMLSpanElement,
  cssOutput: document.getElementById('css-output') as HTMLPreElement,
  btnTestCss: document.getElementById('btn-test-css') as HTMLButtonElement,
  btnCopyCss: document.getElementById('btn-copy-css') as HTMLButtonElement,
  xpathStrategy: document.getElementById('xpath-strategy') as HTMLSpanElement,
  xpathMatches: document.getElementById('xpath-matches') as HTMLSpanElement,
  xpathLint: document.getElementById('xpath-lint') as HTMLSpanElement,
  xpathOutput: document.getElementById('xpath-output') as HTMLPreElement,
  btnTestXpath: document.getElementById('btn-test-xpath') as HTMLButtonElement,
  btnCopyXpath: document.getElementById('btn-copy-xpath') as HTMLButtonElement,
  jsOutput: document.getElementById('js-output') as HTMLPreElement,
  btnCopyJs: document.getElementById('btn-copy-js') as HTMLButtonElement,

  // Validator UI
  modeButtons: Array.from(document.querySelectorAll<HTMLButtonElement>('.mode-btn')),
  validatorInput: document.getElementById('validator-input') as HTMLTextAreaElement,
  btnClearValidator: document.getElementById('btn-clear-validator') as HTMLButtonElement,
  validatorCount: document.getElementById('validator-count') as HTMLSpanElement,
  validatorModeBadge: document.getElementById('validator-mode-badge') as HTMLSpanElement,
  validatorLintPill: document.getElementById('validator-lint-pill') as HTMLSpanElement,
  btnValidatorToScraper: document.getElementById('btn-validator-to-scraper') as HTMLButtonElement,
  validatorError: document.getElementById('validator-error') as HTMLDivElement,
  validatorLintList: document.getElementById('validator-lint-list') as HTMLUListElement,
  validatorSamples: document.getElementById('validator-samples') as HTMLDivElement,

  kbdInspector: document.getElementById('kbd-inspector') as HTMLElement,
  kbdPanel: document.getElementById('kbd-panel') as HTMLElement,
  toast: document.getElementById('sp-toast') as HTMLDivElement,
};

let activeTabView: 'scraper' | 'inspector' = 'scraper';
let currentStatus: TabConnectionStatus = {
  connected: false,
  tabId: null,
  url: null,
  title: null,
  reason: 'needs-activation',
  inspector: { active: false, frozen: false, pickingExample: false, bundle: null },
};

let activeCategory: ScraperCategory = 'jobs';
let currentScrape: PageScrapeResult | null = null;
let activeGroupId: string | null = null;
let selectedRowIds = new Set<string>();
let enabledColumnKeys = new Set<string>();
let excelQueue: SavedQueue | null = null;
let scanningBusy = false;

let validatorMode: ValidatorQueryMode = 'auto';
let validateTimer: number | null = null;
let toastTimer: number | null = null;

function sendBg<T>(msg: SidePanelToBackgroundMessage): Promise<T> {
  return chrome.runtime.sendMessage(msg) as Promise<T>;
}

function showToast(message: string, kind: 'info' | 'success' | 'warn' = 'success'): void {
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
  }
  els.toast.textContent = message;
  els.toast.classList.toggle('is-warn', kind === 'warn');
  els.toast.classList.add('is-visible');
  toastTimer = window.setTimeout(() => {
    els.toast.classList.remove('is-visible');
    toastTimer = null;
  }, 1900);
}

async function copyToClipboard(text: string, label: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    showToast(`Copiado ${label}`, 'success');
  } catch {
    showToast(`No se pudo copiar ${label}`, 'warn');
  }
}

function setPill(el: HTMLElement, text: string, variant: string): void {
  el.textContent = text;
  el.className = `pill ${variant}`;
}

function createStrong(text: string): HTMLElement {
  const strong = document.createElement('strong');
  strong.textContent = text;
  return strong;
}

function formatMatchCount(count: number): { label: string; pillClass: string } {
  if (count === 1) return { label: '1 of 1', pillClass: 'pill-safe' };
  if (count === 0) return { label: '0 of 0', pillClass: 'pill-muted' };
  return { label: `${count} matches`, pillClass: 'pill-info' };
}

function formatLintBadge(lint: LintReport): { label: string; pillClass: string } {
  if (lint.level === 'safe') return { label: `Robusto · ${lint.score}`, pillClass: 'pill-safe' };
  if (lint.level === 'warn') return { label: `Alerta · ${lint.score}`, pillClass: 'pill-warn' };
  return { label: `Frágil · ${lint.score}`, pillClass: 'pill-danger' };
}

function switchMainTab(tab: 'scraper' | 'inspector'): void {
  activeTabView = tab;
  for (const btn of els.mainTabs) {
    const isTarget = btn.dataset.tab === tab;
    btn.classList.toggle('is-active', isTarget);
    btn.setAttribute('aria-selected', String(isTarget));
  }
  els.viewScraper.classList.toggle('is-hidden', tab !== 'scraper');
  els.viewInspector.classList.toggle('is-hidden', tab !== 'inspector');
}

/* ==================== Connection & Shortcuts ==================== */

function renderConnectionStatus(status: TabConnectionStatus): void {
  currentStatus = status;

  if (status.connected) {
    setPill(els.connectionPill, 'Conectada', 'pill-safe');
    els.connectionBanner.classList.add('is-hidden');
  } else if (status.reason === 'restricted-url') {
    setPill(els.connectionPill, 'Restringida', 'pill-danger');
    els.connectionBanner.className = 'banner banner-danger';
    els.connectionBanner.textContent =
      'Chrome bloquea extensiones en páginas internas (chrome://, Web Store o PDFs). Abre una web http:// o https://.';
  } else {
    setPill(els.connectionPill, 'Sin activar', 'pill-warn');
    els.connectionBanner.className = 'banner banner-warn';
    els.connectionBanner.replaceChildren();
    els.connectionBanner.append(
      'Esta pestaña aún no tiene permiso activeTab. Haz clic en el ',
      createStrong('icono de SelectorLens'),
      ' en la barra de Chrome o pulsa ',
      createStrong(els.kbdInspector.textContent || 'Alt+Shift+X'),
      ' para conectarla.',
    );

    const actions = document.createElement('div');
    actions.className = 'banner-actions';
    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'btn btn-mini';
    retryBtn.textContent = 'Reintentar conexión';
    retryBtn.addEventListener('click', () => {
      void sendBg<TabConnectionStatus>({ type: 'BG_GET_TAB_STATUS' }).then(renderConnectionStatus);
    });
    actions.appendChild(retryBtn);
    els.connectionBanner.appendChild(actions);
  }

  updateScraperButtonsDisabled();
  renderInspectorState(status.inspector);
}

async function loadCommandShortcuts(): Promise<void> {
  try {
    const res = await sendBg<BackgroundCommandsResponse>({ type: 'BG_GET_COMMANDS' });
    const inspectorCmd = res.commands.find((c) => c.name === 'toggle-inspector');
    const panelCmd = res.commands.find((c) => c.name === 'open-side-panel');

    const inspectorKey = inspectorCmd?.shortcut || '';
    const panelKey = panelCmd?.shortcut || '';

    els.kbdInspector.textContent = inspectorKey || 'Sin asignar';
    els.kbdPanel.textContent = panelKey || 'Sin asignar';
    if (!currentStatus.inspector.active) {
      els.btnToggleInspector.textContent = inspectorKey
        ? `Inspeccionar (${inspectorKey})`
        : 'Inspeccionar (Alt+X)';
    }

    if (!inspectorKey || !panelKey) {
      els.shortcutsBanner.className = 'banner banner-info';
      els.shortcutsBanner.replaceChildren();
      els.shortcutsBanner.append(
        'Chrome dejó algún atajo global vacío (suele ocurrir al recargar una extensión o si otro programa ocupa la tecla). ',
      );
      const fixBtn = document.createElement('button');
      fixBtn.type = 'button';
      fixBtn.className = 'btn-link';
      fixBtn.textContent = 'Asignar en chrome://extensions/shortcuts';
      fixBtn.addEventListener('click', () => {
        void sendBg({ type: 'BG_OPEN_SHORTCUTS_PAGE' });
      });
      els.shortcutsBanner.appendChild(fixBtn);
    } else {
      els.shortcutsBanner.classList.add('is-hidden');
    }
  } catch {
    // Ignorar si chrome.commands no respondió
  }
}

/* ==================== Scraper & Excel Logic ==================== */

function getActiveGroup(): ScrapedGroup | null {
  if (!currentScrape || !activeGroupId) {
    return null;
  }
  return currentScrape.groups.find((g) => g.id === activeGroupId) ?? currentScrape.groups[0] ?? null;
}

function getFilteredRows(group: ScrapedGroup): ScrapedRow[] {
  const term = els.scraperFilter.value.trim().toLowerCase();
  if (!term) {
    return group.rows;
  }
  return group.rows.filter((row) => {
    const haystack = [
      row.title,
      row.subtitle,
      row.badge,
      row.link,
      ...Object.values(row.values).map((v) => (v === null ? '' : String(v))),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(term);
  });
}

function getSelectedRowsForActiveGroup(): ScrapedRow[] {
  const group = getActiveGroup();
  if (!group) {
    return [];
  }
  return group.rows.filter((r) => selectedRowIds.has(r.id));
}

function getEnabledColumns(group: ScrapedGroup): ScrapeColumn[] {
  const chosen = group.columns.filter((c) => enabledColumnKeys.has(c.key));
  return chosen.length > 0 ? chosen : group.columns.slice(0, 1);
}

function updateScraperButtonsDisabled(): void {
  const canRun = currentStatus.connected && !scanningBusy;
  els.btnScanPage.disabled = !canRun;
  els.btnScrollScan.disabled = !canRun;
  els.btnPickExample.disabled = !canRun;
  els.btnScanPage.textContent = scanningBusy ? 'Escaneando…' : 'Escanear página';
  els.btnPickExample.classList.toggle('is-active', currentStatus.inspector.pickingExample);
}

function applyScrapeResult(scrape: PageScrapeResult): void {
  currentScrape = scrape;
  activeGroupId = scrape.activeGroupId ?? scrape.groups[0]?.id ?? null;

  if (scrape.note) {
    els.scraperNote.className = 'banner banner-warn';
    els.scraperNote.textContent = scrape.note;
  } else {
    els.scraperNote.classList.add('is-hidden');
  }

  const group = getActiveGroup();
  if (!group) {
    setPill(els.scraperTotalPill, '0 resultados', 'pill-warn');
    els.scraperGroupsBar.classList.add('is-hidden');
    els.scraperResultsPanel.classList.add('is-hidden');
    updateExportState();
    return;
  }

  selectGroup(group.id);
}

function selectGroup(groupId: string): void {
  if (!currentScrape) {
    return;
  }
  const group = currentScrape.groups.find((g) => g.id === groupId);
  if (!group) {
    return;
  }

  activeGroupId = group.id;
  selectedRowIds = new Set(group.rows.map((r) => r.id));
  enabledColumnKeys = new Set(
    group.columns.filter((c) => c.defaultEnabled).map((c) => c.key),
  );
  if (enabledColumnKeys.size === 0 && group.columns.length > 0) {
    enabledColumnKeys.add(group.columns[0].key);
  }

  setPill(els.scraperTotalPill, `${group.rows.length} detectados`, 'pill-safe');

  // Render grupos si hay más de uno o mostrar el selector detectado
  els.scraperGroupsBar.classList.remove('is-hidden');
  els.scraperGroupSelector.textContent = group.selector;
  els.scraperGroupPills.replaceChildren();
  for (const g of currentScrape.groups) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `chip is-group${g.id === group.id ? ' is-active' : ''}`;
    chip.textContent = g.label;
    chip.addEventListener('click', () => {
      selectGroup(g.id);
      if (currentStatus.connected) {
        void sendBg({ type: 'BG_HIGHLIGHT_SCRAPED_ROW', groupId: g.id, domIndex: null });
      }
    });
    els.scraperGroupPills.appendChild(chip);
  }

  els.scraperResultsPanel.classList.remove('is-hidden');
  renderColumnChips(group);
  renderScrapedRows(group);
  updateExportState();
}

function renderColumnChips(group: ScrapedGroup): void {
  els.scraperColumnsList.replaceChildren();
  for (const col of group.columns) {
    const active = enabledColumnKeys.has(col.key);
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `chip${active ? ' is-active' : ''}`;
    chip.textContent = `${active ? '✓' : '+'} ${col.label}`;
    chip.addEventListener('click', () => {
      if (enabledColumnKeys.has(col.key)) {
        if (enabledColumnKeys.size <= 1) {
          showToast('Deja al menos 1 columna activa para exportar', 'warn');
          return;
        }
        enabledColumnKeys.delete(col.key);
      } else {
        enabledColumnKeys.add(col.key);
      }
      renderColumnChips(group);
    });
    els.scraperColumnsList.appendChild(chip);
  }
}

function renderScrapedRows(group: ScrapedGroup): void {
  const visibleRows = getFilteredRows(group);
  els.scraperRowsList.replaceChildren();

  if (visibleRows.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'Ninguna fila coincide con el filtro actual.';
    els.scraperRowsList.appendChild(empty);
    updateExportState();
    return;
  }

  const fragment = document.createDocumentFragment();

  for (const row of visibleRows) {
    const checked = selectedRowIds.has(row.id);

    const card = document.createElement('div');
    card.className = `row-card${checked ? '' : ' is-unchecked'}`;
    card.setAttribute('role', 'listitem');

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'row-check';
    checkbox.checked = checked;
    checkbox.setAttribute('aria-label', `Seleccionar ${row.title}`);

    const toggleRow = (): void => {
      if (selectedRowIds.has(row.id)) {
        selectedRowIds.delete(row.id);
      } else {
        selectedRowIds.add(row.id);
      }
      const nowChecked = selectedRowIds.has(row.id);
      checkbox.checked = nowChecked;
      card.classList.toggle('is-unchecked', !nowChecked);
      updateExportState();
    };

    checkbox.addEventListener('change', toggleRow);

    const body = document.createElement('div');
    body.className = 'row-body';
    body.addEventListener('click', toggleRow);

    const titleLine = document.createElement('div');
    titleLine.className = 'row-title-line';

    const titleSpan = document.createElement('span');
    titleSpan.className = 'row-title';
    titleSpan.textContent = row.title || '(Sin título)';
    titleLine.appendChild(titleSpan);

    if (row.badge) {
      const badge = document.createElement('span');
      badge.className = 'pill pill-safe';
      badge.textContent = row.badge;
      titleLine.appendChild(badge);
    }

    body.appendChild(titleLine);

    if (row.subtitle) {
      const sub = document.createElement('div');
      sub.className = 'row-subtitle';
      sub.textContent = row.subtitle;
      body.appendChild(sub);
    }

    if (row.link) {
      const linkLine = document.createElement('div');
      linkLine.className = 'row-link-hint';
      linkLine.textContent = row.link;
      body.appendChild(linkLine);
    }

    const locateBtn = document.createElement('button');
    locateBtn.type = 'button';
    locateBtn.className = 'btn btn-mini';
    locateBtn.textContent = 'Ver';
    locateBtn.title = 'Desplazar la página y resaltar este elemento';
    locateBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (currentStatus.connected) {
        void sendBg({
          type: 'BG_HIGHLIGHT_SCRAPED_ROW',
          groupId: group.id,
          domIndex: row.domIndex,
          scroll: true,
        });
      }
    });

    card.addEventListener('mouseenter', () => {
      if (currentStatus.connected) {
        void sendBg({
          type: 'BG_HIGHLIGHT_SCRAPED_ROW',
          groupId: group.id,
          domIndex: row.domIndex,
          scroll: false,
        });
      }
    });

    card.append(checkbox, body, locateBtn);
    fragment.appendChild(card);
  }

  els.scraperRowsList.appendChild(fragment);
  updateExportState();
}

function updateExportState(): void {
  const group = getActiveGroup();
  const total = group?.rows.length ?? 0;
  const selectedCount = group ? getSelectedRowsForActiveGroup().length : 0;

  setPill(
    els.scraperSelectedCount,
    `${selectedCount} / ${total} seleccionados`,
    selectedCount > 0 ? 'pill-safe' : 'pill-muted',
  );

  els.btnExportXlsx.disabled = selectedCount === 0;
  els.btnExportXlsx.textContent =
    selectedCount > 0 ? `Descargar Excel (${selectedCount} filas)` : 'Descargar Excel (.xlsx)';
  els.btnCopyTsv.disabled = selectedCount === 0;
  els.btnAddQueue.disabled = selectedCount === 0;

  const qCount = excelQueue?.rows.length ?? 0;
  setPill(els.queuePill, `Cola: ${qCount}`, qCount > 0 ? 'pill-info' : 'pill-muted');
  els.btnExportQueue.classList.toggle('is-hidden', qCount === 0);
  els.btnExportQueue.textContent = `Exportar cola (${qCount} filas .xlsx)`;
  els.btnClearQueue.classList.toggle('is-hidden', qCount === 0);
}

function downloadXlsxFile(
  category: ScraperCategory,
  columns: ScrapeColumn[],
  rows: Array<Record<string, string | number | null>>,
): void {
  const sheetName = CATEGORY_LABELS[category] || 'Datos';
  const bytes = buildXlsxBytes({ sheetName, columns, rows });
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const filename = `selectorlens-${category}-${stamp}.xlsx`;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);

  showToast(`Excel descargado: ${filename} (${rows.length} filas)`, 'success');
}

async function saveQueueToStorage(): Promise<void> {
  try {
    if (excelQueue) {
      await chrome.storage.local.set({ [STORAGE_QUEUE_KEY]: excelQueue });
    } else {
      await chrome.storage.local.remove(STORAGE_QUEUE_KEY);
    }
  } catch {
    // Ignorar errores de cuota
  }
}

async function runScrape(withScroll: boolean): Promise<void> {
  if (!currentStatus.connected) {
    showToast('Primero conecta esta pestaña con el icono de SelectorLens', 'warn');
    return;
  }

  scanningBusy = true;
  updateScraperButtonsDisabled();

  try {
    const customSelector =
      activeCategory === 'similar' ? els.scraperCustomSelector.value.trim() : undefined;
    const response = await sendBg<BackgroundScrapeResponse>(
      withScroll
        ? {
            type: 'BG_SCROLL_AND_SCRAPE',
            category: activeCategory,
            customSelector,
            steps: 5,
          }
        : {
            type: 'BG_SCRAPE_PAGE',
            category: activeCategory,
            customSelector,
          },
    );

    if (response.ok) {
      applyScrapeResult(response.scrape);
      const count = response.scrape.groups[0]?.rows.length ?? 0;
      if (count > 0) {
        showToast(`${count} resultados listos para elegir y exportar`, 'success');
      }
    } else {
      renderConnectionStatus(response.status);
      showToast(response.error ?? 'No se pudo escanear la pestaña', 'warn');
    }
  } finally {
    scanningBusy = false;
    updateScraperButtonsDisabled();
  }
}

/* ==================== Inspector & Live Validator ==================== */

function renderInspectorState(state: InspectorState): void {
  currentStatus.inspector = state;

  els.btnToggleInspector.disabled = !currentStatus.connected;
  els.btnToggleInspector.classList.toggle('is-active', state.active);
  const kbd = els.kbdInspector.textContent && els.kbdInspector.textContent !== 'Sin asignar'
    ? els.kbdInspector.textContent
    : 'Alt+X';
  els.btnToggleInspector.textContent = state.active
    ? 'Detener inspector (Esc)'
    : `Inspeccionar (${kbd})`;

  els.btnToggleFreeze.disabled = !currentStatus.connected || !state.active;
  els.btnToggleFreeze.classList.toggle('is-frozen', state.frozen);
  els.btnToggleFreeze.textContent = state.frozen ? 'Descongelar (Space)' : 'Congelar (Space)';

  els.btnPickExample.classList.toggle('is-active', state.pickingExample);

  if (!state.active) {
    setPill(els.inspectorStateBadge, 'Inactivo', 'pill-muted');
  } else if (state.pickingExample) {
    setPill(els.inspectorStateBadge, 'Eligiendo ejemplo', 'pill-warn');
  } else if (state.frozen) {
    setPill(els.inspectorStateBadge, 'Congelado', 'pill-warn');
  } else {
    setPill(els.inspectorStateBadge, 'Hover en vivo', 'pill-info');
  }

  if (!state.bundle) {
    els.emptySelection.classList.remove('is-hidden');
    els.selectionContent.classList.add('is-hidden');
    return;
  }

  els.emptySelection.classList.add('is-hidden');
  els.selectionContent.classList.remove('is-hidden');
  renderBundle(state.bundle, state.frozen);
}

function renderBundle(bundle: SelectorBundle, frozen: boolean): void {
  const { element, extracted } = bundle;
  const idPart = element.id ? `#${element.id}` : '';
  const clsPart =
    element.stableClasses.length > 0 ? `.${element.stableClasses.slice(0, 3).join('.')}` : '';

  els.elIdentity.textContent = `<${element.tag}${idPart}${clsPart}>`;
  els.elDims.textContent = `${element.dimensions.width} × ${element.dimensions.height} px`;
  els.elBreadcrumb.textContent = element.breadcrumb.join(' › ');

  if (element.ignoredClasses.length > 0) {
    els.elIgnored.classList.remove('is-hidden');
    const preview = element.ignoredClasses.slice(0, 4).join(', ');
    const more = element.ignoredClasses.length > 4 ? ` (+${element.ignoredClasses.length - 4})` : '';
    els.elIgnored.textContent = `Clases dinámicas/estado ignoradas: ${preview}${more}`;
  } else {
    els.elIgnored.classList.add('is-hidden');
  }

  const navMap: Record<DomNavDirection, boolean> = {
    up: frozen && element.nav.hasParent,
    down: frozen && element.nav.hasFirstChild,
    left: frozen && element.nav.hasPrevSibling,
    right: frozen && element.nav.hasNextSibling,
  };
  for (const btn of els.domNavButtons) {
    const dir = btn.dataset.nav as DomNavDirection;
    btn.disabled = !navMap[dir];
  }

  if (bundle.warnings.length > 0) {
    els.bundleWarnings.classList.remove('is-hidden');
    els.bundleWarnings.textContent = bundle.warnings.join(' ');
  } else {
    els.bundleWarnings.classList.add('is-hidden');
  }

  // Datos en texto plano extraído (sin HTML)
  if (extracted.money.length > 0) {
    els.plainMoneyBadge.classList.remove('is-hidden');
    els.plainMoneyBadge.textContent = extracted.money[0].raw;
  } else {
    els.plainMoneyBadge.classList.add('is-hidden');
  }

  if (extracted.fields.length > 0) {
    els.plainFields.classList.remove('is-hidden');
    els.plainFields.replaceChildren();
    for (const field of extracted.fields) {
      const dt = document.createElement('dt');
      dt.textContent = `${field.label}:`;
      const dd = document.createElement('dd');
      dd.textContent = field.value;
      els.plainFields.append(dt, dd);
    }
  } else {
    els.plainFields.classList.add('is-hidden');
  }

  els.plainTextOutput.textContent = extracted.plainText || '(Elemento sin texto visible)';
  els.btnDetectSimilar.textContent =
    bundle.similarCount >= 2
      ? `Detectar ${bundle.similarCount} similares → Excel`
      : 'Enviar al Scraper → Excel';

  // Smart CSS
  setPill(els.cssStrategy, STRATEGY_LABELS[bundle.css.strategy], 'pill-muted');
  const cssMatch = formatMatchCount(bundle.css.matchCount);
  setPill(els.cssMatches, cssMatch.label, cssMatch.pillClass);
  const cssLint = formatLintBadge(bundle.css.lint);
  setPill(els.cssLint, cssLint.label, cssLint.pillClass);
  els.cssOutput.textContent = bundle.css.selector;

  // Relative XPath
  setPill(els.xpathStrategy, STRATEGY_LABELS[bundle.xpath.strategy], 'pill-muted');
  const xpathMatch = formatMatchCount(bundle.xpath.matchCount);
  setPill(els.xpathMatches, xpathMatch.label, xpathMatch.pillClass);
  const xpathLint = formatLintBadge(bundle.xpath.lint);
  setPill(els.xpathLint, xpathLint.label, xpathLint.pillClass);
  els.xpathOutput.textContent = bundle.xpath.selector;

  // JS Snippet
  els.jsOutput.textContent = bundle.jsSnippet;
}

function renderValidationResult(result: ValidationResult): void {
  els.validatorModeBadge.textContent = result.detectedMode.toUpperCase();

  if (!result.query) {
    setPill(els.validatorCount, '0 of 0', 'pill-muted');
    els.validatorLintPill.classList.add('is-hidden');
    els.validatorError.classList.add('is-hidden');
    els.validatorLintList.classList.add('is-hidden');
    els.validatorSamples.classList.add('is-hidden');
    els.btnValidatorToScraper.classList.add('is-hidden');
    return;
  }

  if (!result.valid) {
    setPill(els.validatorCount, 'Error', 'pill-danger');
    els.validatorError.classList.remove('is-hidden');
    els.validatorError.textContent = result.error ?? 'Sintaxis de selector inválida';
    els.validatorSamples.classList.add('is-hidden');
    els.btnValidatorToScraper.classList.add('is-hidden');
  } else {
    els.validatorError.classList.add('is-hidden');
    const formatted = formatMatchCount(result.matchCount);
    setPill(els.validatorCount, formatted.label, formatted.pillClass);
    els.btnValidatorToScraper.classList.toggle('is-hidden', result.matchCount === 0);

    if (result.sampleTexts.length > 0) {
      els.validatorSamples.classList.remove('is-hidden');
      els.validatorSamples.replaceChildren();
      result.sampleTexts.forEach((sample, idx) => {
        const row = document.createElement('div');
        row.className = 'sample-row';
        row.textContent = `#${idx + 1} ${sample}`;
        els.validatorSamples.appendChild(row);
      });
    } else {
      els.validatorSamples.classList.add('is-hidden');
    }
  }

  const lintBadge = formatLintBadge(result.lint);
  els.validatorLintPill.classList.remove('is-hidden');
  setPill(els.validatorLintPill, lintBadge.label, lintBadge.pillClass);

  if (result.lint.issues.length > 0) {
    els.validatorLintList.classList.remove('is-hidden');
    els.validatorLintList.replaceChildren();
    for (const issue of result.lint.issues) {
      const li = document.createElement('li');
      li.className = `lint-item is-${issue.severity}`;
      li.textContent = issue.message;
      const tip = document.createElement('small');
      tip.textContent = issue.suggestion;
      li.appendChild(tip);
      els.validatorLintList.appendChild(li);
    }
  } else {
    els.validatorLintList.classList.add('is-hidden');
  }
}

async function runLiveValidation(): Promise<void> {
  const query = els.validatorInput.value;
  if (!query.trim()) {
    renderValidationResult({
      query: '',
      detectedMode: validatorMode === 'xpath' ? 'xpath' : 'css',
      valid: true,
      matchCount: 0,
      lint: { level: 'safe', score: 100, issues: [] },
      sampleTexts: [],
    });
    if (currentStatus.connected) {
      await sendBg({ type: 'BG_CLEAR_VALIDATION' });
    }
    return;
  }

  const response = await sendBg<BackgroundValidationResponse>({
    type: 'BG_VALIDATE_SELECTOR',
    query,
    mode: validatorMode,
  });

  if (response.ok) {
    renderValidationResult(response.result);
  } else {
    renderConnectionStatus(response.status);
    setPill(els.validatorCount, 'Sin conexión', 'pill-warn');
    els.validatorError.classList.remove('is-hidden');
    els.validatorError.textContent =
      response.error ?? 'Conecta esta pestaña primero haciendo clic en el icono de SelectorLens.';
  }
}

function scheduleValidation(): void {
  if (validateTimer !== null) {
    window.clearTimeout(validateTimer);
  }
  validateTimer = window.setTimeout(() => {
    validateTimer = null;
    void runLiveValidation();
  }, 110);
}

function setValidatorMode(mode: ValidatorQueryMode): void {
  validatorMode = mode;
  for (const btn of els.modeButtons) {
    btn.classList.toggle('is-active', btn.dataset.mode === mode);
  }
  void chrome.storage.local.set({ [STORAGE_MODE_KEY]: mode }).catch(() => {});
  if (els.validatorInput.value.trim()) {
    void runLiveValidation();
  }
}

function isTypingInSidePanel(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select';
}

/* ==================== Event Wiring ==================== */

function bindEvents(): void {
  // Pestañas principales
  for (const btn of els.mainTabs) {
    btn.addEventListener('click', () => {
      switchMainTab(btn.dataset.tab as 'scraper' | 'inspector');
    });
  }

  els.btnOpenShortcuts.addEventListener('click', () => {
    void sendBg({ type: 'BG_OPEN_SHORTCUTS_PAGE' });
  });

  // Categorías del Scraper
  for (const btn of els.catButtons) {
    btn.addEventListener('click', () => {
      activeCategory = btn.dataset.category as ScraperCategory;
      for (const b of els.catButtons) {
        b.classList.toggle('is-active', b === btn);
      }
      els.customSelectorWrap.classList.toggle('is-hidden', activeCategory !== 'similar');
    });
  }

  els.btnScanPage.addEventListener('click', () => {
    void runScrape(false);
  });

  els.btnScrollScan.addEventListener('click', () => {
    void runScrape(true);
  });

  els.btnPickExample.addEventListener('click', () => {
    void sendBg<TabConnectionStatus>({ type: 'BG_START_PICK_EXAMPLE' }).then((status) => {
      renderConnectionStatus(status);
      if (status.connected) {
        showToast('Haz clic en 1 tarjeta o dato en la página', 'info');
      }
    });
  });

  els.scraperFilter.addEventListener('input', () => {
    const group = getActiveGroup();
    if (group) renderScrapedRows(group);
  });

  els.btnSelectAll.addEventListener('click', () => {
    const group = getActiveGroup();
    if (!group) return;
    for (const row of getFilteredRows(group)) {
      selectedRowIds.add(row.id);
    }
    renderScrapedRows(group);
  });

  els.btnSelectNone.addEventListener('click', () => {
    const group = getActiveGroup();
    if (!group) return;
    for (const row of getFilteredRows(group)) {
      selectedRowIds.delete(row.id);
    }
    renderScrapedRows(group);
  });

  els.btnSelectInvert.addEventListener('click', () => {
    const group = getActiveGroup();
    if (!group) return;
    for (const row of getFilteredRows(group)) {
      if (selectedRowIds.has(row.id)) selectedRowIds.delete(row.id);
      else selectedRowIds.add(row.id);
    }
    renderScrapedRows(group);
  });

  els.btnExportXlsx.addEventListener('click', () => {
    const group = getActiveGroup();
    if (!group) return;
    const rows = getSelectedRowsForActiveGroup();
    if (rows.length === 0) return;
    const cols = getEnabledColumns(group);
    downloadXlsxFile(
      currentScrape?.category ?? activeCategory,
      cols,
      rows.map((r) => r.values),
    );
  });

  els.btnCopyTsv.addEventListener('click', () => {
    const group = getActiveGroup();
    if (!group) return;
    const rows = getSelectedRowsForActiveGroup();
    if (rows.length === 0) return;
    const cols = getEnabledColumns(group);
    const tsv = buildTsv(
      cols,
      rows.map((r) => r.values),
    );
    void copyToClipboard(tsv, `tabla TSV (${rows.length} filas)`);
  });

  els.btnAddQueue.addEventListener('click', () => {
    const group = getActiveGroup();
    if (!group) return;
    const selected = getSelectedRowsForActiveGroup();
    if (selected.length === 0) return;
    const cols = getEnabledColumns(group);
    const category = currentScrape?.category ?? activeCategory;

    if (!excelQueue) {
      excelQueue = {
        category,
        columns: cols,
        rows: selected.map((r) => ({ ...r.values })),
      };
    } else {
      // Combinar columnas nuevas si las hubiera y deduplicar filas idénticas
      const existingKeys = new Set(excelQueue.columns.map((c) => c.key));
      for (const col of cols) {
        if (!existingKeys.has(col.key)) {
          excelQueue.columns.push(col);
          existingKeys.add(col.key);
        }
      }
      const existingFingerprints = new Set(excelQueue.rows.map((r) => JSON.stringify(r)));
      let added = 0;
      for (const row of selected) {
        const fp = JSON.stringify(row.values);
        if (!existingFingerprints.has(fp)) {
          excelQueue.rows.push({ ...row.values });
          existingFingerprints.add(fp);
          added += 1;
        }
      }
      showToast(
        added > 0
          ? `+${added} filas añadidas a la cola (total: ${excelQueue.rows.length})`
          : 'Esas filas ya estaban en la cola',
        added > 0 ? 'success' : 'info',
      );
      void saveQueueToStorage();
      updateExportState();
      return;
    }

    showToast(`Guardadas ${excelQueue.rows.length} filas en la cola multi-página`, 'success');
    void saveQueueToStorage();
    updateExportState();
  });

  els.btnExportQueue.addEventListener('click', () => {
    if (!excelQueue || excelQueue.rows.length === 0) return;
    downloadXlsxFile(excelQueue.category, excelQueue.columns, excelQueue.rows);
  });

  els.btnClearQueue.addEventListener('click', () => {
    excelQueue = null;
    void saveQueueToStorage();
    updateExportState();
    showToast('Cola vaciada', 'info');
  });

  // Inspector controls
  els.btnToggleInspector.addEventListener('click', () => {
    void sendBg<TabConnectionStatus>({ type: 'BG_TOGGLE_INSPECTOR' }).then(renderConnectionStatus);
  });

  els.btnToggleFreeze.addEventListener('click', () => {
    void sendBg<TabConnectionStatus>({ type: 'BG_TOGGLE_FREEZE' }).then(renderConnectionStatus);
  });

  for (const btn of els.domNavButtons) {
    btn.addEventListener('click', () => {
      const direction = btn.dataset.nav as DomNavDirection;
      void sendBg<TabConnectionStatus>({ type: 'BG_NAVIGATE_DOM', direction }).then(
        renderConnectionStatus,
      );
    });
  }

  els.btnCopyPlain.addEventListener('click', () => {
    const plain = currentStatus.inspector.bundle?.extracted.plainText;
    if (plain) void copyToClipboard(plain, 'texto plano');
  });

  els.btnDetectSimilar.addEventListener('click', () => {
    void sendBg<BackgroundScrapeResponse>({ type: 'BG_SCRAPE_SIMILAR_FROM_CURRENT' }).then(
      (res) => {
        if (res.ok) {
          applyScrapeResult(res.scrape);
          switchMainTab('scraper');
          const count = res.scrape.groups[0]?.rows.length ?? 0;
          showToast(`${count} elementos cargados en Scraper → Excel`, 'success');
        } else {
          renderConnectionStatus(res.status);
          showToast(res.error ?? 'No se pudieron detectar similares', 'warn');
        }
      },
    );
  });

  for (const btn of els.modeButtons) {
    btn.addEventListener('click', () => {
      setValidatorMode(btn.dataset.mode as ValidatorQueryMode);
    });
  }

  els.validatorInput.addEventListener('input', scheduleValidation);

  els.btnClearValidator.addEventListener('click', () => {
    els.validatorInput.value = '';
    void runLiveValidation();
    els.validatorInput.focus();
  });

  els.btnValidatorToScraper.addEventListener('click', () => {
    const query = els.validatorInput.value.trim();
    if (!query) return;
    activeCategory = 'similar';
    for (const b of els.catButtons) {
      b.classList.toggle('is-active', b.dataset.category === 'similar');
    }
    els.customSelectorWrap.classList.remove('is-hidden');
    els.scraperCustomSelector.value = query;
    switchMainTab('scraper');
    void runScrape(false);
  });

  els.btnTestCss.addEventListener('click', () => {
    const sel = currentStatus.inspector.bundle?.css.selector;
    if (!sel) return;
    els.validatorInput.value = sel;
    setValidatorMode('css');
    void runLiveValidation();
  });

  els.btnTestXpath.addEventListener('click', () => {
    const sel = currentStatus.inspector.bundle?.xpath.selector;
    if (!sel) return;
    els.validatorInput.value = sel;
    setValidatorMode('xpath');
    void runLiveValidation();
  });

  els.btnCopyCss.addEventListener('click', () => {
    const sel = currentStatus.inspector.bundle?.css.selector;
    if (sel) void copyToClipboard(sel, '[1] Smart CSS Selector');
  });

  els.btnCopyXpath.addEventListener('click', () => {
    const sel = currentStatus.inspector.bundle?.xpath.selector;
    if (sel) void copyToClipboard(sel, '[2] Relative XPath');
  });

  els.btnCopyJs.addEventListener('click', () => {
    const snippet = currentStatus.inspector.bundle?.jsSnippet;
    if (snippet) void copyToClipboard(snippet, '[3] JS Snippet');
  });

  /**
   * Reenvío de atajos cuando el foco de teclado está en el Side Panel:
   * resuelve el problema donde Space / flechas / 1-2-3 / Esc no respondían tras usar el panel.
   */
  window.addEventListener('keydown', (event) => {
    if (isTypingInSidePanel(event.target)) {
      return;
    }

    if (event.altKey && !event.ctrlKey && !event.metaKey && event.code === 'KeyX') {
      if (currentStatus.connected) {
        event.preventDefault();
        void sendBg<TabConnectionStatus>({ type: 'BG_TOGGLE_INSPECTOR' }).then(
          renderConnectionStatus,
        );
      }
      return;
    }

    if (!currentStatus.connected || !currentStatus.inspector.active) {
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      void sendBg<TabConnectionStatus>({ type: 'BG_SET_INSPECTOR', active: false }).then(
        renderConnectionStatus,
      );
      return;
    }

    if (event.code === 'Space' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      void sendBg<TabConnectionStatus>({ type: 'BG_TOGGLE_FREEZE' }).then(renderConnectionStatus);
      return;
    }

    if (!currentStatus.inspector.frozen || !currentStatus.inspector.bundle) {
      return;
    }

    if (
      event.key === 'ArrowUp' ||
      event.key === 'ArrowDown' ||
      event.key === 'ArrowLeft' ||
      event.key === 'ArrowRight'
    ) {
      event.preventDefault();
      const map: Record<string, DomNavDirection> = {
        ArrowUp: 'up',
        ArrowDown: 'down',
        ArrowLeft: 'left',
        ArrowRight: 'right',
      };
      void sendBg<TabConnectionStatus>({
        type: 'BG_NAVIGATE_DOM',
        direction: map[event.key],
      }).then(renderConnectionStatus);
      return;
    }

    if (!event.ctrlKey && !event.metaKey && !event.altKey) {
      const bundle = currentStatus.inspector.bundle;
      if (event.key === '1' || event.code === 'Digit1' || event.code === 'Numpad1') {
        event.preventDefault();
        void copyToClipboard(bundle.css.selector, '[1] Smart CSS Selector');
      } else if (event.key === '2' || event.code === 'Digit2' || event.code === 'Numpad2') {
        event.preventDefault();
        void copyToClipboard(bundle.xpath.selector, '[2] Relative XPath');
      } else if (event.key === '3' || event.code === 'Digit3' || event.code === 'Numpad3') {
        event.preventDefault();
        void copyToClipboard(bundle.jsSnippet, '[3] JS Snippet');
      }
    }
  });

  // Eventos push desde Service Worker
  chrome.runtime.onMessage.addListener((event: BackgroundToSidePanelEvent) => {
    if (!event || typeof event !== 'object' || !('type' in event)) {
      return;
    }

    if (event.type === 'EVENT_TAB_STATUS') {
      renderConnectionStatus(event.status);
      if (event.status.connected && els.validatorInput.value.trim()) {
        void runLiveValidation();
      }
      return;
    }

    if (event.type === 'EVENT_INSPECTOR_STATE') {
      if (currentStatus.tabId === null || currentStatus.tabId === event.tabId) {
        currentStatus.connected = true;
        renderInspectorState(event.state);
        // Si el usuario activa el inspector manualmente (Alt+Shift+X), llevarlo a ver el dato si está congelado
        if (event.state.frozen && !event.state.pickingExample && activeTabView !== 'inspector') {
          switchMainTab('inspector');
        }
      }
      return;
    }

    if (event.type === 'EVENT_SCRAPE_READY') {
      if (currentStatus.tabId === null || currentStatus.tabId === event.tabId) {
        currentStatus.connected = true;
        applyScrapeResult(event.scrape);
        switchMainTab('scraper');
      }
      return;
    }

    if (event.type === 'EVENT_TOAST') {
      showToast(event.message, event.kind);
    }
  });
}

async function init(): Promise<void> {
  bindEvents();

  try {
    const stored = await chrome.storage.local.get([STORAGE_MODE_KEY, STORAGE_QUEUE_KEY]);
    const savedMode = stored[STORAGE_MODE_KEY];
    if (savedMode === 'auto' || savedMode === 'css' || savedMode === 'xpath') {
      validatorMode = savedMode;
      for (const btn of els.modeButtons) {
        btn.classList.toggle('is-active', btn.dataset.mode === savedMode);
      }
    }
    const savedQueue = stored[STORAGE_QUEUE_KEY] as SavedQueue | undefined;
    if (savedQueue && Array.isArray(savedQueue.rows) && Array.isArray(savedQueue.columns)) {
      excelQueue = savedQueue;
    }
  } catch {
    // Usar defaults
  }

  updateExportState();
  await loadCommandShortcuts();

  const status = await sendBg<TabConnectionStatus>({ type: 'BG_GET_TAB_STATUS' });
  renderConnectionStatus(status);
}

void init();
