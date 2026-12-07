import type { SelectorCandidate, SelectorStrategy } from '../shared/types';
import { escapeXPathLiteral } from './cssEscape';
import {
  getCleanElementText,
  isDynamicId,
  isUsableSemanticAttrValue,
  partitionClasses,
  SEMANTIC_ATTRIBUTES,
  TEST_ATTRIBUTES,
  TEXT_FRIENDLY_TAGS,
} from './heuristics';
import { lintSelector } from './linter';

const XPATH_ORDERED_SNAPSHOT = 7;

function countXPathMatches(doc: Document, xpath: string, target: Element): {
  count: number;
  matchesTarget: boolean;
} {
  try {
    const snapshot = doc.evaluate(xpath, doc, null, XPATH_ORDERED_SNAPSHOT, null);
    const count = snapshot.snapshotLength;
    for (let i = 0; i < count; i += 1) {
      if (snapshot.snapshotItem(i) === target) {
        return { count, matchesTarget: true };
      }
    }
    return { count, matchesTarget: false };
  } catch {
    return { count: 0, matchesTarget: false };
  }
}

function makeCandidate(
  doc: Document,
  target: Element,
  xpath: string,
  strategy: SelectorStrategy,
): SelectorCandidate {
  const { count, matchesTarget } = countXPathMatches(doc, xpath, target);
  return {
    selector: xpath,
    strategy,
    matchCount: count,
    isUnique: count === 1 && matchesTarget,
    lint: lintSelector(xpath, 'xpath'),
  };
}

function classPredicate(cls: string): string {
  return `contains(concat(' ', normalize-space(@class), ' '), ${escapeXPathLiteral(` ${cls} `)})`;
}

function buildLocalXPathSteps(el: Element): Array<{ step: string; strategy: SelectorStrategy }> {
  const tag = el.tagName.toLowerCase();
  const steps: Array<{ step: string; strategy: SelectorStrategy }> = [];

  // 1. Atributos de prueba
  for (const attr of TEST_ATTRIBUTES) {
    const val = el.getAttribute(attr);
    if (val && val.trim()) {
      const lit = escapeXPathLiteral(val.trim());
      steps.push({ step: `*[@${attr}=${lit}]`, strategy: 'testid' });
      steps.push({ step: `${tag}[@${attr}=${lit}]`, strategy: 'testid' });
    }
  }

  // 2. ID estable
  const id = el.getAttribute('id');
  if (id && !isDynamicId(id)) {
    const lit = escapeXPathLiteral(id.trim());
    steps.push({ step: `*[@id=${lit}]`, strategy: 'id' });
    steps.push({ step: `${tag}[@id=${lit}]`, strategy: 'id' });
  }

  // 3. Atributos semánticos
  for (const attr of SEMANTIC_ATTRIBUTES) {
    const val = el.getAttribute(attr);
    if (isUsableSemanticAttrValue(attr, val)) {
      const lit = escapeXPathLiteral(val!.trim());
      steps.push({ step: `${tag}[@${attr}=${lit}]`, strategy: 'semantic-attr' });
    }
  }

  // 4. Texto limpio con normalize-space()
  if (TEXT_FRIENDLY_TAGS.has(tag)) {
    const cleanText = getCleanElementText(el);
    if (cleanText.length >= 2 && cleanText.length <= 60) {
      const lit = escapeXPathLiteral(cleanText);
      steps.push({ step: `${tag}[normalize-space()=${lit}]`, strategy: 'text' });
    }
  }

  // 5. Clases semánticas estables
  const { stable } = partitionClasses(el.classList);
  for (const cls of stable.slice(0, 2)) {
    steps.push({ step: `${tag}[${classPredicate(cls)}]`, strategy: 'stable-class' });
  }

  return steps;
}

function findUniqueXPathAnchor(el: Element, doc: Document): string | null {
  const tag = el.tagName.toLowerCase();
  if (tag === 'html' || tag === 'body') {
    return null;
  }
  const steps = buildLocalXPathSteps(el);
  for (const { step } of steps) {
    const expr = `//${step}`;
    const { count, matchesTarget } = countXPathMatches(doc, expr, el);
    if (count === 1 && matchesTarget) {
      return expr;
    }
  }
  return null;
}

