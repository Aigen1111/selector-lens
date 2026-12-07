/**
 * Escape compatible con CSSOM (CSS.escape) con fallback para entornos sin CSS global (p. ej. jsdom).
 */
export function escapeCssIdent(value: string): string {
  if (typeof globalThis.CSS !== 'undefined' && typeof globalThis.CSS.escape === 'function') {
    return globalThis.CSS.escape(value);
  }

  let result = '';
  const length = value.length;
  for (let i = 0; i < length; i += 1) {
    const codeUnit = value.charCodeAt(i);
    if (codeUnit === 0x0000) {
      result += '\uFFFD';
      continue;
    }
    if (
      (codeUnit >= 0x0001 && codeUnit <= 0x001f) ||
      codeUnit === 0x007f ||
      (i === 0 && codeUnit >= 0x0030 && codeUnit <= 0x0039) ||
      (i === 1 && codeUnit >= 0x0030 && codeUnit <= 0x0039 && value.charCodeAt(0) === 0x002d)
    ) {
      result += `\\${codeUnit.toString(16)} `;
      continue;
    }
    if (i === 0 && length === 1 && codeUnit === 0x002d) {
      result += `\\${value.charAt(i)}`;
      continue;
    }
    if (
      codeUnit >= 0x0080 ||
      codeUnit === 0x002d ||
      codeUnit === 0x005f ||
      (codeUnit >= 0x0030 && codeUnit <= 0x0039) ||
      (codeUnit >= 0x0041 && codeUnit <= 0x005a) ||
      (codeUnit >= 0x0061 && codeUnit <= 0x007a)
    ) {
      result += value.charAt(i);
      continue;
    }
    result += `\\${value.charAt(i)}`;
  }
  return result;
}

/** Escapa valores de atributo CSS dentro de comillas dobles `[attr="..."]`. */
export function escapeCssAttrValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\a ');
}

/**
 * Escapa un string para XPath 1.0.
 * Si contiene tanto comilla simple como doble, usa concat(...).
 */
export function escapeXPathLiteral(value: string): string {
  if (!value.includes("'")) {
    return `'${value}'`;
  }
  if (!value.includes('"')) {
    return `"${value}"`;
  }
  const parts = value.split("'");
  const tokens: string[] = [];
  parts.forEach((part, idx) => {
    if (part.length > 0) {
      tokens.push(`'${part}'`);
    }
    if (idx < parts.length - 1) {
      tokens.push(`"'"`);
    }
  });
  return `concat(${tokens.join(', ')})`;
}

/** Escapa un selector para incrustarlo dentro de una cadena JS con comillas simples. */
export function escapeJsSingleQuoted(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, '\\n');
}
