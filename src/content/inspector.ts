import { evaluateSelector, generateSelectorsForElement } from '../engine/index';
import type {
  DomNavDirection,
  InspectorState,
  SelectorBundle,
  ValidationResult,
  ValidatorQueryMode,
} from '../shared/types';
import { OVERLAY_HOST_ID, ShadowOverlay } from './overlay';

type StateListener = (state: InspectorState) => void;
type ToastListener = (message: string, kind: 'info' | 'success' | 'warn') => void;

const BLOCKED_POINTER_EVENTS: Array<keyof WindowEventMap> = [
  'pointerdown',
  'mousedown',
  'pointerup',
  'mouseup',
  'click',
  'dblclick',
  'auxclick',
  'contextmenu',
  'submit',
];

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') {
    return true;
  }
  return target instanceof HTMLElement && target.isContentEditable;
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback para sitios HTTP o sin foco del documento
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

export class DomInspectorController {
  private readonly overlay = new ShadowOverlay();
  private readonly onStateChange: StateListener;
  private readonly onToast: ToastListener;

  private active = false;
  private frozen = false;
  private currentElement: Element | null = null;
  private currentBundle: SelectorBundle | null = null;
  private lastPointer = { x: 0, y: 0, known: false };
  private hoverRafId: number | null = null;
  private pendingHoverTarget: Element | null = null;
  private pushDebounceTimer: number | null = null;

  constructor(onStateChange: StateListener, onToast: ToastListener) {
    this.onStateChange = onStateChange;
    this.onToast = onToast;
  }

  public getState(): InspectorState {
    return {
      active: this.active,
      frozen: this.frozen,
      bundle: this.currentBundle,
    };
  }

  public setActive(nextActive: boolean): InspectorState {
    if (this.active === nextActive) {
      return this.getState();
    }

    this.active = nextActive;

    if (nextActive) {
      this.frozen = false;
      if (document.activeElement instanceof HTMLElement && isEditableElement(document.activeElement)) {
        document.activeElement.blur();
      }
      this.overlay.ensureMounted();
      this.overlay.setModeIndicator(true, false);
      this.attachListeners();
      if (this.lastPointer.known) {
        const el = this.pickElementAt(this.lastPointer.x, this.lastPointer.y);
        if (el) {
          this.selectElement(el, false, true);
        }
      }
    } else {
      this.detachListeners();
      this.frozen = false;
      this.currentElement = null;
      this.currentBundle = null;
      this.overlay.clearAll();
    }

    const state = this.getState();
    this.onStateChange(state);
    return state;
  }

  public toggleActive(): InspectorState {
    return this.setActive(!this.active);
  }

  public toggleFreeze(): InspectorState {
    if (!this.active) {
      return this.getState();
    }

    if (this.frozen) {
      this.frozen = false;
      this.overlay.setModeIndicator(true, false);
      if (this.currentElement) {
        this.overlay.highlightElement(this.currentElement, false);
      }
      this.notifyToast('Elemento descongelado', 'info');
    } else {
      const target =
        this.currentElement ??
        (this.lastPointer.known ? this.pickElementAt(this.lastPointer.x, this.lastPointer.y) : null);

      if (!target) {
        this.notifyToast('Mueve el cursor sobre un elemento antes de congelar', 'warn');
        return this.getState();
      }

      this.frozen = true;
      this.overlay.setModeIndicator(true, true);
      this.selectElement(target, true, true);
      this.notifyToast('Elemento congelado (↑↓←→ DOM · 1/2/3 copiar)', 'info');
    }

    const state = this.getState();
    this.onStateChange(state);
    return state;
  }

