import type { ExtractedElementData, MoneyMatch } from '../shared/types';
import { escapeCssIdent } from './cssEscape';
import { isDynamicHashClass, isUtilityClass, partitionClasses } from './heuristics';

const IGNORED_TEXT_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'SVG',
  'TEMPLATE',
  'HEAD',
  'META',
  'LINK',
  'IFRAME',
]);

const BLOCK_TAGS = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'DD',
  'DIV',
  'DL',
  'DT',
  'FIGCAPTION',
  'FIGURE',
  'FOOTER',
  'FORM',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HR',
  'LI',
  'MAIN',
  'NAV',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'TABLE',
  'TBODY',
  'TD',
  'TH',
  'THEAD',
  'TR',
  'UL',
]);

const CURRENCY_ALIASES: Record<string, string> = {
  $: 'USD/$',
  'US$': 'USD',
  USD: 'USD',
  U$S: 'USD',
  '€': 'EUR',
  EUR: 'EUR',
  '£': 'GBP',
  GBP: 'GBP',
  MX$: 'MXN',
  MXN: 'MXN',
  COP: 'COP',
  ARS: 'ARS',
  CLP: 'CLP',
  PEN: 'PEN',
  'S/': 'PEN',
  'S/.': 'PEN',
  R$: 'BRL',
  BRL: 'BRL',
  CAD: 'CAD',
  C$: 'CAD',
  AUD: 'AUD',
  A$: 'AUD',
  CHF: 'CHF',
  CRC: 'CRC',
  '₡': 'CRC',
  UYU: 'UYU',
  DOP: 'DOP',
  RD$: 'DOP',
  GTQ: 'GTQ',
  PYG: 'PYG',
  BOB: 'BOB',
  Bs: 'BOB',
};

const PERIOD_PATTERN =
  /\b(?:\/\s*|por\s+|per\s+|al\s+)?(hora|hr|h|día|dia|day|semana|week|wk|mes|mensual|mensuales|month|mo|año|ano|anual|anuales|year|yr)\b/i;

// Soporta:
// - Prefijo símbolo/código: "$1,500", "US$ 2.500 - 3.200/mes", "€45,90", "S/ 4,500", "MXN 25,000 - 35,000", "$80k - $120k"
// - Sufijo código: "45.000 EUR", "80k-100k USD", "2,500 USD / mes"
const MONEY_PREFIX_RE =
  /(US\$|U\$S|MX\$|RD\$|S\/\.?|R\$|C\$|A\$|USD|EUR|GBP|MXN|COP|ARS|CLP|PEN|BRL|CAD|AUD|CHF|CRC|UYU|DOP|GTQ|[$€£₡])\s*(\d{1,3}(?:[.,\s]\d{3})+|\d+(?:[.,]\d{1,2})?)(\s*[kKmM]\b)?(?:\s*(?:-|–|—|a|to)\s*(?:(?:US\$|U\$S|MX\$|RD\$|S\/\.?|R\$|C\$|A\$|USD|EUR|GBP|MXN|COP|ARS|CLP|PEN|BRL|CAD|AUD|CHF|CRC|UYU|DOP|GTQ|[$€£₡])\s*)?(\d{1,3}(?:[.,\s]\d{3})+|\d+(?:[.,]\d{1,2})?)(\s*[kKmM]\b)?)?(?:\s*(?:USD|EUR|GBP|MXN|COP|ARS|CLP|PEN|BRL|CAD|AUD|CHF|CRC|UYU|DOP|GTQ)\b)?(?:\s*(?:\/\s*|por\s+|per\s+|al\s+)?(?:hora|hr|día|dia|day|semana|week|wk|mes|mensual|mensuales|month|mo|año|ano|anual|anuales|year|yr)\b)?/gi;

const MONEY_SUFFIX_RE =
  /\b(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)(\s*[kKmM])?(?:\s*(?:-|–|—|a|to)\s*(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)(\s*[kKmM])?)?\s*(USD|EUR|GBP|MXN|COP|ARS|CLP|PEN|BRL|CAD|AUD|CHF|CRC|UYU|DOP|GTQ|dólares|dolares|euros|pesos|soles)\b(?:\s*(?:\/\s*|por\s+|per\s+|al\s+)?(?:hora|hr|día|dia|day|semana|week|wk|mes|mensual|mensuales|month|mo|año|ano|anual|anuales|year|yr)\b)?/gi;

