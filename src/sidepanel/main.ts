import type {
  BackgroundToSidePanelEvent,
  BackgroundValidationResponse,
  SidePanelToBackgroundMessage,
} from '../shared/messages';
import type {
  DomNavDirection,
  InspectorState,
  LintReport,
  SelectorBundle,
  SelectorStrategy,
  TabConnectionStatus,
  ValidationResult,
  ValidatorQueryMode,
} from '../shared/types';

const STORAGE_MODE_KEY = 'selectorLensValidatorMode';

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
  btnToggleInspector: document.getElementById('btn-toggle-inspector') as HTMLButtonElement,
  btnToggleFreeze: document.getElementById('btn-toggle-freeze') as HTMLButtonElement,
  modeButtons: Array.from(document.querySelectorAll<HTMLButtonElement>('.mode-btn')),
  validatorInput: document.getElementById('validator-input') as HTMLTextAreaElement,
  btnClearValidator: document.getElementById('btn-clear-validator') as HTMLButtonElement,
  validatorCount: document.getElementById('validator-count') as HTMLSpanElement,
  validatorModeBadge: document.getElementById('validator-mode-badge') as HTMLSpanElement,
  validatorLintPill: document.getElementById('validator-lint-pill') as HTMLSpanElement,
  validatorError: document.getElementById('validator-error') as HTMLDivElement,
  validatorLintList: document.getElementById('validator-lint-list') as HTMLUListElement,
  validatorSamples: document.getElementById('validator-samples') as HTMLDivElement,
  inspectorStateBadge: document.getElementById('inspector-state-badge') as HTMLSpanElement,
  emptySelection: document.getElementById('empty-selection') as HTMLDivElement,
  selectionContent: document.getElementById('selection-content') as HTMLDivElement,
  elIdentity: document.getElementById('el-identity') as HTMLElement,
  elDims: document.getElementById('el-dims') as HTMLSpanElement,
  elBreadcrumb: document.getElementById('el-breadcrumb') as HTMLDivElement,
  elIgnored: document.getElementById('el-ignored') as HTMLDivElement,
  domNavButtons: Array.from(document.querySelectorAll<HTMLButtonElement>('[data-nav]')),
  bundleWarnings: document.getElementById('bundle-warnings') as HTMLDivElement,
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
  toast: document.getElementById('sp-toast') as HTMLDivElement,
};

let currentStatus: TabConnectionStatus = {
  connected: false,
  tabId: null,
  url: null,
  title: null,
  reason: 'needs-activation',
  inspector: { active: false, frozen: false, bundle: null },
};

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
  }, 1700);
}

async function copyToClipboard(text: string, label: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    showToast(`Copiado ${label}`, 'success');
  } catch {
    showToast(`No se pudo copiar ${label}`, 'warn');
  }
}

function formatMatchCount(count: number): { label: string; pillClass: string } {
  if (count === 1) {
    return { label: '1 of 1', pillClass: 'pill-safe' };
  }
  if (count === 0) {
    return { label: '0 of 0', pillClass: 'pill-muted' };
  }
  return { label: `${count} matches`, pillClass: 'pill-info' };
}

function formatLintBadge(lint: LintReport): { label: string; pillClass: string } {
  if (lint.level === 'safe') {
    return { label: `Robusto · ${lint.score}`, pillClass: 'pill-safe' };
  }
  if (lint.level === 'warn') {
    return { label: `Alerta · ${lint.score}`, pillClass: 'pill-warn' };
  }
  return { label: `Frágil · ${lint.score}`, pillClass: 'pill-danger' };
}

function setPill(el: HTMLElement, text: string, variant: string): void {
  el.textContent = text;
  el.className = `pill ${variant}`;
}

