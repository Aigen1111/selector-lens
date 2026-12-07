import type { ValidationResult, ValidatorQueryMode } from '../shared/types';
import { detectSelectorMode, lintSelector } from './linter';

const XPATH_ORDERED_SNAPSHOT = 7;

export interface DetailedValidationResult {
  result: ValidationResult;
  matchedElements: Element[];
}

function summarizeNode(node: Node): string {
  if (node.nodeType === 1) {
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    const id = el.id ? `#${el.id}` : '';
    const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
    const shortText = text.length > 48 ? `${text.slice(0, 48)}…` : text;
    return shortText ? `<${tag}${id}> "${shortText}"` : `<${tag}${id}>`;
  }
  const value = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
  return value.length > 60 ? `${value.slice(0, 60)}…` : value;
}

/**
 * Evalúa un selector CSS o XPath contra el documento actual.
 * Devuelve tanto el resumen serializable (para el Side Panel) como los nodos DOM
 * (para resaltarlos desde el Content Script).
 */
export function evaluateSelector(
  query: string,
  doc: Document,
  mode: ValidatorQueryMode = 'auto',
  excludePredicate?: (el: Element) => boolean,
): DetailedValidationResult {
  const trimmed = query.trim();
  const detectedMode = mode === 'auto' ? detectSelectorMode(trimmed) : mode;

  if (!trimmed) {
    return {
      result: {
        query: '',
        detectedMode,
        valid: true,
        matchCount: 0,
        lint: { level: 'safe', score: 100, issues: [] },
        sampleTexts: [],
      },
      matchedElements: [],
    };
  }

  const lint = lintSelector(trimmed, detectedMode);

  try {
    if (detectedMode === 'css') {
      const nodeList = doc.querySelectorAll(trimmed);
      const matchedElements = Array.from(nodeList).filter(
        (el) => !(excludePredicate && excludePredicate(el)),
      );
      return {
        result: {
          query: trimmed,
          detectedMode: 'css',
          valid: true,
          matchCount: matchedElements.length,
          lint,
          sampleTexts: matchedElements.slice(0, 3).map(summarizeNode),
        },
        matchedElements,
      };
    }

    // XPath evaluation
    const snapshot = doc.evaluate(trimmed, doc, null, XPATH_ORDERED_SNAPSHOT, null);
    const matchedElements: Element[] = [];
    const sampleTexts: string[] = [];
    let totalMatches = 0;

    for (let i = 0; i < snapshot.snapshotLength; i += 1) {
      const node = snapshot.snapshotItem(i);
      if (!node) {
        continue;
      }
      if (node.nodeType === 1) {
        const el = node as Element;
        if (excludePredicate && excludePredicate(el)) {
          continue;
        }
        matchedElements.push(el);
      }
      totalMatches += 1;
      if (sampleTexts.length < 3) {
        sampleTexts.push(summarizeNode(node));
      }
    }

    return {
      result: {
        query: trimmed,
        detectedMode: 'xpath',
        valid: true,
        matchCount: totalMatches,
        lint,
        sampleTexts,
      },
      matchedElements,
    };
  } catch (err) {
    const rawMsg =
      err && typeof err === 'object' && 'message' in err
        ? String((err as { message?: unknown }).message ?? '').trim()
        : '';
    const rawName =
      err && typeof err === 'object' && 'name' in err
        ? String((err as { name?: unknown }).name ?? '').trim()
        : '';
    const errorMessage = rawMsg || rawName || 'Sintaxis de selector inválida';
    return {
      result: {
        query: trimmed,
        detectedMode,
        valid: false,
        matchCount: 0,
        error: errorMessage,
        lint,
        sampleTexts: [],
      },
      matchedElements: [],
    };
  }
}
