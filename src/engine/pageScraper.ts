import type {
  PageScrapeResult,
  ScrapeColumn,
  ScrapedGroup,
  ScrapedRow,
  ScraperCategory,
} from '../shared/types';
import { escapeCssIdent } from './cssEscape';
import {
  extractElementData,
  extractMoneyMatches,
  extractPlainText,
  generateSimilarSelector,
  resolveElementLink,
} from './dataExtractor';
import { isDynamicHashClass, isUtilityClass, partitionClasses } from './heuristics';
import { evaluateSelector } from './validator';

export interface DetailedPageScrape {
  result: PageScrapeResult;
  /** Mapea groupId -> lista de elementos DOM indexados por domIndex para resaltar al pasar el mouse. */
  elementMap: Map<string, Element[]>;
}

const NOISE_ANCESTOR_SELECTOR = 'nav, header, footer, script, style, noscript, template';

const JOB_KEYWORD_RE =
  /\b(remoto|remote|híbrido|hibrido|hybrid|presencial|on-?site|vacante|empleo|trabajo|puesto|postular|apply|salario|sueldo|sueldo base|jornada|tiempo completo|full[- ]?time|part[- ]?time|contrato|freelance|developer|desarrollador|engineer|ingeniero|analyst|analista|designer|diseñador|manager|senior|junior|lead|frontend|backend|fullstack|qa|devops|hace\s+\d+\s*(?:hora|día|dia|semana|mes)|posted\s+\d+|\d+\s*(?:d|h|w)\s+ago)\b/gi;

const LOCATION_LINE_RE =
  /\b(remoto|remote|híbrido|hibrido|hybrid|presencial|on-?site|en sitio|cdmx|ciudad de méxico|guadalajara|monterrey|bogotá|medellín|cali|lima|buenos aires|córdoba|santiago|madrid|barcelona|valencia|méxico|colombia|argentina|chile|perú|españa|ecuador|uruguay|costa rica|panamá|usa|united states|latam|worldwide|global)\b/i;

const DATE_LINE_RE =
  /\b(hoy|ayer|today|yesterday|recién publicado|just posted|hace\s+\d+\s*(?:min|hora|horas|día|días|dia|dias|semana|semanas|mes|meses)|posted\s+\d+|\d+\s*(?:d|h|w|mo)\s+ago|\d+\s*(?:days?|hours?|weeks?|months?)\s+ago)\b/i;

const EMAIL_GLOBAL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PHONE_GLOBAL_RE = /(?:\+\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?){2,4}\d{2,4}/g;
const SOCIAL_HOST_RE = /(?:linkedin\.com|github\.com|wa\.me|whatsapp\.com|t\.me|twitter\.com|x\.com|instagram\.com)/i;

const JOB_COLUMNS: ScrapeColumn[] = [
  { key: 'titulo', label: 'Título / Puesto', type: 'text', defaultEnabled: true },
  { key: 'empresa', label: 'Empresa', type: 'text', defaultEnabled: true },
  { key: 'salario', label: 'Salario / Monto', type: 'text', defaultEnabled: true },
  { key: 'moneda', label: 'Moneda', type: 'text', defaultEnabled: true },
  { key: 'monto_min', label: 'Monto mín.', type: 'number', defaultEnabled: true },
  { key: 'monto_max', label: 'Monto máx.', type: 'number', defaultEnabled: false },
  { key: 'ubicacion', label: 'Ubicación / Modalidad', type: 'text', defaultEnabled: true },
  { key: 'fecha', label: 'Fecha', type: 'text', defaultEnabled: true },
  { key: 'enlace', label: 'Enlace', type: 'url', defaultEnabled: true },
  { key: 'texto', label: 'Texto completo', type: 'text', defaultEnabled: false },
];

const MONEY_COLUMNS: ScrapeColumn[] = [
  { key: 'concepto', label: 'Concepto / Título', type: 'text', defaultEnabled: true },
  { key: 'monto_texto', label: 'Monto detectado', type: 'text', defaultEnabled: true },
  { key: 'moneda', label: 'Moneda', type: 'text', defaultEnabled: true },
  { key: 'monto_min', label: 'Monto mín.', type: 'number', defaultEnabled: true },
  { key: 'monto_max', label: 'Monto máx.', type: 'number', defaultEnabled: false },
  { key: 'periodo', label: 'Periodo', type: 'text', defaultEnabled: true },
  { key: 'enlace', label: 'Enlace', type: 'url', defaultEnabled: true },
  { key: 'contexto', label: 'Contexto completo', type: 'text', defaultEnabled: false },
];