const SUFFIX_WORD_CURRENCY: Record<string, string> = {
  dólares: 'USD',
  dolares: 'USD',
  euros: 'EUR',
  pesos: 'PESOS',
  soles: 'PEN',
};

/**
 * Parsea números monetarios manejando formatos anglosajones (1,250.50) y europeos/latinos (1.250,50 o 5.000.000),
 * además de sufijos k/M (ej. 80k -> 80000).
 */
export function parseLocalizedMoneyNumber(rawNumber: string, suffix?: string): number | null {
  const cleaned = rawNumber.replace(/\s+/g, '').trim();
  if (!cleaned) {
    return null;
  }

  let normalized = cleaned;
  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  if (hasComma && hasDot) {
    // El último separador suele ser el decimal
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (hasComma) {
    const parts = cleaned.split(',');
    const last = parts[parts.length - 1];
    if (parts.length === 2 && last.length <= 2) {
      normalized = cleaned.replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (hasDot) {
    const parts = cleaned.split('.');
    const last = parts[parts.length - 1];
    // 5.000.000 o 12.000 -> separador de miles
    if (parts.length > 2 || (parts.length === 2 && last.length === 3 && parts[0].length <= 3)) {
      normalized = cleaned.replace(/\./g, '');
    }
  }

  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed)) {
    return null;
  }

  const mult = suffix?.trim().toLowerCase();
  if (mult === 'k') {
    return Math.round(parsed * 1000 * 100) / 100;
  }
  if (mult === 'm') {
    return Math.round(parsed * 1_000_000 * 100) / 100;
  }
  return parsed;
}

function normalizeCurrency(token: string, fullMatch: string): string {
  const upper = token.trim().toUpperCase();
  const lower = token.trim().toLowerCase();
  if (SUFFIX_WORD_CURRENCY[lower]) {
    return SUFFIX_WORD_CURRENCY[lower];
  }
  // Si el símbolo fue "$" pero en el texto completo aparece un código ISO (ej. "$3,000 MXN" o "$4,000 USD")
  if (token === '$') {
    const iso = fullMatch.match(/\b(USD|MXN|COP|ARS|CLP|CAD|AUD|UYU|DOP|EUR|GBP|PEN|BRL)\b/i);
    if (iso) {
      return iso[1].toUpperCase();
    }
  }
  return CURRENCY_ALIASES[token] ?? CURRENCY_ALIASES[upper] ?? upper;
}

/** Extrae todos los montos de dinero/salarios/precios de un texto plano. */
export function extractMoneyMatches(text: string): MoneyMatch[] {
  const normalized = text.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return [];
  }

  const matches: MoneyMatch[] = [];
  const seenSpans: Array<[number, number]> = [];

  const overlaps = (start: number, end: number): boolean =>
    seenSpans.some(([s, e]) => start < e && end > s);

  MONEY_PREFIX_RE.lastIndex = 0;
  let m: RegExpExecArray | null = MONEY_PREFIX_RE.exec(normalized);
  while (m !== null) {
    const raw = m[0].trim();
    const start = m.index;
    const end = start + raw.length;
    const amountMin = parseLocalizedMoneyNumber(m[2], m[3]);
    if (amountMin !== null && !overlaps(start, end)) {
      const amountMax = m[4] ? parseLocalizedMoneyNumber(m[4], m[5] ?? m[3]) : null;
      const periodMatch = raw.match(PERIOD_PATTERN);
      matches.push({
        raw,
        currency: normalizeCurrency(m[1], raw),
        amountMin,
        amountMax,
        period: periodMatch ? periodMatch[1].toLowerCase() : '',
      });
      seenSpans.push([start, end]);
    }
    m = MONEY_PREFIX_RE.exec(normalized);
  }

  MONEY_SUFFIX_RE.lastIndex = 0;
  m = MONEY_SUFFIX_RE.exec(normalized);
  while (m !== null) {
    const raw = m[0].trim();
    const start = m.index;
    const end = start + raw.length;
    const amountMin = parseLocalizedMoneyNumber(m[1], m[2]);
    if (amountMin !== null && !overlaps(start, end)) {
      const amountMax = m[3] ? parseLocalizedMoneyNumber(m[3], m[4] ?? m[2]) : null;
      const periodMatch = raw.match(PERIOD_PATTERN);
      matches.push({
        raw,
        currency: normalizeCurrency(m[5], raw),
        amountMin,
        amountMax,
        period: periodMatch ? periodMatch[1].toLowerCase() : '',
      });
      seenSpans.push([start, end]);
    }
    m = MONEY_SUFFIX_RE.exec(normalized);
  }

  return matches;
}

