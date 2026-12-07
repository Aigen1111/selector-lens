import type { FragilityLevel, LintIssue, LintReport } from '../shared/types';
import { isDynamicHashClass, isDynamicId, isUtilityClass } from './heuristics';

export function detectSelectorMode(query: string): 'css' | 'xpath' {
  const trimmed = query.trim();
  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('./') ||
    trimmed.startsWith('(/') ||
    trimmed.startsWith('(//') ||
    trimmed.startsWith('..')
  ) {
    return 'xpath';
  }
  return 'css';
}

function extractCssClasses(selector: string): string[] {
  // Eliminar literales entre comillas para no confundir URLs o textos con clases
  const stripped = selector.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '');
  const classes: string[] = [];
  const regex = /\.([a-zA-Z0-9_\\-]+)/g;
  let match: RegExpExecArray | null = regex.exec(stripped);
  while (match !== null) {
    classes.push(match[1].replace(/\\/g, ''));
    match = regex.exec(stripped);
  }
  return classes;
}

function extractCssIds(selector: string): string[] {
  const stripped = selector.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '');
  const ids: string[] = [];
  const regex = /#([a-zA-Z0-9_:\\-]+)/g;
  let match: RegExpExecArray | null = regex.exec(stripped);
  while (match !== null) {
    ids.push(match[1].replace(/\\/g, ''));
    match = regex.exec(stripped);
  }
  return ids;
}

function extractXPathAttrValues(xpath: string, attr: 'id' | 'class'): string[] {
  const values: string[] = [];
  const regex = new RegExp(`@${attr}\\s*=\\s*(?:'([^']*)'|"([^"]*)")`, 'g');
  let match: RegExpExecArray | null = regex.exec(xpath);
  while (match !== null) {
    const val = match[1] ?? match[2] ?? '';
    if (val) {
      values.push(val);
    }
    match = regex.exec(xpath);
  }
  if (attr === 'class') {
    const containsRegex = /contains\([^,]*@class[^,]*,\s*(?:'([^']*)'|"([^"]*)")\)/g;
    let cMatch: RegExpExecArray | null = containsRegex.exec(xpath);
    while (cMatch !== null) {
      const val = (cMatch[1] ?? cMatch[2] ?? '').trim();
      if (val) {
        values.push(val);
      }
      cMatch = containsRegex.exec(xpath);
    }
  }
  return values;
}

function buildReport(issues: LintIssue[]): LintReport {
  let score = 100;
  for (const issue of issues) {
    score -= issue.severity === 'danger' ? 30 : 15;
  }
  score = Math.max(0, score);

  let level: FragilityLevel = 'safe';
  if (issues.some((i) => i.severity === 'danger')) {
    level = 'danger';
  } else if (issues.length > 0) {
    level = 'warn';
  }

  return { level, score, issues };
}

/**
 * Linter de fragilidad para selectores CSS y XPath.
 * Advierte sobre :nth-child, rutas absolutas largas, índices posicionales,
 * clases con hashes dinámicos, IDs volátiles y cadenas genéricas.
 */