  public navigateDom(direction: DomNavDirection): InspectorState {
    if (!this.active || !this.frozen || !this.currentElement) {
      return this.getState();
    }

    const next = this.resolveNeighbor(this.currentElement, direction);
    if (!next) {
      this.notifyToast('Sin nodo en esa dirección', 'warn');
      return this.getState();
    }

    this.selectElement(next, true, true);
    if (typeof next.scrollIntoView === 'function') {
      next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    return this.getState();
  }

  public validateSelector(query: string, mode: ValidatorQueryMode): ValidationResult {
    const detailed = evaluateSelector(
      query,
      document,
      mode,
      (el) => el.id === OVERLAY_HOST_ID || this.overlay.isOverlayNode(el),
    );

    if (detailed.result.valid && detailed.matchedElements.length > 0) {
      this.overlay.renderMatches(detailed.matchedElements);
    } else {
      this.overlay.clearMatches();
    }

    return detailed.result;
  }

  public clearValidation(): void {
    this.overlay.clearMatches();
  }

  private resolveNeighbor(el: Element, direction: DomNavDirection): Element | null {
    switch (direction) {
      case 'up': {
        const parent = el.parentElement;
        if (!parent || parent.tagName.toLowerCase() === 'html') {
          return null;
        }
        return parent;
      }
      case 'down': {
        let child = el.firstElementChild;
        while (child && this.isIgnoredElement(child)) {
          child = child.nextElementSibling;
        }
        return child;
      }
      case 'left': {
        let prev = el.previousElementSibling;
        while (prev && this.isIgnoredElement(prev)) {
          prev = prev.previousElementSibling;
        }
        return prev;
      }
      case 'right': {
        let next = el.nextElementSibling;
        while (next && this.isIgnoredElement(next)) {
          next = next.nextElementSibling;
        }
        return next;
      }
    }
  }

  private isIgnoredElement(el: Element): boolean {
    return el.id === OVERLAY_HOST_ID || this.overlay.isOverlayNode(el);
  }

  private pickElementAt(x: number, y: number): Element | null {
    const stack = document.elementsFromPoint(x, y);
    for (const el of stack) {
      if (!this.isIgnoredElement(el)) {
        return el;
      }
    }
    return null;
  }

  private extractEventElement(event: Event): Element | null {
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    for (const item of path) {
      if (item instanceof Element && !this.isIgnoredElement(item)) {
        return item;
      }
    }
    if (event.target instanceof Element && !this.isIgnoredElement(event.target)) {
      return event.target;
    }
    return null;
  }

  private selectElement(el: Element, frozen: boolean, immediateBroadcast: boolean): void {
    this.currentElement = el;
    this.currentBundle = generateSelectorsForElement(el, document);
    this.overlay.highlightElement(el, frozen);

    if (immediateBroadcast) {
      this.cancelDebouncedBroadcast();
      this.onStateChange(this.getState());
    } else {
      this.scheduleDebouncedBroadcast();
    }
  }

  private scheduleDebouncedBroadcast(): void {
    if (this.pushDebounceTimer !== null) {
      return;
    }
    this.pushDebounceTimer = window.setTimeout(() => {
      this.pushDebounceTimer = null;
      this.onStateChange(this.getState());
    }, 65);
  }

  private cancelDebouncedBroadcast(): void {
    if (this.pushDebounceTimer !== null) {
      window.clearTimeout(this.pushDebounceTimer);
      this.pushDebounceTimer = null;
    }
  }

  private notifyToast(message: string, kind: 'info' | 'success' | 'warn'): void {
    this.overlay.showToast(message, kind);
    this.onToast(message, kind);
  }

  private readonly handleMouseMove = (event: MouseEvent): void => {
    this.lastPointer = { x: event.clientX, y: event.clientY, known: true };
    if (!this.active || this.frozen) {
      return;
    }

    const target = this.extractEventElement(event);
    if (!target || target === this.currentElement) {
      return;
    }

    this.pendingHoverTarget = target;
    if (this.hoverRafId !== null) {
      return;
    }
    this.hoverRafId = window.requestAnimationFrame(() => {
      this.hoverRafId = null;
      const next = this.pendingHoverTarget;
      this.pendingHoverTarget = null;
      if (this.active && !this.frozen && next && next.isConnected) {
        this.selectElement(next, false, false);
      }
    });
  };

  /**
   * Bloquea en fase de captura (`capture: true`) todos los eventos de puntero/clic/submit
   * para impedir que la página objetivo navegue o dispare handlers de SPA al congelar.
   */
  private readonly handleBlockedPointerEvent = (event: Event): void => {
    if (!this.active) {
      return;
    }
    if (this.overlay.isOverlayNode(event.target)) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    if (event.type === 'pointerdown') {
      const ptr = event as PointerEvent;
      if (ptr.button !== 0) {
        return;
      }
      const target = this.extractEventElement(event);
      if (target) {
        this.frozen = true;
        this.overlay.setModeIndicator(true, true);
        this.selectElement(target, true, true);
        this.notifyToast('Elemento congelado (↑↓←→ DOM · 1/2/3 copiar)', 'info');
      }
    }
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.active) {
      return;
    }

    const editing =
      isEditableElement(document.activeElement) || isEditableElement(event.target);

    // Escape siempre sale del modo inspector y limpia todos los overlays
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      this.setActive(false);
      this.notifyToast('Modo inspector desactivado', 'info');
      return;
    }