function isHiddenByStyle(el: Element): boolean {
  if (el.getAttribute('aria-hidden') === 'true' || el.hasAttribute('hidden')) {
    return true;
  }
  const styleAttr = el.getAttribute('style');
  if (styleAttr && /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(styleAttr)) {
    return true;
  }
  const win = el.ownerDocument?.defaultView;
  if (win && typeof win.getComputedStyle === 'function') {
    try {
      const cs = win.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') {
        return true;
      }
    } catch {
      // Ignorar errores en entornos sin estilos computados
    }
  }
  return false;
}

/**
 * Extrae texto plano limpio y legible de un nodo DOM (sin HTML, sin scripts/SVGs ocultos,
 * conservando saltos de línea entre bloques para separar título, empresa, salario, ubicación).
 */
export function extractPlainText(el: Element): string {
  const chunks: string[] = [];

  const walk = (node: Node): void => {
    if (node.nodeType === 3) {
      const text = (node.nodeValue ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ');
      if (text.trim()) {
        chunks.push(text);
      }
      return;
    }

    if (node.nodeType !== 1) {
      return;
    }

    const elem = node as Element;
    const tag = elem.tagName.toUpperCase();
    if (IGNORED_TEXT_TAGS.has(tag) || isHiddenByStyle(elem)) {
      return;
    }

    if (tag === 'BR') {
      chunks.push('\n');
      return;
    }

    const isBlock = BLOCK_TAGS.has(tag);
    if (isBlock) {
      chunks.push('\n');
    }

    // Si un contenedor solo agrupa hijos elemento (p. ej. badges/pills en flex/grid) sin texto directo
    // entre ellos, separar cada hijo con salto de línea para no mezclar salario, ubicación y fecha.
    const hasDirectText = Array.from(elem.childNodes).some(
      (child) => child.nodeType === 3 && (child.nodeValue ?? '').trim().length > 0,
    );
    const separateElementChildren = !hasDirectText && elem.children.length >= 2;

    for (let i = 0; i < elem.childNodes.length; i += 1) {
      const child = elem.childNodes[i];
      if (separateElementChildren && child.nodeType === 1) {
        chunks.push('\n');
      }
      walk(child);
      if (separateElementChildren && child.nodeType === 1) {
        chunks.push('\n');
      }
    }

    if (isBlock) {
      chunks.push('\n');
    }
  };

  walk(el);

  const lines = chunks
    .join('')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  // Deduplicar líneas adyacentes idénticas (común en badges/sr-only mal marcados)
  const deduped: string[] = [];
  for (const line of lines) {
    if (deduped[deduped.length - 1] !== line) {
      deduped.push(line);
    }
  }

  return deduped.join('\n');
}

export function resolveElementLink(el: Element): string | null {
  const anchor =
    el.tagName.toLowerCase() === 'a'
      ? (el as HTMLAnchorElement)
      : (el.querySelector('a[href]') as HTMLAnchorElement | null) ??
        (el.closest('a[href]') as HTMLAnchorElement | null);

  if (!anchor) {
    return null;
  }
  const rawHref = anchor.getAttribute('href')?.trim();
  if (!rawHref || rawHref === '#' || rawHref.startsWith('javascript:')) {
    return null;
  }
  try {
    const base = el.ownerDocument?.location?.href || 'https://example.com';
    return new URL(rawHref, base).href;
  } catch {
    return rawHref;
  }
}

export function resolveElementImage(el: Element): string | null {
  const img =
    el.tagName.toLowerCase() === 'img'
      ? (el as HTMLImageElement)
      : (el.querySelector('img[src]') as HTMLImageElement | null);
  if (!img) {
    return null;
  }
  const src = img.getAttribute('src')?.trim();
  if (!src || src.startsWith('data:image/svg')) {
    return null;
  }
  try {
    const base = el.ownerDocument?.location?.href || 'https://example.com';
    return new URL(src, base).href;
  } catch {
    return src;
  }
}

const LOCATION_HINT_RE =
  /\b(remoto|remote|híbrido|hibrido|hybrid|presencial|on-?site|en sitio|cdmx|ciudad de méxico|guadalajara|monterrey|bogotá|medellín|lima|buenos aires|santiago|madrid|barcelona|méxico|colombia|argentina|chile|perú|españa|usa|united states|worldwide|global)\b/i;

const DATE_HINT_RE =
  /\b(hoy|ayer|today|yesterday|recién publicado|just posted|hace\s+\d+\s*(?:min|hora|horas|día|días|dia|dias|semana|semanas|mes|meses)|posted\s+\d+|\d+\s*(?:d|h|w|mo)\s+ago|\d+\s*(?:days?|hours?|weeks?|months?)\s+ago)\b/i;

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;

/**
 * Extrae datos limpios en texto plano + campos estructurados (título, empresa, salario,
 * ubicación, fecha, enlace, email) de un único elemento seleccionado.
 */
export function extractElementData(el: Element): ExtractedElementData {
  const plainText = extractPlainText(el);
  const rawLines = plainText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const headingEl = el.querySelector('h1, h2, h3, h4, [role="heading"]');
  const headingText = headingEl ? extractPlainText(headingEl).replace(/\n+/g, ' ').trim() : '';
  const title = headingText || rawLines[0] || '';
  const link = resolveElementLink(el);
  const image = resolveElementImage(el);
  const money = extractMoneyMatches(plainText);

  const fields: Array<{ label: string; value: string }> = [];
  if (title) {
    fields.push({ label: 'Título', value: title });
  }

  let location = '';
  let postedDate = '';
  let company = '';

  const companyEl = el.querySelector('[class*="company" i], [class*="empresa" i], [data-testid*="company" i]');
  if (companyEl) {
    company = extractPlainText(companyEl).replace(/\n+/g, ' ').trim();
  }

  const tokens = rawLines.flatMap((line) =>
    line
      .split(/\s*[·•|]\s*/)
      .map((part) => part.trim())
      .filter(Boolean),
  );

  for (const token of tokens) {
    if (token === title || token === company) {
      continue;
    }
    if (!postedDate && DATE_HINT_RE.test(token) && token.length <= 50) {
      postedDate = token;
      continue;
    }
    if (!location && LOCATION_HINT_RE.test(token) && token.length <= 70) {
      location = token;
      continue;
    }
    if (
      !company &&
      token.length >= 2 &&
      token.length <= 65 &&
      extractMoneyMatches(token).length === 0 &&
      !DATE_HINT_RE.test(token)
    ) {
      company = token;
    }
  }

  if (company) {
    fields.push({ label: 'Empresa / Subtítulo', value: company });
  }
  if (money.length > 0) {
    fields.push({ label: 'Monto / Salario', value: money[0].raw });
  }
  if (location) {
    fields.push({ label: 'Ubicación / Modalidad', value: location });
  }
  if (postedDate) {
    fields.push({ label: 'Fecha', value: postedDate });
  }

  const emailMatch = plainText.match(EMAIL_RE);
  if (emailMatch) {
    fields.push({ label: 'Email', value: emailMatch[0] });
  }
  if (link) {
    fields.push({ label: 'Enlace', value: link });
  }

  return {
    plainText,
    title,
    link,
    image,
    money,
    fields,
  };
}

function buildGeneralizedToken(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const { stable } = partitionClasses(el.classList);
  const cleanStable = stable.filter((c) => !isDynamicHashClass(c) && !isUtilityClass(c));
  if (cleanStable.length > 0) {
    return `${tag}.${cleanStable
      .slice(0, 2)
      .map((c) => escapeCssIdent(c))
      .join('.')}`;
  }
  const role = el.getAttribute('role');
  if (role && role.trim()) {
    return `${tag}[role="${role.trim()}"]`;
  }
  const testId = el.getAttribute('data-testid');
  if (testId && !/\d{3,}/.test(testId)) {
    return `${tag}[data-testid="${testId}"]`;
  }
  return tag;
}

/**
 * Dado un elemento de ejemplo (p. ej. 1 tarjeta de empleo o 1 precio), genera un selector
 * generalizado que coincida con TODOS los elementos similares en la página.
 */
export function generateSimilarSelector(
  el: Element,
  doc: Document,
  excludePredicate?: (node: Element) => boolean,
): { selector: string | null; elements: Element[] } {
  const tag = el.tagName.toLowerCase();
  if (tag === 'html' || tag === 'body') {
    return { selector: null, elements: [] };
  }

  const queryFiltered = (sel: string): Element[] => {
    try {
      return Array.from(doc.querySelectorAll(sel)).filter(
        (n) => !(excludePredicate && excludePredicate(n)),
      );
    } catch {
      return [];
    }
  };

  // Candidato 1: token generalizado del propio nodo (ej. article.job-card o li[role="listitem"])
  const ownToken = buildGeneralizedToken(el);
  if (ownToken !== tag) {
    const direct = queryFiltered(ownToken);
    if (direct.length >= 2 && direct.includes(el)) {
      return { selector: ownToken, elements: direct };
    }
  }

  // Candidato 2: padre inmediato + hijo directo (ej. ul.jobs-list > li o div.cards > article)
  const parent = el.parentElement;
  if (parent && parent.tagName.toLowerCase() !== 'body') {
    const parentToken = buildGeneralizedToken(parent);
    const childSel = `${parentToken} > ${ownToken}`;
    const siblings = queryFiltered(childSel);
    if (siblings.length >= 2 && siblings.includes(el)) {
      return { selector: childSel, elements: siblings };
    }

    const looseChildSel = `${parentToken} > ${tag}`;
    const looseSiblings = queryFiltered(looseChildSel);
    if (looseSiblings.length >= 2 && looseSiblings.includes(el)) {
      return { selector: looseChildSel, elements: looseSiblings };
    }
  }

  // Candidato 3: subir hasta 4 niveles para encontrar la tarjeta repetida que contiene al elemento
  let ancestor = el.parentElement;
  let steps = 0;
  while (ancestor && steps < 4 && ancestor.tagName.toLowerCase() !== 'body') {
    const grandParent = ancestor.parentElement;
    if (grandParent && grandParent.tagName.toLowerCase() !== 'html') {
      const ancTag = ancestor.tagName.toLowerCase();
      const sameTagChildren = Array.from(grandParent.children).filter(
        (c) => c.tagName.toLowerCase() === ancTag && !(excludePredicate && excludePredicate(c)),
      );
      if (sameTagChildren.length >= 2) {
        const gpToken = buildGeneralizedToken(grandParent);
        const ancToken = buildGeneralizedToken(ancestor);
        const cardSel = `${gpToken} > ${ancToken}`;
        const cards = queryFiltered(cardSel);
        if (cards.length >= 2 && cards.includes(ancestor)) {
          // Intentar apuntar al mismo subcampo dentro de cada tarjeta o a la tarjeta completa
          if (ownToken !== tag) {
            const fieldSel = `${cardSel} ${ownToken}`;
            const fieldMatches = queryFiltered(fieldSel);
            if (fieldMatches.length >= 2 && fieldMatches.includes(el)) {
              return { selector: fieldSel, elements: fieldMatches };
            }
          }
          return { selector: cardSel, elements: cards };
        }
      }
    }
    ancestor = ancestor.parentElement;
    steps += 1;
  }

  return { selector: null, elements: [] };
}
