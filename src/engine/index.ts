import type { ElementSnapshot, SelectorBundle } from '../shared/types';
import { generateSmartCss } from './cssGenerator';
import { extractElementData, generateSimilarSelector } from './dataExtractor';
import { getCleanElementText, isDynamicId, partitionClasses } from './heuristics';
import { generateJsSnippet } from './jsSnippet';
import { generateRelativeXPath } from './xpathGenerator';

export { generateSmartCss } from './cssGenerator';
export {
  escapeCssAttrValue,
  escapeCssIdent,
  escapeJsSingleQuoted,
  escapeXPathLiteral,
} from './cssEscape';
export {
  extractElementData,
  extractMoneyMatches,
  extractPlainText,
  generateSimilarSelector,
  parseLocalizedMoneyNumber,
  resolveElementImage,
  resolveElementLink,
} from './dataExtractor';
export {
  getCleanElementText,
  isDynamicHashClass,
  isDynamicId,
  isUsableSemanticAttrValue,
  isUtilityClass,
  partitionClasses,
  SEMANTIC_ATTRIBUTES,
  TEST_ATTRIBUTES,
} from './heuristics';
export { generateJsSnippet } from './jsSnippet';
export { detectSelectorMode, lintSelector } from './linter';
export {
  scrapeElementsAsGroup,
  scrapePage,
  scrapeSimilarFromElement,
} from './pageScraper';
export { evaluateSelector } from './validator';
export { buildTsv, buildXlsxBytes, columnIndexToLetter, sanitizeSheetName } from './xlsxExporter';
export { generateRelativeXPath } from './xpathGenerator';

function buildBreadcrumb(el: Element): string[] {
  const trail: string[] = [];
  let cursor: Element | null = el;
  let steps = 0;

  while (cursor && steps < 4 && cursor.tagName.toLowerCase() !== 'html') {
    const tag = cursor.tagName.toLowerCase();
    const id = cursor.getAttribute('id');
    const { stable } = partitionClasses(cursor.classList);
    let label = tag;
    if (id && !isDynamicId(id)) {
      label += `#${id}`;
    } else if (stable.length > 0) {
      label += `.${stable[0]}`;
    }
    trail.unshift(label);
    cursor = cursor.parentElement;
    steps += 1;
  }

  return trail;
}

function isInsideShadowDom(el: Element): boolean {
  if (typeof el.getRootNode !== 'function') {
    return false;
  }
  const root = el.getRootNode();
  return typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot;
}

function isInsideIframe(el: Element): boolean {
  try {
    const win = el.ownerDocument?.defaultView;
    return Boolean(win && win.self !== win.top);
  } catch {
    return true;
  }
}

export function createElementSnapshot(el: Element): ElementSnapshot {
  const { all, stable, ignored } = partitionClasses(el.classList);
  const rect =
    typeof el.getBoundingClientRect === 'function'
      ? el.getBoundingClientRect()
      : { width: 0, height: 0 };
  const rawText = getCleanElementText(el);
  const textPreview = rawText.length > 80 ? `${rawText.slice(0, 80)}…` : rawText;

  return {
    tag: el.tagName.toLowerCase(),
    id: el.getAttribute('id') || null,
    classes: all,
    stableClasses: stable,
    ignoredClasses: ignored,
    textPreview,
    dimensions: {
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    },
    inShadowDom: isInsideShadowDom(el),
    inIframe: isInsideIframe(el),
    breadcrumb: buildBreadcrumb(el),
    nav: {
      hasParent: Boolean(
        el.parentElement && el.parentElement.tagName.toLowerCase() !== 'html',
      ),
      hasFirstChild: Boolean(el.firstElementChild),
      hasPrevSibling: Boolean(el.previousElementSibling),
      hasNextSibling: Boolean(el.nextElementSibling),
    },
  };
}

/**
 * Punto de entrada principal del motor: analiza un elemento DOM y genera
 * Smart CSS Selector, Relative XPath, JS Snippet, datos en texto plano y selector de similares.
 */
export function generateSelectorsForElement(
  el: Element,
  doc: Document = el.ownerDocument,
): SelectorBundle {
  const snapshot = createElementSnapshot(el);
  const css = generateSmartCss(el, doc);
  const xpath = generateRelativeXPath(el, doc);
  const jsSnippet = generateJsSnippet(css, xpath);
  const extracted = extractElementData(el);
  const similar = generateSimilarSelector(el, doc);
  const warnings: string[] = [];

  if (snapshot.inShadowDom) {
    warnings.push(
      'Este nodo vive dentro de un Shadow DOM de la página: document.querySelector/XPath desde el documento principal no lo alcanzará sin atravesar el shadowRoot.',
    );
  }
  if (snapshot.inIframe) {
    warnings.push(
      'Este nodo pertenece a un iframe: recuerda cambiar el contexto de frame en tu scraper.',
    );
  }
  if (!css.isUnique && !xpath.isUnique) {
    warnings.push(
      'No se pudo obtener un selector 100% único en este documento; revisa el validador en vivo para refinarlo.',
    );
  }

  return {
    css,
    xpath,
    jsSnippet,
    similarSelector: similar.selector,
    similarCount: similar.elements.length,
    extracted,
    element: snapshot,
    warnings,
  };
}