const LIST_COLUMNS: ScrapeColumn[] = [
  { key: 'titulo', label: 'Título', type: 'text', defaultEnabled: true },
  { key: 'subtitulo', label: 'Subtítulo', type: 'text', defaultEnabled: true },
  { key: 'detalle', label: 'Detalle', type: 'text', defaultEnabled: true },
  { key: 'monto', label: 'Monto', type: 'text', defaultEnabled: true },
  { key: 'monto_num', label: 'Monto núm.', type: 'number', defaultEnabled: true },
  { key: 'moneda', label: 'Moneda', type: 'text', defaultEnabled: false },
  { key: 'enlace', label: 'Enlace', type: 'url', defaultEnabled: true },
  { key: 'texto', label: 'Texto completo', type: 'text', defaultEnabled: false },
];

const CONTACT_COLUMNS: ScrapeColumn[] = [
  { key: 'tipo', label: 'Tipo', type: 'text', defaultEnabled: true },
  { key: 'valor', label: 'Dato', type: 'text', defaultEnabled: true },
  { key: 'contexto', label: 'Contexto', type: 'text', defaultEnabled: true },
  { key: 'enlace', label: 'Enlace', type: 'url', defaultEnabled: true },
];

function isExcluded(el: Element, excludePredicate?: (node: Element) => boolean): boolean {
  if (excludePredicate && excludePredicate(el)) {
    return true;
  }
  if (el.getAttribute('aria-hidden') === 'true' || el.hasAttribute('hidden')) {
    return true;
  }
  return false;
}

function isInsideNavigationChrome(el: Element): boolean {
  // Si el propio elemento o un ancestro cercano es nav/header/footer (sin estar dentro de main/article)
  const nav = el.closest(NOISE_ANCESTOR_SELECTOR);
  if (!nav) {
    return false;
  }
  // Permitir <header> dentro de un <article> (muy común en job cards!)
  if (nav.tagName.toLowerCase() === 'header' && nav.closest('article, main, [role="main"]')) {
    return false;
  }
  return true;
}

function buildGroupSignature(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const { stable } = partitionClasses(el.classList);
  const cleanStable = stable.filter((c) => !isDynamicHashClass(c) && !isUtilityClass(c)).slice(0, 2);
  const role = el.getAttribute('role') ?? '';
  const testId = el.getAttribute('data-testid') ?? '';
  const cleanTestId = testId && !/\d{3,}/.test(testId) ? testId : '';
  return `${tag}|${cleanStable.join('.')}|${role}|${cleanTestId}`;
}

function buildCompactSelectorForChildren(parent: Element, sampleChild: Element): string {
  const pTag = parent.tagName.toLowerCase();
  const cTag = sampleChild.tagName.toLowerCase();
  const pStable = partitionClasses(parent.classList).stable[0];
  const cStable = partitionClasses(sampleChild.classList).stable[0];
  const pId = parent.getAttribute('id');
  const pPart =
    pId && !/\d{4,}/.test(pId) && !pId.startsWith(':')
      ? `#${escapeCssIdent(pId)}`
      : pStable
        ? `${pTag}.${escapeCssIdent(pStable)}`
        : pTag;
  const cPart = cStable ? `${cTag}.${escapeCssIdent(cStable)}` : cTag;
  return `${pPart} > ${cPart}`;
}

interface CandidateListGroup {
  parent: Element;
  items: Element[];
  selector: string;
  structuralScore: number;
  jobScore: number;
  sampleTitle: string;
}

/**
 * Descubre todos los grupos de tarjetas/ítems repetidos relevantes en la página.
 */
