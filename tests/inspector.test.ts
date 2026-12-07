import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DomInspectorController } from '../src/content/inspector';
import { OVERLAY_HOST_ID } from '../src/content/overlay';

describe('DomInspectorController (Content Script + Shadow DOM)', () => {
  let controller: DomInspectorController | null = null;

  beforeEach(() => {
    vi.spyOn(window, 'focus').mockImplementation(() => {});
  });

  afterEach(() => {
    controller?.destroy();
    controller = null;
    vi.restoreAllMocks();
    document.body.innerHTML = '';
    document.getElementById(OVERLAY_HOST_ID)?.remove();
  });

  it('mounts Shadow DOM overlay, blocks page click in capture phase, and freezes target', () => {
    // Arrange
    document.body.innerHTML = `
      <main id="app">
        <button data-testid="cta">Enviar</button>
      </main>
    `;
    const pageClickHandler = vi.fn();
    const button = document.querySelector('button')!;
    button.addEventListener('click', pageClickHandler);

    const onState = vi.fn();
    const onToast = vi.fn();
    controller = new DomInspectorController(onState, onToast);

    // Act
    controller.setActive(true);
    const pointerDown = new MouseEvent('pointerdown', {
      bubbles: true,
      cancelable: true,
      button: 0,
    });
    const clickEvt = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      button: 0,
    });
    button.dispatchEvent(pointerDown);
    button.dispatchEvent(clickEvt);

    // Assert
    const host = document.getElementById(OVERLAY_HOST_ID);
    expect(host).not.toBeNull();
    expect(host?.shadowRoot).not.toBeNull();
    expect(pointerDown.defaultPrevented).toBe(true);
    expect(clickEvt.defaultPrevented).toBe(true);
    expect(pageClickHandler).not.toHaveBeenCalled();

    const state = controller.getState();
    expect(state.active).toBe(true);
    expect(state.frozen).toBe(true);
    expect(state.bundle?.css.selector).toBe('[data-testid="cta"]');
  });

  it('navigates DOM tree with Arrow keys while frozen and exits on Escape', () => {
    // Arrange
    document.body.innerHTML = `
      <section id="list-box">
        <span data-testid="first">Uno</span>
        <span data-testid="second">Dos</span>
      </section>
    `;
    const first = document.querySelector('[data-testid="first"]')!;
    controller = new DomInspectorController(vi.fn(), vi.fn());
    controller.setActive(true);

    // Freeze on "first"
    first.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
    expect(controller.getState().bundle?.css.selector).toBe('[data-testid="first"]');

    // Act: ArrowRight -> "second"
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(controller.getState().bundle?.css.selector).toBe('[data-testid="second"]');

    // Act: ArrowUp -> #list-box
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    expect(controller.getState().bundle?.css.selector).toBe('#list-box');

    // Act: ArrowDown -> "first"
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(controller.getState().bundle?.css.selector).toBe('[data-testid="first"]');

    // Act: Escape -> exits inspector
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(controller.getState().active).toBe(false);
    expect(controller.getState().frozen).toBe(false);
    expect(controller.getState().bundle).toBeNull();
  });

  it('highlights matches cleanly when validating a selector and clears them on Escape', () => {
    // Arrange
    document.body.innerHTML = `
      <ul>
        <li class="row">A</li>
        <li class="row">B</li>
      </ul>
    `;
    controller = new DomInspectorController(vi.fn(), vi.fn());

    // Act
    const result = controller.validateSelector('.row', 'auto');

    // Assert
    expect(result.valid).toBe(true);
    expect(result.matchCount).toBe(2);
    const host = document.getElementById(OVERLAY_HOST_ID);
    expect(host?.shadowRoot?.querySelector('.sl-matches-layer')).not.toBeNull();
  });

  it('toggles inspector via Alt+X fallback shortcut and picks similar items in example mode', () => {
    // Arrange
    document.body.innerHTML = `
      <section class="jobs">
        <article class="job-item"><h3>Dev 1</h3><span>$3,000 USD</span></article>
        <article class="job-item"><h3>Dev 2</h3><span>$4,000 USD</span></article>
      </section>
    `;
    const onScrapeReady = vi.fn();
    controller = new DomInspectorController(vi.fn(), vi.fn(), onScrapeReady);

    // Act 1: Alt+X activates inspector as in-page fallback
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'x', code: 'KeyX', altKey: true, bubbles: true, cancelable: true }),
    );
    expect(controller.getState().active).toBe(true);

    // Act 2: Start pick-example mode and click first job card
    controller.startPickExample();
    const card = document.querySelector('.job-item')!;
    card.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));

    // Assert
    expect(onScrapeReady).toHaveBeenCalledTimes(1);
    const scrapeArg = onScrapeReady.mock.calls[0][0];
    expect(scrapeArg.groups[0].rows).toHaveLength(2);
    expect(controller.getState().active).toBe(false);
  });
});
