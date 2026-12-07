import { describe, expect, it } from 'vitest';
import { evaluateSelector } from '../src/engine/validator';

describe('Live Selector Validator', () => {
  it('auto-detects CSS selectors and returns exact match count and previews', () => {
    // Arrange
    document.body.innerHTML = `
      <ul id="products">
        <li class="item">Producto A</li>
        <li class="item">Producto B</li>
        <li class="item">Producto C</li>
      </ul>
    `;

    // Act
    const { result, matchedElements } = evaluateSelector('#products .item', document, 'auto');

    // Assert
    expect(result.detectedMode).toBe('css');
    expect(result.valid).toBe(true);
    expect(result.matchCount).toBe(3);
    expect(matchedElements).toHaveLength(3);
    expect(result.sampleTexts[0]).toContain('Producto A');
  });

  it('auto-detects XPath expressions including normalize-space()', () => {
    // Arrange
    document.body.innerHTML = `
      <div>
        <button>  Añadir al carrito  </button>
        <button>Cancelar</button>
      </div>
    `;

    // Act
    const { result, matchedElements } = evaluateSelector(
      "//button[normalize-space()='Añadir al carrito']",
      document,
      'auto',
    );

    // Assert
    expect(result.detectedMode).toBe('xpath');
    expect(result.valid).toBe(true);
    expect(result.matchCount).toBe(1);
    expect(matchedElements).toHaveLength(1);
  });

  it('reports syntax errors cleanly without throwing', () => {
    // Arrange
    document.body.innerHTML = '<div>Hola</div>';

    // Act (CSS auto-closes unclosed '[' at EOF per spec; 'div >> span' is genuinely invalid)
    const cssErr = evaluateSelector('div >> span', document, 'css');
    const xpathErr = evaluateSelector('//div[[[invalid', document, 'xpath');

    // Assert
    expect(cssErr.result.valid).toBe(false);
    expect(cssErr.result.matchCount).toBe(0);
    expect(cssErr.result.error).toBeTruthy();

    expect(xpathErr.result.valid).toBe(false);
    expect(xpathErr.result.matchCount).toBe(0);
    expect(xpathErr.result.error).toBeTruthy();
  });

  it('excludes own overlay host elements when excludePredicate is provided', () => {
    // Arrange
    document.body.innerHTML = `
      <div class="box">Real</div>
      <div id="__selector_lens_host__" class="box">Overlay</div>
    `;

    // Act
    const { result, matchedElements } = evaluateSelector(
      '.box',
      document,
      'css',
      (el) => el.id === '__selector_lens_host__',
    );

    // Assert
    expect(result.matchCount).toBe(1);
    expect(matchedElements).toHaveLength(1);
    expect(matchedElements[0].textContent).toBe('Real');
  });
});