function discoverRepeatingGroups(
  doc: Document,
  excludePredicate?: (el: Element) => boolean,
): CandidateListGroup[] {
  const body = doc.body;
  if (!body) {
    return [];
  }

  const candidates: CandidateListGroup[] = [];
  const allContainers = Array.from(body.querySelectorAll('*'));
  allContainers.unshift(body);

  for (const parent of allContainers) {
    if (isExcluded(parent, excludePredicate) || isInsideNavigationChrome(parent)) {
      continue;
    }
    const children = Array.from(parent.children).filter(
      (child) =>
        !isExcluded(child, excludePredicate) &&
        !['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HR', 'BR'].includes(child.tagName),
    );
    if (children.length < 2) {
      continue;
    }

    // Agrupar hijos por firma estructural (etiqueta + clases estables + role)
    const buckets = new Map<string, Element[]>();
    for (const child of children) {
      const sig = buildGroupSignature(child);
      const list = buckets.get(sig) ?? [];
      list.push(child);
      buckets.set(sig, list);
    }

    for (const items of buckets.values()) {
      if (items.length < 2) {
        continue;
      }

      // Evaluar calidad textual de los ítems
      const validItems: Element[] = [];
      let totalTextLen = 0;
      let itemsWithLinks = 0;
      let itemsWithHeadings = 0;
      let itemsWithMoney = 0;
      let jobKeywordHits = 0;
      let firstTitle = '';

      for (const item of items) {
        const txt = extractPlainText(item);
        const flat = txt.replace(/\n+/g, ' ').trim();
        if (flat.length < 6) {
          continue;
        }
        // Evitar contenedores gigantes que envuelven toda la página
        if (flat.length > 3500) {
          continue;
        }
        validItems.push(item);
        totalTextLen += flat.length;
        if (!firstTitle) {
          firstTitle = txt.split('\n')[0]?.slice(0, 42) ?? '';
        }
        if (item.tagName === 'A' || item.querySelector('a[href]')) {
          itemsWithLinks += 1;
        }
        if (item.querySelector('h1, h2, h3, h4, [role="heading"]')) {
          itemsWithHeadings += 1;
        }
        if (extractMoneyMatches(flat).length > 0) {
          itemsWithMoney += 1;
        }
        const kw = flat.match(JOB_KEYWORD_RE);
        if (kw) {
          jobKeywordHits += Math.min(kw.length, 4);
        }
      }

      if (validItems.length < 2) {
        continue;
      }

      const avgLen = totalTextLen / validItems.length;
      // Descartar menús o tags diminutos si promedio < 14 chars y sin montos
      if (avgLen < 14 && itemsWithMoney === 0) {
        continue;
      }

      const linkRatio = itemsWithLinks / validItems.length;
      const headingRatio = itemsWithHeadings / validItems.length;
      const moneyRatio = itemsWithMoney / validItems.length;
      const structuralScore =
        validItems.length *
        (1 + Math.min(avgLen / 90, 2.5) + linkRatio * 1.4 + headingRatio * 1.8 + moneyRatio * 1.5);

      const jobScore =
        structuralScore +
        jobKeywordHits * 3.5 +
        itemsWithMoney * 4 +
        itemsWithHeadings * 2.5 +
        (validItems[0].tagName === 'ARTICLE' ? 12 : 0);

      candidates.push({
        parent,
        items: validItems,
        selector: buildCompactSelectorForChildren(parent, validItems[0]),
        structuralScore,
        jobScore,
        sampleTitle: firstTitle,
      });
    }
  }

  // Deduplicar grupos que contienen exactamente el mismo conjunto de nodos (o ancestros directos de un grupo mejor)
  candidates.sort((a, b) => b.structuralScore - a.structuralScore);
  const filtered: CandidateListGroup[] = [];

  for (const cand of candidates) {
    const overlapsExisting = filtered.some((existing) => {
      if (existing.items.length !== cand.items.length) {
        return false;
      }
      // Si cada ítem de cand está contenido dentro del correspondiente ítem de existing (o viceversa)
      const aInB = cand.items.every((el, i) => existing.items[i].contains(el));
      const bInA = existing.items.every((el, i) => cand.items[i].contains(el));
      return aInB || bInA;
    });

    if (!overlapsExisting) {
      filtered.push(cand);
    }
    if (filtered.length >= 8) {
      break;
    }
  }

  return filtered;
}

