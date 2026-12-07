import { partitionClasses } from '../engine/heuristics';
import overlayCss from './overlay.css?inline';

export const OVERLAY_HOST_ID = '__selector_lens_host__';
const MAX_RENDERED_MATCHES = 150;

export class ShadowOverlay {
  private host: HTMLDivElement | null = null;
  private shadow: ShadowRoot | null = null;
  private highlightBox: HTMLDivElement | null = null;
  private tooltip: HTMLDivElement | null = null;
  private matchesLayer: HTMLDivElement | null = null;
  private modePill: HTMLDivElement | null = null;
  private toastEl: HTMLDivElement | null = null;

  private activeTarget: Element | null = null;
  private activeFrozen = false;
  private matchTargets: Element[] = [];
  private toastTimer: number | null = null;
  private rafId: number | null = null;

  private readonly handleViewportChange = (): void => {
    if (this.rafId !== null) {
      return;
    }
    this.rafId = window.requestAnimationFrame(() => {
      this.rafId = null;
      this.repositionAll();
    });
  };

  public ensureMounted(): void {
    if (this.host && this.host.isConnected) {
      return;
    }

    const existing = document.getElementById(OVERLAY_HOST_ID);
    if (existing) {
      existing.remove();
    }

    const host = document.createElement('div');
    host.id = OVERLAY_HOST_ID;
    host.setAttribute('data-selector-lens-overlay', 'true');
    // Blindar estilos inline con !important para que CSS agresivo de la página nunca pise :host
    host.style.cssText =
      'all: initial !important; position: fixed !important; inset: 0 !important; pointer-events: none !important; z-index: 2147483647 !important; display: block !important;';

    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = overlayCss;

    const root = document.createElement('div');
    root.className = 'sl-root';

    const matchesLayer = document.createElement('div');
    matchesLayer.className = 'sl-matches-layer';

    const highlightBox = document.createElement('div');
    highlightBox.className = 'sl-highlight';

    const tooltip = document.createElement('div');
    tooltip.className = 'sl-tooltip';

    const modePill = document.createElement('div');
    modePill.className = 'sl-mode-pill';

    const toastEl = document.createElement('div');
    toastEl.className = 'sl-toast';

    root.append(matchesLayer, highlightBox, tooltip, modePill, toastEl);
    shadow.append(style, root);
    document.documentElement.appendChild(host);

    this.host = host;
    this.shadow = shadow;
    this.matchesLayer = matchesLayer;
    this.highlightBox = highlightBox;
    this.tooltip = tooltip;
    this.modePill = modePill;
    this.toastEl = toastEl;

    window.addEventListener('scroll', this.handleViewportChange, { capture: true, passive: true });
    window.addEventListener('resize', this.handleViewportChange, { passive: true });
  }

  public isOverlayNode(node: EventTarget | null): boolean {
    if (!(node instanceof Node)) {
      return false;
    }
    if (node instanceof Element && node.id === OVERLAY_HOST_ID) {
      return true;
    }
    if (this.host && (node === this.host || this.host.contains(node))) {
      return true;
    }
    if (this.shadow && this.shadow.contains(node)) {
      return true;
    }
    return false;
  }

  public setModeIndicator(active: boolean, frozen: boolean, pickingExample = false): void {
    if (!active && !this.host) {
      return;
    }
    this.ensureMounted();
    if (!this.modePill) {
      return;
    }
    this.modePill.classList.toggle('is-visible', active);
    this.modePill.classList.toggle('is-frozen', frozen || pickingExample);
    if (!active) {
      this.modePill.textContent = '';
      return;
    }

    this.modePill.replaceChildren();
    const dot = document.createElement('span');
    dot.className = 'sl-dot';
    const text = document.createElement('span');
    if (pickingExample) {
      text.textContent =
        'SelectorLens · Haz clic en 1 tarjeta o dato de ejemplo para extraer todos los similares (Esc cancelar)';
    } else {
      text.textContent = frozen
        ? 'SelectorLens · Congelado (↑↓←→ DOM · 1/2/3 copiar · Space · Esc)'
        : 'SelectorLens · Inspector activo (Clic o Space para congelar · Esc salir)';
    }
    this.modePill.append(dot, text);
  }

  public highlightElement(el: Element | null, frozen: boolean): void {
    this.activeTarget = el;
    this.activeFrozen = frozen;

    if (!el) {
      this.highlightBox?.classList.remove('is-visible', 'is-frozen');
      this.tooltip?.classList.remove('is-visible', 'is-frozen');
      return;
    }

    this.ensureMounted();
    this.renderHighlight(el, frozen);
  }

  public renderMatches(elements: Element[]): void {
    this.matchTargets = elements;
    if (elements.length === 0) {
      if (this.matchesLayer) {
        this.matchesLayer.replaceChildren();
      }
      return;
    }

    this.ensureMounted();
    this.drawMatchBoxes();
  }

  public clearMatches(): void {
    this.matchTargets = [];
    if (this.matchesLayer) {
      this.matchesLayer.replaceChildren();
    }
  }

  public clearInspector(): void {
    this.activeTarget = null;
    this.activeFrozen = false;
    this.highlightBox?.classList.remove('is-visible', 'is-frozen');
    this.tooltip?.classList.remove('is-visible', 'is-frozen');
    this.modePill?.classList.remove('is-visible', 'is-frozen');
  }

  public clearAll(): void {
    this.clearInspector();
    this.clearMatches();
  }