    // No interferir si el usuario tiene el foco en un campo editable de la página
    if (editing) {
      return;
    }

    // Space: congelar / descongelar el elemento bajo el cursor
    if (event.code === 'Space' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      this.toggleFreeze();
      return;
    }

    if (!this.frozen || !this.currentBundle) {
      return;
    }

    // Flechas: navegar el árbol del DOM cuando el elemento está congelado
    if (
      event.key === 'ArrowUp' ||
      event.key === 'ArrowDown' ||
      event.key === 'ArrowLeft' ||
      event.key === 'ArrowRight'
    ) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      const map: Record<string, DomNavDirection> = {
        ArrowUp: 'up',
        ArrowDown: 'down',
        ArrowLeft: 'left',
        ArrowRight: 'right',
      };
      this.navigateDom(map[event.key]);
      return;
    }

    // 1 / 2 / 3: copiar Smart CSS / Relative XPath / JS Snippet al portapapeles
    if (!event.ctrlKey && !event.metaKey && !event.altKey && (event.key === '1' || event.key === '2' || event.key === '3')) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      const copyMap: Record<'1' | '2' | '3', { label: string; value: string }> = {
        '1': { label: '[1] Smart CSS Selector', value: this.currentBundle.css.selector },
        '2': { label: '[2] Relative XPath', value: this.currentBundle.xpath.selector },
        '3': { label: '[3] JS Snippet', value: this.currentBundle.jsSnippet },
      };

      const item = copyMap[event.key as '1' | '2' | '3'];
      void copyTextWithFallback(item.value).then((ok) => {
        this.notifyToast(
          ok ? `Copiado ${item.label}` : `No se pudo copiar ${item.label}`,
          ok ? 'success' : 'warn',
        );
      });
    }
  };

  private attachListeners(): void {
    window.addEventListener('mousemove', this.handleMouseMove, { capture: true, passive: true });
    window.addEventListener('keydown', this.handleKeyDown, { capture: true });
    for (const evt of BLOCKED_POINTER_EVENTS) {
      window.addEventListener(evt, this.handleBlockedPointerEvent, { capture: true });
    }
  }

  private detachListeners(): void {
    window.removeEventListener('mousemove', this.handleMouseMove, { capture: true });
    window.removeEventListener('keydown', this.handleKeyDown, { capture: true });
    for (const evt of BLOCKED_POINTER_EVENTS) {
      window.removeEventListener(evt, this.handleBlockedPointerEvent, { capture: true });
    }
    if (this.hoverRafId !== null) {
      window.cancelAnimationFrame(this.hoverRafId);
      this.hoverRafId = null;
    }
    this.cancelDebouncedBroadcast();
  }
}