function buildJobRow(el: Element, index: number): ScrapedRow {
  const plainText = extractPlainText(el);
  const lines = plainText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const headingEl = el.querySelector('h1, h2, h3, h4, [role="heading"]');
  const linkEl = (el.tagName === 'A' ? el : el.querySelector('a[href]')) as HTMLAnchorElement | null;
  const headingText = headingEl ? extractPlainText(headingEl).replace(/\n+/g, ' ').trim() : '';
  const linkText = linkEl ? extractPlainText(linkEl).replace(/\n+/g, ' ').trim() : '';

  const titulo = headingText || (linkText.length >= 4 && linkText.length <= 120 ? linkText : lines[0] ?? '');
  const moneyList = extractMoneyMatches(plainText);
  const primaryMoney = moneyList[0] ?? null;

  let empresa = '';
  let ubicacion = '';
  let fecha = '';

  const companyEl = el.querySelector(
    '[class*="company" i], [class*="empresa" i], [data-testid*="company" i]',
  );
  if (companyEl) {
    empresa = extractPlainText(companyEl).replace(/\n+/g, ' ').trim();
  }

  for (const line of lines) {
    if (line === titulo || line === empresa) {
      continue;
    }
    const parts = line
      .split(/\s*[·•|]\s*/)
      .map((p) => p.trim())
      .filter(Boolean);

    // Si toda la línea parece ubicación compuesta (ej. "Híbrido · CDMX" o "Remoto · Latam"), mantenerla unida
    if (
      !ubicacion &&
      parts.length >= 2 &&
      parts.every((p) => LOCATION_LINE_RE.test(p)) &&
      line.length <= 80
    ) {
      ubicacion = line;
      continue;
    }

    for (const part of parts) {
      if (part === titulo || part === empresa) {
        continue;
      }
      if (!fecha && DATE_LINE_RE.test(part) && part.length <= 55) {
        fecha = part;
        continue;
      }
      if (!ubicacion && LOCATION_LINE_RE.test(part) && part.length <= 80) {
        ubicacion = part;
        continue;
      }
      if (
        !empresa &&
        part.length >= 2 &&
        part.length <= 75 &&
        extractMoneyMatches(part).length === 0 &&
        !DATE_LINE_RE.test(part)
      ) {
        empresa = part;
      }
    }
  }

  const enlace = resolveElementLink(el) ?? '';
  const subtitleParts = [empresa, ubicacion, fecha].filter(Boolean);

  return {
    id: `job-${index}`,
    domIndex: index,
    title: titulo || plainText.slice(0, 80),
    subtitle: subtitleParts.join(' · '),
    badge: primaryMoney ? primaryMoney.raw : '',
    link: enlace,
    values: {
      titulo,
      empresa,
      salario: primaryMoney ? primaryMoney.raw : '',
      moneda: primaryMoney ? primaryMoney.currency : '',
      monto_min: primaryMoney?.amountMin ?? null,
      monto_max: primaryMoney?.amountMax ?? null,
      ubicacion,
      fecha,
      enlace,
      texto: plainText.replace(/\n+/g, ' | '),
    },
  };
}

function buildGenericListRow(el: Element, index: number, prefix: string): ScrapedRow {
  const data = extractElementData(el);
  const lines = data.plainText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const titulo = data.title || lines[0] || '';
  const rest = lines.filter((l) => l !== titulo);
  const subtitulo = rest[0] ?? '';
  const detalle = rest.slice(1, 3).join(' · ');
  const primaryMoney = data.money[0] ?? null;
  const enlace = data.link ?? '';

  return {
    id: `${prefix}-${index}`,
    domIndex: index,
    title: titulo || data.plainText.slice(0, 80),
    subtitle: [subtitulo, detalle].filter(Boolean).join(' · ').slice(0, 110),
    badge: primaryMoney ? primaryMoney.raw : '',
    link: enlace,
    values: {
      titulo,
      subtitulo,
      detalle,
      monto: primaryMoney ? primaryMoney.raw : '',
      monto_num: primaryMoney?.amountMin ?? null,
      moneda: primaryMoney ? primaryMoney.currency : '',
      enlace,
      texto: data.plainText.replace(/\n+/g, ' | '),
    },
  };
}

function findContextForMoneyElement(el: Element): { concepto: string; contexto: string; enlace: string } {
  let container: Element | null = el.closest('article, li, tr, [role="listitem"], section, .card');
  if (!container) {
    let cursor: Element | null = el.parentElement;
    let steps = 0;
    while (cursor && steps < 4 && cursor.tagName.toLowerCase() !== 'body') {
      const textLen = extractPlainText(cursor).length;
      if (textLen >= 18 && textLen <= 500) {
        container = cursor;
        break;
      }
      cursor = cursor.parentElement;
      steps += 1;
    }
  }
  const target = container ?? el.parentElement ?? el;
  const plain = extractPlainText(target);
  const heading = target.querySelector('h1, h2, h3, h4, [role="heading"], a[href]');
  const headingTxt = heading ? extractPlainText(heading).replace(/\n+/g, ' ').trim() : '';
  const ownTxt = extractPlainText(el).replace(/\n+/g, ' ').trim();
  const lines = plain
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && l !== ownTxt);

  const concepto =
    headingTxt && headingTxt !== ownTxt
      ? headingTxt.slice(0, 120)
      : (lines[0] ?? ownTxt).slice(0, 120);

  return {
    concepto,
    contexto: plain.replace(/\n+/g, ' | ').slice(0, 300),
    enlace: resolveElementLink(target) ?? resolveElementLink(el) ?? '',
  };
}

