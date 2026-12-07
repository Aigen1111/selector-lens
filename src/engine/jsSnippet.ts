import type { SelectorCandidate } from '../shared/types';
import { escapeJsSingleQuoted } from './cssEscape';

/**
 * Genera un snippet listo para pegar en la consola de DevTools o scripts de scraping.
 * Prioriza `document.querySelector(...)?.textContent.trim()` cuando el CSS es único
 * o preferible, y cae a `document.evaluate(...)` si solo el XPath es único.
 */
export function generateJsSnippet(
  css: SelectorCandidate,
  xpath: SelectorCandidate,
): string {
  if (css.isUnique || !xpath.isUnique) {
    const escapedCss = escapeJsSingleQuoted(css.selector);
    return `document.querySelector('${escapedCss}')?.textContent.trim()`;
  }

  const escapedXPath = escapeJsSingleQuoted(xpath.selector);
  return `document.evaluate('${escapedXPath}', document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue?.textContent.trim()`;
}
