import { describe, expect, it } from 'vitest';
import { escapeXPathLiteral } from '../src/engine/cssEscape';
import { generateSelectorsForElement } from '../src/engine/index';

function render(html: string): Document {
  document.body.innerHTML = html;
  return document;
}

describe('Smart Selector Engine', () => {
  it('prioritizes data-testid / data-cy over id, classes, and text', () => {
    // Arrange
    const doc = render(`
      <div id="checkout-root" class="_oka4b_37 css-1x2y3z flex p-4">
        <button id="submit-btn" data-testid="buy-now" class="sc-bdfBwQ btn-primary">Comprar</button>
      </div>
    `);
    const button = doc.querySelector('button')!;

    // Act
    const bundle = generateSelectorsForElement(button, doc);

    // Assert
    expect(bundle.css.selector).toBe('[data-testid="buy-now"]');
    expect(bundle.css.strategy).toBe('testid');
    expect(bundle.css.isUnique).toBe(true);
    expect(bundle.xpath.selector).toBe("//*[@data-testid='buy-now']");
    expect(bundle.xpath.isUnique).toBe(true);
    expect(bundle.jsSnippet).toBe("document.querySelector('[data-testid=\"buy-now\"]')?.textContent.trim()");
  });

  it('uses stable ID when no test attribute exists and ignores dynamic IDs', () => {
    // Arrange
    const doc = render(`
      <section id="radix-:r3:" class="css-1ab2cd">
        <h1 id="article-title" class="sc-bdfBwQ text-xl font-bold">Guía Scraping</h1>
        <p id="item-98765432" aria-label="Resumen principal" class="_oka4b_37">Contenido</p>
      </section>
    `);
    const heading = doc.querySelector('h1')!;
    const paragraph = doc.querySelector('p')!;

    // Act
    const headingBundle = generateSelectorsForElement(heading, doc);
    const paragraphBundle = generateSelectorsForElement(paragraph, doc);

    // Assert
    expect(headingBundle.css.selector).toBe('#article-title');
    expect(headingBundle.css.strategy).toBe('id');

    expect(paragraphBundle.css.selector).toBe('p[aria-label="Resumen principal"]');
    expect(paragraphBundle.css.strategy).toBe('semantic-attr');
    expect(paragraphBundle.css.selector).not.toContain('item-98765432');
    expect(paragraphBundle.css.selector).not.toContain('_oka4b_37');
  });

  it('anchors to a stable parent container when child only has hashed/utility classes', () => {
    // Arrange
    const doc = render(`
      <article data-testid="card-basic">
        <div class="_oka4b_37 flex p-4">
          <span class="css-1x2y3z text-lg font-bold">$19</span>
        </div>
      </article>
      <article data-testid="card-pro">
        <div class="_oka4b_37 flex p-4">
          <span class="css-1x2y3z text-lg font-bold">$49</span>
        </div>
      </article>
    `);
    const proPrice = doc.querySelector('[data-testid="card-pro"] span')!;

    // Act
    const bundle = generateSelectorsForElement(proPrice, doc);

    // Assert
    expect(bundle.css.selector).toBe('[data-testid="card-pro"] span');
    expect(bundle.css.strategy).toBe('parent-anchor');
    expect(bundle.css.isUnique).toBe(true);
    expect(bundle.css.selector).not.toContain('css-1x2y3z');
    expect(bundle.css.selector).not.toContain('_oka4b_37');
    expect(bundle.xpath.selector).toBe("//span[normalize-space()='$49']");
    expect(bundle.xpath.isUnique).toBe(true);
  });

  it('anchors using adjacent sibling (+) when sibling has a unique semantic identifier', () => {
    // Arrange
    const doc = render(`
      <form class="flex flex-col gap-2">
        <label id="email-label">Correo</label>
        <input class="css-8k2m1p w-full px-3" />
        <label id="pass-label">Clave</label>
        <input class="css-8k2m1p w-full px-3" />
      </form>
    `);
    const emailInput = doc.querySelectorAll('input')[0]!;

    // Act
    const bundle = generateSelectorsForElement(emailInput, doc);

    // Assert
    expect(bundle.css.selector).toBe('#email-label + input');
    expect(bundle.css.strategy).toBe('adjacent-sibling');
    expect(bundle.css.isUnique).toBe(true);
    expect(bundle.xpath.selector).toContain('following-sibling::input');
    expect(bundle.xpath.isUnique).toBe(true);
  });

  it('generates clean XPath with normalize-space() and handles mixed quotes via concat()', () => {
    // Arrange
    const doc = render(`
      <div>
        <button class="sc-bdfBwQ px-4 py-2">
          Guardar   cambios
        </button>
      </div>
    `);
    const btn = doc.querySelector('button')!;

    // Act
    const bundle = generateSelectorsForElement(btn, doc);
    const mixedLiteral = escapeXPathLiteral(`Bob's "Pro" Plan`);

    // Assert
    expect(bundle.xpath.selector).toBe("//button[normalize-space()='Guardar cambios']");
    expect(bundle.xpath.strategy).toBe('text');
    expect(bundle.xpath.isUnique).toBe(true);
    expect(mixedLiteral).toBe(`concat('Bob', "'", 's "Pro" Plan')`);
  });

  it('warns when inspecting an element inside a Shadow DOM', () => {
    // Arrange
    const doc = render('<div id="host"></div>');
    const host = doc.querySelector('#host')!;
    const shadow = host.attachShadow({ mode: 'open' });
    const innerBtn = doc.createElement('button');
    innerBtn.textContent = 'Dentro de Shadow';
    shadow.appendChild(innerBtn);

    // Act
    const bundle = generateSelectorsForElement(innerBtn, doc);

    // Assert
    expect(bundle.element.inShadowDom).toBe(true);
    expect(bundle.warnings.some((w) => w.includes('Shadow DOM'))).toBe(true);
  });
});