function scrapeMoneyOnPage(
  doc: Document,
  excludePredicate?: (el: Element) => boolean,
): DetailedPageScrape {
  const elementMap = new Map<string, Element[]>();
  const body = doc.body;
  if (!body) {
    return emptyScrape('money', doc, 'No hay contenido en la página.');
  }

  // Encontrar nodos hoja/más internos que contienen montos de dinero
  const allElements = Array.from(body.querySelectorAll('*'));
  const matchingElements: Element[] = [];

  for (const el of allElements) {
    if (isExcluded(el, excludePredicate)) {
      continue;
    }
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'TEMPLATE'].includes(el.tagName)) {
      continue;
    }
    const text = extractPlainText(el);
    if (!text || text.length > 260) {
      continue;
    }
    if (extractMoneyMatches(text).length === 0) {
      continue;
    }
    // Si algún hijo directo/descendiente también contiene exactamente un monto, preferir el descendiente más específico
    const hasInnerMoneyChild = Array.from(el.children).some((child) => {
      if (isExcluded(child, excludePredicate)) {
        return false;
      }
      const cText = extractPlainText(child);
      return cText.length > 0 && extractMoneyMatches(cText).length > 0;
    });
    if (!hasInnerMoneyChild) {
      matchingElements.push(el);
    }
  }

  const rows: ScrapedRow[] = [];
  const domRefs: Element[] = [];
  const seenKeys = new Set<string>();

  for (const el of matchingElements) {
    const text = extractPlainText(el).replace(/\n+/g, ' ').trim();
    const matches = extractMoneyMatches(text);
    const ctx = findContextForMoneyElement(el);

    for (const match of matches) {
      const dedupeKey = `${ctx.concepto}|${match.raw}|${ctx.enlace}`;
      if (seenKeys.has(dedupeKey)) {
        continue;
      }
      seenKeys.add(dedupeKey);
      const domIndex = domRefs.length;
      domRefs.push(el);

      rows.push({
        id: `money-${domIndex}`,
        domIndex,
        title: ctx.concepto || match.raw,
        subtitle: ctx.contexto.slice(0, 95),
        badge: match.raw,
        link: ctx.enlace,
        values: {
          concepto: ctx.concepto,
          monto_texto: match.raw,
          moneda: match.currency,
          monto_min: match.amountMin,
          monto_max: match.amountMax,
          periodo: match.period,
          enlace: ctx.enlace,
          contexto: ctx.contexto,
        },
      });
    }
  }

  const groups: ScrapedGroup[] = [];
  if (rows.length > 0) {
    const groupId = 'money-all';
    elementMap.set(groupId, domRefs);
    groups.push({
      id: groupId,
      label: `Montos detectados (${rows.length})`,
      selector: '[montos en página]',
      columns: MONEY_COLUMNS,
      rows,
    });
  }

  return {
    result: {
      category: 'money',
      pageUrl: doc.location?.href ?? '',
      pageTitle: doc.title ?? '',
      scannedAt: new Date().toISOString(),
      groups,
      activeGroupId: groups[0]?.id ?? null,
      note:
        rows.length === 0
          ? 'No se detectaron montos con símbolo o divisa ($, USD, EUR, MXN, COP, S/, etc.) en el DOM visible.'
          : undefined,
    },
    elementMap,
  };
}