export function lintSelector(selector: string, mode?: 'css' | 'xpath'): LintReport {
  const trimmed = selector.trim();
  if (!trimmed) {
    return { level: 'safe', score: 100, issues: [] };
  }

  const resolvedMode = mode ?? detectSelectorMode(trimmed);
  const issues: LintIssue[] = [];

  if (resolvedMode === 'css') {
    // 1. :nth-child / :nth-last-child
    if (/:nth-(?:last-)?child\s*\(/i.test(trimmed)) {
      issues.push({
        code: 'NTH_CHILD',
        severity: 'danger',
        message: 'Usa :nth-child(), que se rompe ante cualquier nodo insertado o reordenado.',
        suggestion: 'Ancla por data-testid, id estable, aria-label o un contenedor padre semántico.',
      });
    } else if (/:(?:nth-(?:last-)?of-type\s*\(|first-child|last-child)/i.test(trimmed)) {
      issues.push({
        code: 'NTH_OF_TYPE',
        severity: 'warn',
        message: 'Depende de posición entre hermanos (:nth-of-type / :first-child / :last-child).',
        suggestion: 'Prefiere un atributo semántico o texto limpio con XPath si el orden puede cambiar.',
      });
    }

    // 2. Ruta absoluta desde html/body
    if (/^(?:html|body)\s*(?:>|\s)/i.test(trimmed)) {
      issues.push({
        code: 'ABSOLUTE_PATH',
        severity: 'danger',
        message: 'Ruta absoluta desde html/body; cualquier cambio de layout la invalidará.',
        suggestion: 'Recorta el selector empezando desde el ancestro estable más cercano.',
      });
    }

    // 3. Profundidad excesiva
    const stripped = trimmed.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '');
    const depth = stripped
      .split(/\s*(?:>|~|\+|\s+)\s*/)
      .filter((seg) => seg.length > 0).length;
    if (depth >= 5) {
      issues.push({
        code: 'DEEP_SELECTOR',
        severity: depth >= 7 ? 'danger' : 'warn',
        message: `Selector demasiado profundo (${depth} niveles).`,
        suggestion: 'Reduce la cadena usando un atributo de prueba o un ancestro estable más cercano.',
      });
    }

    // 4. Cadena de etiquetas genéricas (div > div > div)
    if (/(?:^|[\s>+])(?:div|span)(?:\s*>\s*(?:div|span)){2,}/i.test(stripped)) {
      issues.push({
        code: 'GENERIC_CHAIN',
        severity: 'warn',
        message: 'Encadena múltiples contenedores genéricos (div/span).',
        suggestion: 'Usa selector descendiente con espacio desde un ancestro estable en lugar de `> div > div`.',
      });
    }

    // 5. Clases con hash dinámico o exceso de utilitarias
    const classes = extractCssClasses(trimmed);
    const dynamicClasses = classes.filter((c) => isDynamicHashClass(c));
    if (dynamicClasses.length > 0) {
      issues.push({
        code: 'DYNAMIC_HASH_CLASS',
        severity: 'danger',
        message: `Posible clase autogenerada/hash detectada: .${dynamicClasses.slice(0, 2).join(', .')}.`,
        suggestion: 'Evita clases de CSS Modules/CSS-in-JS; cambia cada hash cambiará en el próximo build.',
      });
    }

    const utilityClasses = classes.filter((c) => !isDynamicHashClass(c) && isUtilityClass(c));
    if (utilityClasses.length >= 2) {
      issues.push({
        code: 'UTILITY_CLASS',
        severity: 'warn',
        message: `Depende de clases utilitarias de estilo (.${utilityClasses.slice(0, 3).join(', .')}).`,
        suggestion: 'Las clases visuales suelen cambiar en rediseños; prioriza atributos semánticos.',
      });
    }

    // 6. IDs dinámicos
    const ids = extractCssIds(trimmed);
    const dynamicIds = ids.filter((id) => isDynamicId(id));
    if (dynamicIds.length > 0) {
      issues.push({
        code: 'DYNAMIC_ID',
        severity: 'danger',
        message: `Posible ID autogenerado/volátil detectado: #${dynamicIds[0]}.`,
        suggestion: 'Los IDs de React/Radix/UUID cambian entre sesiones; usa otro atributo.',
      });
    }
  } else {
    // XPath linting
    // 1. Ruta absoluta /html o /body
    if (/^\/(?:html|body)(?:\/|$)/i.test(trimmed)) {
      issues.push({
        code: 'ABSOLUTE_PATH',
        severity: 'danger',
        message: 'XPath absoluto desde /html o /body: extremadamente frágil.',
        suggestion: 'Convierte a XPath relativo (//...) anclado en atributos estables o texto.',
      });
    }

    // 2. Índices posicionales [1], [2], [last()], position()
    const positionalMatches = trimmed.match(/\[\s*(?:\d+|last\(\)|position\(\)[^\]]*)\s*\]/g) ?? [];
    if (positionalMatches.length > 0) {
      const severe = positionalMatches.length >= 2 || /\/(?:div|span)\[\d+\]/i.test(trimmed);
      issues.push({
        code: 'POSITIONAL_XPATH',
        severity: severe ? 'danger' : 'warn',
        message: `Usa índices posicionales (${positionalMatches.slice(0, 3).join(', ')}).`,
        suggestion: 'Reemplaza índices por predicados con atributos o normalize-space().',
      });
    }

    // 3. Profundidad excesiva
    const stripped = trimmed.replace(/"[^"]*"|'[^']*'/g, '');
    const segments = stripped.split(/\/+/).filter(Boolean);
    if (segments.length >= 5) {
      issues.push({
        code: 'DEEP_SELECTOR',
        severity: segments.length >= 7 ? 'danger' : 'warn',
        message: `XPath demasiado largo (${segments.length} pasos).`,
        suggestion: 'Usa salto relativo `//` desde un ancestro con atributo estable.',
      });
    }

    // 4. Cadena genérica /div/div/div
    if (/\/(?:div|span)(?:\[\d+\])?\/(?:div|span)(?:\[\d+\])?\/(?:div|span)/i.test(stripped)) {
      issues.push({
        code: 'GENERIC_CHAIN',
        severity: 'warn',
        message: 'Encadena múltiples nodos genéricos div/span.',
        suggestion: 'Simplifica con un ancla padre estable y `//`.',
      });
    }

    // 5. Clases dinámicas en @class
    const xpathClasses = extractXPathAttrValues(trimmed, 'class')
      .flatMap((v) => v.split(/\s+/))
      .filter(Boolean);
    const dynamicClasses = xpathClasses.filter((c) => isDynamicHashClass(c));
    if (dynamicClasses.length > 0) {
      issues.push({
        code: 'DYNAMIC_HASH_CLASS',
        severity: 'danger',
        message: `Clase con posible hash dinámico en @class: ${dynamicClasses[0]}.`,
        suggestion: 'Evita filtrar por clases autogeneradas.',
      });
    }

    // 6. IDs dinámicos en @id
    const xpathIds = extractXPathAttrValues(trimmed, 'id');
    const dynamicIds = xpathIds.filter((id) => isDynamicId(id));
    if (dynamicIds.length > 0) {
      issues.push({
        code: 'DYNAMIC_ID',
        severity: 'danger',
        message: `ID posiblemente autogenerado en @id: ${dynamicIds[0]}.`,
        suggestion: 'Reemplaza @id volátil por data-testid, aria-label o texto.',
      });
    }
  }

  return buildReport(issues);
}
