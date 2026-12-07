import type { SelectorCandidate, SelectorStrategy } from '../shared/types';
import { escapeCssAttrValue, escapeCssIdent } from './cssEscape';
import {
  isDynamicId,
  isUsableSemanticAttrValue,
  partitionClasses,
  SEMANTIC_ATTRIBUTES,
  TEST_ATTRIBUTES,
} from './heuristics';
import { lintSelector } from './linter';

const LANDMARK_TAGS = new Set([
  'main',
  'nav',
  'header',
  'footer',
  'aside',
  'section',
  'article',
  'form',
  'dialog',
  'table',
  'thead',
  'tbody',
]);

function countCssMatches(doc: Document, selector: string, target: Element): {
  count: number;
  matchesTarget: boolean;
} {
  try {
    const nodes = doc.querySelectorAll(selector);
    const count = nodes.length;
    if (count === 0) {
      return { count: 0, matchesTarget: false };
    }
    for (let i = 0; i < count; i += 1) {
      if (nodes[i] === target) {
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
  selector: string,
  strategy: SelectorStrategy,
): SelectorCandidate {
  const { count, matchesTarget } = countCssMatches(doc, selector, target);
  return {
    selector,
    strategy,
    matchCount: count,
    isUnique: count === 1 && matchesTarget,
    lint: lintSelector(selector, 'css'),
  };
}

function formatAttrSelector(attr: string, value: string): string {
  return `[${attr}="${escapeCssAttrValue(value)}"]`;
}

/** Construye la mejor pieza local (no necesariamente única globalmente) para un elemento. */
function buildLocalCssDescriptors(el: Element): Array<{ part: string; strategy: SelectorStrategy }> {
  const tag = el.tagName.toLowerCase();
  const parts: Array<{ part: string; strategy: SelectorStrategy }> = [];

  for (const attr of TEST_ATTRIBUTES) {
    const val = el.getAttribute(attr);
    if (val && val.trim()) {
      const attrSel = formatAttrSelector(attr, val.trim());
      parts.push({ part: attrSel, strategy: 'testid' });
      parts.push({ part: `${tag}${attrSel}`, strategy: 'testid' });
    }
  }

  const id = el.getAttribute('id');
  if (id && !isDynamicId(id)) {
    parts.push({ part: `#${escapeCssIdent(id.trim())}`, strategy: 'id' });
  }

  const semanticPairs: Array<{ attr: string; value: string }> = [];
  for (const attr of SEMANTIC_ATTRIBUTES) {
    const val = el.getAttribute(attr);
    if (isUsableSemanticAttrValue(attr, val)) {
      semanticPairs.push({ attr, value: val!.trim() });
    }
  }

  for (const { attr, value } of semanticPairs) {
    const attrSel = formatAttrSelector(attr, value);
    // Para atributos muy genéricos como type/role, siempre anteponer etiqueta
    if (attr === 'type' || attr === 'role') {
      parts.push({ part: `${tag}${attrSel}`, strategy: 'semantic-attr' });
    } else {
      parts.push({ part: `${tag}${attrSel}`, strategy: 'semantic-attr' });
      parts.push({ part: attrSel, strategy: 'semantic-attr' });
    }
  }

  // Combinación de 2 atributos semánticos (ej. input[name="email"][type="email"])
  if (semanticPairs.length >= 2) {
    const first = semanticPairs[0];
    const second = semanticPairs[1];
    parts.push({
      part: `${tag}${formatAttrSelector(first.attr, first.value)}${formatAttrSelector(second.attr, second.value)}`,
      strategy: 'semantic-attr',
    });
  }

  const { stable } = partitionClasses(el.classList);
  for (const cls of stable.slice(0, 3)) {
    const escaped = `.${escapeCssIdent(cls)}`;
    parts.push({ part: `${tag}${escaped}`, strategy: 'stable-class' });
    parts.push({ part: escaped, strategy: 'stable-class' });
  }
  if (stable.length >= 2) {
    const combo = stable
      .slice(0, 2)
      .map((c) => `.${escapeCssIdent(c)}`)
      .join('');
    parts.push({ part: `${tag}${combo}`, strategy: 'stable-class' });
  }

  // Combinación clase estable + atributo semántico
  if (stable.length > 0 && semanticPairs.length > 0) {
    const cls = `.${escapeCssIdent(stable[0])}`;
    const sem = formatAttrSelector(semanticPairs[0].attr, semanticPairs[0].value);
    parts.push({ part: `${tag}${cls}${sem}`, strategy: 'semantic-attr' });
  }

  return parts;
}

/** Devuelve el descriptor local más conciso de un nodo (para usar en anclas padre/hermano). */
function getBestCompactLocalPart(el: Element): string {
  const tag = el.tagName.toLowerCase();

  for (const attr of TEST_ATTRIBUTES) {
    const val = el.getAttribute(attr);
    if (val && val.trim()) {
      return formatAttrSelector(attr, val.trim());
    }
  }

  const id = el.getAttribute('id');
  if (id && !isDynamicId(id)) {
    return `#${escapeCssIdent(id.trim())}`;
  }

  for (const attr of SEMANTIC_ATTRIBUTES) {
    const val = el.getAttribute(attr);
    if (isUsableSemanticAttrValue(attr, val)) {
      return `${tag}${formatAttrSelector(attr, val!.trim())}`;
    }
  }

  const { stable } = partitionClasses(el.classList);
  if (stable.length > 0) {
    return `${tag}.${escapeCssIdent(stable[0])}`;
  }

  return tag;
}

/** Busca el mejor ancla única para un elemento (usado para ancestros o hermanos previos). */
function findUniqueAnchorFor(el: Element, doc: Document): string | null {
  const tag = el.tagName.toLowerCase();
  if (tag === 'html' || tag === 'body') {
    return null;
  }

  const locals = buildLocalCssDescriptors(el);
  for (const { part } of locals) {
    const { count, matchesTarget } = countCssMatches(doc, part, el);
    if (count === 1 && matchesTarget) {
      return part;
    }
  }

  if (LANDMARK_TAGS.has(tag)) {
    const { count, matchesTarget } = countCssMatches(doc, tag, el);
    if (count === 1 && matchesTarget) {
      return tag;
    }
  }

  return null;
}

function getNthOfTypeSegment(el: Element): string {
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
  return `${tag}:nth-of-type(${index})`;
}

/**
 * Genera el Smart CSS Selector anti-fragilidad siguiendo la cascada de prioridades:
 * 1. data-testid / data-cy / data-test / data-qa
 * 2. id estable
 * 3. aria-label y atributos semánticos
 * 4. clases semánticas estables (ignorando hashes dinámicos y utilitarias)
 * 5. anclaje por hermano adyacente (`+`)
 * 6. anclaje por contenedor padre estable (descendiente o cadena corta)
 * 7. fallback estructural mínimo con :nth-of-type
 */
export function generateSmartCss(el: Element, doc: Document): SelectorCandidate {
  const tag = el.tagName.toLowerCase();

  if (tag === 'html' || tag === 'body') {
    return makeCandidate(doc, el, tag, 'structural-path');
  }

  // Prioridades 1–4: selector directo sobre el propio elemento
  const directDescriptors = buildLocalCssDescriptors(el);
  for (const { part, strategy } of directDescriptors) {
    const candidate = makeCandidate(doc, el, part, strategy);
    if (candidate.isUnique) {
      return candidate;
    }
  }

  // Si es una etiqueta landmark única (ej. único <main>, único <form>)
  if (LANDMARK_TAGS.has(tag)) {
    const landmarkCandidate = makeCandidate(doc, el, tag, 'semantic-attr');
    if (landmarkCandidate.isUnique) {
      return landmarkCandidate;
    }
  }

  const targetLocalParts = Array.from(
    new Set([
      ...directDescriptors.slice(0, 4).map((d) => d.part),
      getBestCompactLocalPart(el),
      tag,
    ]),
  );

  // Prioridad 5: anclaje por hermano adyacente (`prev + target`)
  const prevSibling = el.previousElementSibling;
  if (prevSibling) {
    const prevAnchor = findUniqueAnchorFor(prevSibling, doc);
    if (prevAnchor) {
      for (const localPart of targetLocalParts) {
        const sel = `${prevAnchor} + ${localPart}`;
        const candidate = makeCandidate(doc, el, sel, 'adjacent-sibling');
        if (candidate.isUnique) {
          return candidate;
        }
      }
    }
  }

  // Prioridad 6: anclaje por contenedor padre estable (hasta 6 niveles arriba)
  let ancestor = el.parentElement;
  let depth = 0;
  let closestStableAnchor: { element: Element; selector: string } | null = null;

  while (ancestor && depth < 6 && ancestor.tagName.toLowerCase() !== 'body') {
    const anchorSel = findUniqueAnchorFor(ancestor, doc);
    if (anchorSel) {
      if (!closestStableAnchor) {
        closestStableAnchor = { element: ancestor, selector: anchorSel };
      }

      // 6a. Descendiente directo con espacio (resistente a wrappers intermedios)
      for (const localPart of targetLocalParts) {
        const sel = `${anchorSel} ${localPart}`;
        const candidate = makeCandidate(doc, el, sel, 'parent-anchor');
        if (candidate.isUnique) {
          return candidate;
        }
      }

      // 6b. Hermano adyacente dentro del ancla padre (`anchor prevLocal + targetLocal`)
      if (prevSibling) {
        const prevLocal = getBestCompactLocalPart(prevSibling);
        for (const localPart of targetLocalParts) {
          const sel = `${anchorSel} ${prevLocal} + ${localPart}`;
          const candidate = makeCandidate(doc, el, sel, 'adjacent-sibling');
          if (candidate.isUnique) {
            return candidate;
          }
        }
      }

      // 6c. Cadena con hijo directo desde el ancla si está cerca (<= 3 niveles)
      if (depth <= 2) {
        const chain: string[] = [];
        let cursor: Element | null = el;
        while (cursor && cursor !== ancestor) {
          chain.unshift(getBestCompactLocalPart(cursor));
          cursor = cursor.parentElement;
        }
        const directChain = `${anchorSel} > ${chain.join(' > ')}`;
        const candidate = makeCandidate(doc, el, directChain, 'parent-anchor');
        if (candidate.isUnique) {
          return candidate;
        }
      }
    }

    ancestor = ancestor.parentElement;
    depth += 1;
  }

  // Prioridad 6d: ancla padre estable + :nth-of-type mínimo en la cadena
  if (closestStableAnchor) {
    const segments: string[] = [];
    let cursor: Element | null = el;
    while (cursor && cursor !== closestStableAnchor.element) {
      const compact = getBestCompactLocalPart(cursor);
      const needsNth = compact === cursor.tagName.toLowerCase();
      segments.unshift(needsNth ? getNthOfTypeSegment(cursor) : compact);
      cursor = cursor.parentElement;
    }

    const anchoredPath = `${closestStableAnchor.selector} > ${segments.join(' > ')}`;
    const candidate = makeCandidate(doc, el, anchoredPath, 'parent-anchor');
    if (candidate.isUnique) {
      return candidate;
    }

    // Si aún colisiona (p. ej. dos hijos con la misma clase estable), forzar nth-of-type en el destino
    const lastIdx = segments.length - 1;
    if (lastIdx >= 0) {
      segments[lastIdx] = getNthOfTypeSegment(el);
      const forcedAnchored = `${closestStableAnchor.selector} > ${segments.join(' > ')}`;
      const forcedCandidate = makeCandidate(doc, el, forcedAnchored, 'parent-anchor');
      if (forcedCandidate.isUnique) {
        return forcedCandidate;
      }
    }
  }

  // Prioridad 7: fallback estructural acotado
  const fallbackSegments: string[] = [];
  let cursor: Element | null = el;
  while (cursor && cursor.tagName.toLowerCase() !== 'html') {
    const currentTag = cursor.tagName.toLowerCase();
    if (currentTag === 'body') {
      fallbackSegments.unshift('body');
      break;
    }
    const anchor = findUniqueAnchorFor(cursor, doc);
    if (anchor) {
      fallbackSegments.unshift(anchor);
      break;
    }
    fallbackSegments.unshift(getNthOfTypeSegment(cursor));
    cursor = cursor.parentElement;
  }

  const fallbackSelector = fallbackSegments.join(' > ');
  return makeCandidate(doc, el, fallbackSelector, 'structural-path');
}