function scrapeTablesOnPage(
  doc: Document,
  excludePredicate?: (el: Element) => boolean,
): DetailedPageScrape {
  const elementMap = new Map<string, Element[]>();
  const tables = Array.from(doc.querySelectorAll('table')).filter(
    (t) => !isExcluded(t, excludePredicate),
  );
  const groups: ScrapedGroup[] = [];

  tables.forEach((table, tIdx) => {
    const allRows = Array.from(table.querySelectorAll('tr')).filter(
      (tr) => !isExcluded(tr, excludePredicate),
    );
    if (allRows.length < 2) {
      return;
    }

    const headerCells = Array.from(allRows[0].querySelectorAll('th, td'));
    if (headerCells.length === 0) {
      return;
    }

    const hasExplicitHeader = allRows[0].querySelectorAll('th').length > 0 || Boolean(table.querySelector('thead'));
    const headers = headerCells.map((cell, cIdx) => {
      const txt = extractPlainText(cell).replace(/\n+/g, ' ').trim();
      return hasExplicitHeader && txt ? txt.slice(0, 40) : `Columna ${cIdx + 1}`;
    });

    const dataRows = hasExplicitHeader ? allRows.slice(1) : allRows;
    const columns: ScrapeColumn[] = headers.map((label, cIdx) => ({
      key: `col_${cIdx}`,
      label,
      type: 'text',
      defaultEnabled: true,
    }));
    columns.push({ key: 'enlace', label: 'Enlace', type: 'url', defaultEnabled: true });

    const rows: ScrapedRow[] = [];
    const domRefs: Element[] = [];

    dataRows.forEach((tr) => {
      const cells = Array.from(tr.querySelectorAll('td, th'));
      if (cells.length === 0) {
        return;
      }
      const values: Record<string, string | number | null> = {};
      let nonEmptyCount = 0;
      let firstVal = '';
      let secondVal = '';
      let moneyBadge = '';

      headers.forEach((_, cIdx) => {
        const cell = cells[cIdx];
        const cellText = cell ? extractPlainText(cell).replace(/\n+/g, ' ').trim() : '';
        values[`col_${cIdx}`] = cellText;
        if (cellText) {
          nonEmptyCount += 1;
          if (!firstVal) firstVal = cellText;
          else if (!secondVal) secondVal = cellText;
          if (!moneyBadge) {
            const m = extractMoneyMatches(cellText)[0];
            if (m) moneyBadge = m.raw;
          }
        }
      });

      if (nonEmptyCount === 0) {
        return;
      }

      const enlace = resolveElementLink(tr) ?? '';
      values.enlace = enlace;

      const domIndex = domRefs.length;
      domRefs.push(tr);
      rows.push({
        id: `tbl-${tIdx}-${domIndex}`,
        domIndex,
        title: firstVal.slice(0, 90),
        subtitle: secondVal.slice(0, 90),
        badge: moneyBadge,
        link: enlace,
        values,
      });
    });

    if (rows.length > 0) {
      const caption = table.querySelector('caption')?.textContent?.trim();
      const groupId = `table-${tIdx}`;
      elementMap.set(groupId, domRefs);
      groups.push({
        id: groupId,
        label: caption ? `Tabla: ${caption} (${rows.length})` : `Tabla #${tIdx + 1} (${rows.length} filas)`,
        selector: `table:nth-of-type(${tIdx + 1}) tr`,
        columns,
        rows,
      });
    }
  });

  return {
    result: {
      category: 'tables',
      pageUrl: doc.location?.href ?? '',
      pageTitle: doc.title ?? '',
      scannedAt: new Date().toISOString(),
      groups,
      activeGroupId: groups[0]?.id ?? null,
      note:
        groups.length === 0
          ? 'No se encontraron tablas HTML (<table>) con datos en esta página. Prueba con "Listas / Tarjetas".'
          : undefined,
    },
    elementMap,
  };
}