  public showToast(message: string, kind: 'info' | 'success' | 'warn' = 'success'): void {
    this.ensureMounted();
    if (!this.toastEl) {
      return;
    }

    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }

    this.toastEl.textContent = message;
    this.toastEl.classList.toggle('is-warn', kind === 'warn');
    this.toastEl.classList.add('is-visible');

    this.toastTimer = window.setTimeout(() => {
      this.toastEl?.classList.remove('is-visible');
      this.toastTimer = null;
    }, 1800);
  }

  public destroy(): void {
    window.removeEventListener('scroll', this.handleViewportChange, { capture: true });
    window.removeEventListener('resize', this.handleViewportChange);
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.host?.remove();
    this.host = null;
    this.shadow = null;
  }

  private repositionAll(): void {
    if (this.activeTarget) {
      if (this.activeTarget.isConnected) {
        this.renderHighlight(this.activeTarget, this.activeFrozen);
      } else {
        this.clearInspector();
      }
    }
    if (this.matchTargets.length > 0) {
      this.drawMatchBoxes();
    }
  }

  private renderHighlight(el: Element, frozen: boolean): void {
    if (!this.highlightBox || !this.tooltip) {
      return;
    }

    const rect = el.getBoundingClientRect();
    this.highlightBox.style.top = `${rect.top}px`;
    this.highlightBox.style.left = `${rect.left}px`;
    this.highlightBox.style.width = `${Math.max(0, rect.width)}px`;
    this.highlightBox.style.height = `${Math.max(0, rect.height)}px`;
    this.highlightBox.classList.add('is-visible');
    this.highlightBox.classList.toggle('is-frozen', frozen);

    this.buildTooltipContent(el, rect, frozen);
    this.tooltip.classList.add('is-visible');
    this.tooltip.classList.toggle('is-frozen', frozen);

    // Medir tooltip tras hacerlo visible para evitar recortes fuera del viewport
    const tipRect = this.tooltip.getBoundingClientRect();
    const margin = 8;
    let top = rect.top - tipRect.height - margin;
    if (top < margin) {
      top = rect.bottom + margin;
    }
    if (top + tipRect.height > window.innerHeight - margin) {
      top = Math.max(margin, window.innerHeight - tipRect.height - margin);
    }

    let left = rect.left;
    if (left + tipRect.width > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - tipRect.width - margin);
    }
    if (left < margin) {
      left = margin;
    }

    this.tooltip.style.top = `${top}px`;
    this.tooltip.style.left = `${left}px`;
  }

  private buildTooltipContent(el: Element, rect: DOMRect, frozen: boolean): void {
    if (!this.tooltip) {
      return;
    }

    const tag = el.tagName.toLowerCase();
    const id = el.getAttribute('id');
    const { stable, all } = partitionClasses(el.classList);
    const displayClasses = (stable.length > 0 ? stable : all).slice(0, 3);
    const extraCount = all.length - displayClasses.length;

    const header = document.createElement('div');
    header.className = 'sl-tooltip-header';

    if (frozen) {
      const badge = document.createElement('span');
      badge.className = 'sl-badge';
      badge.textContent = 'Congelado';
      header.appendChild(badge);
    }

    const tagSpan = document.createElement('span');
    tagSpan.className = 'sl-tag';
    tagSpan.textContent = tag;
    header.appendChild(tagSpan);

    if (id) {
      const idSpan = document.createElement('span');
      idSpan.className = 'sl-id';
      idSpan.textContent = `#${id}`;
      header.appendChild(idSpan);
    }

    if (displayClasses.length > 0) {
      const clsSpan = document.createElement('span');
      clsSpan.className = 'sl-classes';
      const suffix = extraCount > 0 ? ` (+${extraCount})` : '';
      clsSpan.textContent = `.${displayClasses.join('.')}${suffix}`;
      header.appendChild(clsSpan);
    }

    const dimsSpan = document.createElement('span');
    dimsSpan.className = 'sl-dims';
    dimsSpan.textContent = `${Math.round(rect.width)} × ${Math.round(rect.height)} px`;
    header.appendChild(dimsSpan);

    this.tooltip.replaceChildren(header);

    if (frozen) {
      const hint = document.createElement('div');
      hint.className = 'sl-tooltip-hint';
      hint.textContent = '↑↓←→ navegar DOM · 1 CSS · 2 XPath · 3 JS · Space descongelar · Esc salir';
      this.tooltip.appendChild(hint);
    }
  }

  private drawMatchBoxes(): void {
    if (!this.matchesLayer) {
      return;
    }
    const fragment = document.createDocumentFragment();
    const subset = this.matchTargets.slice(0, MAX_RENDERED_MATCHES);

    subset.forEach((el, idx) => {
      if (!el.isConnected) {
        return;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        return;
      }
      // Omitir cajas completamente fuera del viewport para ahorrar layout
      if (
        rect.bottom < 0 ||
        rect.top > window.innerHeight ||
        rect.right < 0 ||
        rect.left > window.innerWidth
      ) {
        return;
      }

      const box = document.createElement('div');
      box.className = 'sl-match-box';
      box.style.top = `${rect.top}px`;
      box.style.left = `${rect.left}px`;
      box.style.width = `${rect.width}px`;
      box.style.height = `${rect.height}px`;

      const badge = document.createElement('span');
      badge.className = 'sl-match-index';
      badge.textContent = String(idx + 1);
      box.appendChild(badge);
      fragment.appendChild(box);
    });

    this.matchesLayer.replaceChildren(fragment);
  }
}