function getPositionalStep(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const parent = el.parentElement;
  if (!parent) {
    return tag;
  }
  const sameTagSiblings = Array.from(parent.children).filter(
    (child) => child.tagName === el.tagName,
  );
  if (sameTagSiblings.length <= 1) {
    return tag;
  }
  const index = sameTagSiblings.indexOf(el) + 1;
  return `${tag}[${index}]`;
}

/**
 * Genera un Relative XPath robusto priorizando atributos estables, texto limpio
 * con `normalize-space()`, hermano precedente o ancestro estable.
 */
export function generateRelativeXPath(el: Element, doc: Document): SelectorCandidate {
  const tag = el.tagName.toLowerCase();
  if (tag === 'html' || tag === 'body') {
    return makeCandidate(doc, el, `//${tag}`, 'structural-path');
  }

  // Prioridades 1–5: relativo directo //step
  const localSteps = buildLocalXPathSteps(el);
  for (const { step, strategy } of localSteps) {
    const candidate = makeCandidate(doc, el, `//${step}`, strategy);
    if (candidate.isUnique) {
      return candidate;
    }
  }

  const candidateTargetSteps = Array.from(
    new Set([...localSteps.slice(0, 4).map((s) => s.step), tag]),
  );

  // Prioridad 6: hermano precedente estable (ej. //label[normalize-space()='Email']/following-sibling::input[1])
  const prev = el.previousElementSibling;
  if (prev) {
    const prevAnchor = findUniqueXPathAnchor(prev, doc);
    if (prevAnchor) {
      for (const targetStep of candidateTargetSteps) {
        const expr = `${prevAnchor}/following-sibling::${targetStep}[1]`;
        const candidate = makeCandidate(doc, el, expr, 'adjacent-sibling');
        if (candidate.isUnique) {
          return candidate;
        }
      }
    }
  }

  // Prioridad 7: anclaje por ancestro estable (hasta 6 niveles)
  let ancestor = el.parentElement;
  let depth = 0;
  let closestAnchor: { element: Element; expr: string } | null = null;

  while (ancestor && depth < 6 && ancestor.tagName.toLowerCase() !== 'body') {
    const anchorExpr = findUniqueXPathAnchor(ancestor, doc);
    if (anchorExpr) {
      if (!closestAnchor) {
        closestAnchor = { element: ancestor, expr: anchorExpr };
      }

      for (const targetStep of candidateTargetSteps) {
        const expr = `${anchorExpr}//${targetStep}`;
        const candidate = makeCandidate(doc, el, expr, 'parent-anchor');
        if (candidate.isUnique) {
          return candidate;
        }
      }
    }

    ancestor = ancestor.parentElement;
    depth += 1;
  }

  // Si tenemos ancla padre estable, construir ruta relativa corta desde ese ancla
  if (closestAnchor) {
    const segments: string[] = [];
    let cursor: Element | null = el;
    while (cursor && cursor !== closestAnchor.element) {
      segments.unshift(getPositionalStep(cursor));
      cursor = cursor.parentElement;
    }
    const anchored = `${closestAnchor.expr}/${segments.join('/')}`;
    const candidate = makeCandidate(doc, el, anchored, 'parent-anchor');
    if (candidate.isUnique) {
      return candidate;
    }
  }

  // Fallback estructural relativo desde body o ancestro más cercano
  const segments: string[] = [];
  let cursor: Element | null = el;
  while (cursor && cursor.tagName.toLowerCase() !== 'html') {
    const curTag = cursor.tagName.toLowerCase();
    if (curTag === 'body') {
      segments.unshift('//body');
      break;
    }
    const anchor = findUniqueXPathAnchor(cursor, doc);
    if (anchor) {
      segments.unshift(anchor);
      break;
    }
    segments.unshift(getPositionalStep(cursor));
    cursor = cursor.parentElement;
  }

  const expr = segments[0]?.startsWith('//') ? segments.join('/') : `//${segments.join('/')}`;
  return makeCandidate(doc, el, expr, 'structural-path');
}