function scrapeContactsOnPage(
  doc: Document,
  excludePredicate?: (el: Element) => boolean,
): DetailedPageScrape {
  const elementMap = new Map<string, Element[]>();
  const body = doc.body;
  if (!body) {
    return emptyScrape('contacts', doc, 'No hay contenido en la página.');
  }

  const rows: ScrapedRow[] = [];
  const domRefs: Element[] = [];
  const seen = new Set<string>();

  const addItem = (
    el: Element,
    tipo: string,
    valor: string,
    contexto: string,
    enlace: string,
  ): void => {
    const key = `${tipo}:${valor.toLowerCase()}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    const domIndex = domRefs.length;
    domRefs.push(el);
    rows.push({
      id: `contact-${domIndex}`,
      domIndex,
      title: valor,
      subtitle: contexto.slice(0, 90),
      badge: tipo,
      link: enlace,
      values: { tipo, valor, contexto, enlace },
    });
  };

  // 1. Enlaces mailto:, tel: y perfiles sociales
  const anchors = Array.from(body.querySelectorAll('a[href]')).filter(
    (a) => !isExcluded(a, excludePredicate),
  );
  for (const a of anchors) {
    const href = a.getAttribute('href')?.trim() ?? '';
    const label = extractPlainText(a).replace(/\n+/g, ' ').trim();
    if (href.toLowerCase().startsWith('mailto:')) {
      const email = href.slice(7).split('?')[0].trim();
      if (email) {
        addItem(a, 'Email', email, label || email, href);
      }
    } else if (href.toLowerCase().startsWith('tel:')) {
      const phone = href.slice(4).trim();
      if (phone) {
        addItem(a, 'Teléfono', phone, label || phone, href);
      }
    } else if (SOCIAL_HOST_RE.test(href)) {
      const fullUrl = resolveElementLink(a) ?? href;
      addItem(a, 'Perfil / Red', label || fullUrl, fullUrl, fullUrl);
    }
  }

  // 2. Emails y teléfonos visibles en el texto
  const leafCandidates = Array.from(body.querySelectorAll('p, span, div, li, td, address, a')).filter(
    (el) => !isExcluded(el, excludePredicate) && el.children.length <= 2,
  );
  for (const el of leafCandidates) {
    const txt = extractPlainText(el).replace(/\n+/g, ' ').trim();
    if (!txt || txt.length > 220) {
      continue;
    }
    const emails = txt.match(EMAIL_GLOBAL_RE) ?? [];
    for (const email of emails) {
      addItem(el, 'Email', email, txt, `mailto:${email}`);
    }
    const phones = txt.match(PHONE_GLOBAL_RE) ?? [];
    for (const rawPhone of phones) {
      const digits = rawPhone.replace(/\D/g, '');
      // Filtrar años, fechas o IDs cortos: requerir 8..15 dígitos y algún separador o prefijo '+'
      if (digits.length >= 8 && digits.length <= 15 && /[\s()+.-]/.test(rawPhone) && !/^\d{4}-\d{2}-\d{2}$/.test(rawPhone.trim())) {
        addItem(el, 'Teléfono', rawPhone.trim(), txt, `tel:${digits}`);
      }
    }
  }

  const groups: ScrapedGroup[] = [];
  if (rows.length > 0) {
    const groupId = 'contacts-all';
    elementMap.set(groupId, domRefs);
    groups.push({
      id: groupId,
      label: `Contactos y perfiles (${rows.length})`,
      selector: '[emails, teléfonos y perfiles]',
      columns: CONTACT_COLUMNS,
      rows,
    });
  }

  return {
    result: {
      category: 'contacts',
      pageUrl: doc.location?.href ?? '',
      pageTitle: doc.title ?? '',
      scannedAt: new Date().toISOString(),
      groups,
      activeGroupId: groups[0]?.id ?? null,
      note:
        rows.length === 0
          ? 'No se detectaron correos, teléfonos ni enlaces sociales visibles en esta página.'
          : undefined,
    },
    elementMap,
  };
}

function emptyScrape(
  category: ScraperCategory,
  doc: Document,
  note: string,
): DetailedPageScrape {
  return {
    result: {
      category,
      pageUrl: doc.location?.href ?? '',
      pageTitle: doc.title ?? '',
      scannedAt: new Date().toISOString(),
      groups: [],
      activeGroupId: null,
      note,
    },
    elementMap: new Map(),
  };
}

/**
 * Construye un resultado de scraping estructurado a partir de un conjunto explícito de elementos DOM
 * (usado por "Detectar similares" y por selector CSS/XPath personalizado).
 */
export function scrapeElementsAsGroup(
  elements: Element[],
  selector: string,
  label: string,
  doc: Document,
): DetailedPageScrape {
  const elementMap = new Map<string, Element[]>();
  const rows: ScrapedRow[] = [];
  const domRefs: Element[] = [];

  // Detectar si los elementos parecen tarjetas de empleo para usar columnas enriquecidas
  let jobHits = 0;
  for (const el of elements.slice(0, 6)) {
    const txt = extractPlainText(el);
    if (JOB_KEYWORD_RE.test(txt)) {
      jobHits += 1;
    }
    JOB_KEYWORD_RE.lastIndex = 0;
  }
  const useJobSchema = jobHits >= Math.max(1, Math.floor(Math.min(elements.length, 6) / 2));

  elements.forEach((el) => {
    const plain = extractPlainText(el);
    if (!plain) {
      return;
    }
    const domIndex = domRefs.length;
    domRefs.push(el);
    rows.push(
      useJobSchema ? buildJobRow(el, domIndex) : buildGenericListRow(el, domIndex, 'sim'),
    );
  });

  const groups: ScrapedGroup[] = [];
  if (rows.length > 0) {
    const groupId = 'similar-0';
    elementMap.set(groupId, domRefs);
    groups.push({
      id: groupId,
      label: `${label} (${rows.length})`,
      selector,
      columns: useJobSchema ? JOB_COLUMNS : LIST_COLUMNS,
      rows,
    });
  }

  return {
    result: {
      category: 'similar',
      pageUrl: doc.location?.href ?? '',
      pageTitle: doc.title ?? '',
      scannedAt: new Date().toISOString(),
      groups,
      activeGroupId: groups[0]?.id ?? null,
      note:
        rows.length === 0
          ? 'El selector no devolvió elementos con texto visible en esta página.'
          : undefined,
    },
    elementMap,
  };
}

/**
 * Dado un único elemento de ejemplo elegido por el usuario, encuentra todos los elementos similares
 * en la página y extrae sus datos en texto plano.
 */
export function scrapeSimilarFromElement(
  exampleEl: Element,
  doc: Document,
  excludePredicate?: (el: Element) => boolean,
): DetailedPageScrape {
  const { selector, elements } = generateSimilarSelector(exampleEl, doc, excludePredicate);
  if (selector && elements.length >= 2) {
    return scrapeElementsAsGroup(elements, selector, 'Similares detectados', doc);
  }
  // Si es único en la página, al menos extraer ese elemento como 1 fila limpia en texto plano
  return scrapeElementsAsGroup([exampleEl], exampleEl.tagName.toLowerCase(), 'Elemento seleccionado', doc);
}

/**
 * Punto de entrada del Scraper de página completa por categoría.
 */
export function scrapePage(
  category: ScraperCategory,
  doc: Document,
  options?: {
    customSelector?: string;
    excludePredicate?: (el: Element) => boolean;
  },
): DetailedPageScrape {
  const excludePredicate = options?.excludePredicate;

  if (category === 'money') {
    return scrapeMoneyOnPage(doc, excludePredicate);
  }
  if (category === 'tables') {
    return scrapeTablesOnPage(doc, excludePredicate);
  }
  if (category === 'contacts') {
    return scrapeContactsOnPage(doc, excludePredicate);
  }
  if (category === 'similar') {
    const query = options?.customSelector?.trim() ?? '';
    if (!query) {
      return emptyScrape(
        'similar',
        doc,
        'Haz clic en "Elegir 1 ejemplo" en la página o escribe un selector CSS/XPath para extraer todos los elementos coincidentes.',
      );
    }
    const evaluated = evaluateSelector(query, doc, 'auto', excludePredicate);
    if (!evaluated.result.valid) {
      return emptyScrape('similar', doc, `Selector inválido: ${evaluated.result.error ?? ''}`);
    }
    return scrapeElementsAsGroup(evaluated.matchedElements, query, 'Selector personalizado', doc);
  }

  // Categorías basadas en tarjetas/listas repetidas: 'jobs' y 'lists'
  const repeating = discoverRepeatingGroups(doc, excludePredicate);
  if (repeating.length === 0) {
    return emptyScrape(
      category,
      doc,
      'No se detectaron listas repetidas automáticamente. Prueba "Elegir 1 ejemplo" para hacer clic sobre una tarjeta y detectar todas las similares.',
    );
  }

  const ordered =
    category === 'jobs'
      ? [...repeating].sort((a, b) => b.jobScore - a.jobScore)
      : [...repeating].sort((a, b) => b.structuralScore - a.structuralScore);

  const elementMap = new Map<string, Element[]>();
  const groups: ScrapedGroup[] = ordered.slice(0, 5).map((grp, gIdx) => {
    const groupId = `${category}-${gIdx}`;
    elementMap.set(groupId, grp.items);
    const rows = grp.items.map((item, idx) =>
      category === 'jobs'
        ? buildJobRow(item, idx)
        : buildGenericListRow(item, idx, `list-${gIdx}`),
    );
    const preview = grp.sampleTitle ? ` · "${grp.sampleTitle}"` : '';
    return {
      id: groupId,
      label: `Grupo ${gIdx + 1} (${rows.length})${preview}`,
      selector: grp.selector,
      columns: category === 'jobs' ? JOB_COLUMNS : LIST_COLUMNS,
      rows,
    };
  });

  return {
    result: {
      category,
      pageUrl: doc.location?.href ?? '',
      pageTitle: doc.title ?? '',
      scannedAt: new Date().toISOString(),
      groups,
      activeGroupId: groups[0]?.id ?? null,
    },
    elementMap,
  };
}