function renderConnectionStatus(status: TabConnectionStatus): void {
  currentStatus = status;

  if (status.connected) {
    setPill(els.connectionPill, 'Conectada', 'pill-safe');
    els.connectionBanner.classList.add('is-hidden');
  } else if (status.reason === 'restricted-url') {
    setPill(els.connectionPill, 'Restringida', 'pill-danger');
    els.connectionBanner.className = 'banner banner-danger';
    els.connectionBanner.textContent =
      'Chrome impide inspeccionar páginas internas (chrome://, Web Store o PDFs). Cambia a una pestaña http:// o https://.';
  } else {
    setPill(els.connectionPill, 'Sin activar', 'pill-warn');
    els.connectionBanner.className = 'banner banner-warn';
    els.connectionBanner.replaceChildren();
    els.connectionBanner.append(
      'Esta pestaña aún no tiene permiso activeTab. Pulsa ',
      createStrong('Alt+X'),
      ', ',
      createStrong('Alt+Shift+S'),
      ' o haz clic en el ',
      createStrong('icono de SelectorLens'),
      ' en la barra para conectarla.',
    );
  }

  renderInspectorState(status.inspector);
}

function createStrong(text: string): HTMLElement {
  const strong = document.createElement('strong');
  strong.textContent = text;
  return strong;
}

function renderInspectorState(state: InspectorState): void {
  currentStatus.inspector = state;

  els.btnToggleInspector.disabled = !currentStatus.connected;
  els.btnToggleInspector.classList.toggle('is-active', state.active);
  els.btnToggleInspector.textContent = state.active
    ? 'Detener inspector (Esc)'
    : 'Inspeccionar (Alt+X)';

  els.btnToggleFreeze.disabled = !currentStatus.connected || !state.active;
  els.btnToggleFreeze.classList.toggle('is-frozen', state.frozen);
  els.btnToggleFreeze.textContent = state.frozen ? 'Descongelar (Space)' : 'Congelar (Space)';

  if (!state.active) {
    setPill(els.inspectorStateBadge, 'Inactivo', 'pill-muted');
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
  const { element } = bundle;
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
    els.elIgnored.textContent = `Clases dinámicas/utilitarias ignoradas: ${preview}${more}`;
  } else {
    els.elIgnored.classList.add('is-hidden');
  }

  // Botones de navegación DOM activos solo con elemento congelado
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
    return;
  }

  if (!result.valid) {
    setPill(els.validatorCount, 'Error', 'pill-danger');
    els.validatorError.classList.remove('is-hidden');
    els.validatorError.textContent = result.error ?? 'Sintaxis de selector inválida';
    els.validatorSamples.classList.add('is-hidden');
  } else {
    els.validatorError.classList.add('is-hidden');
    const formatted = formatMatchCount(result.matchCount);
    setPill(els.validatorCount, formatted.label, formatted.pillClass);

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

  // Linter visual de fragilidad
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
      response.error ?? 'Conecta esta pestaña primero (Alt+X o icono de la extensión).';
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

function bindEvents(): void {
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

  for (const btn of els.modeButtons) {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode as ValidatorQueryMode;
      setValidatorMode(mode);
    });
  }

  els.validatorInput.addEventListener('input', scheduleValidation);

  els.btnClearValidator.addEventListener('click', () => {
    els.validatorInput.value = '';
    void runLiveValidation();
    els.validatorInput.focus();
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

  // Escuchar eventos push en tiempo real del Service Worker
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
    const stored = await chrome.storage.local.get(STORAGE_MODE_KEY);
    const savedMode = stored[STORAGE_MODE_KEY];
    if (savedMode === 'auto' || savedMode === 'css' || savedMode === 'xpath') {
      validatorMode = savedMode;
      for (const btn of els.modeButtons) {
        btn.classList.toggle('is-active', btn.dataset.mode === savedMode);
      }
    }
  } catch {
    // Fallback al modo por defecto 'auto'
  }

  const status = await sendBg<TabConnectionStatus>({ type: 'BG_GET_TAB_STATUS' });
  renderConnectionStatus(status);
}

void init();
