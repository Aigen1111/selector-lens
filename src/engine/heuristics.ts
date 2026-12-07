export const TEST_ATTRIBUTES = [
  'data-testid',
  'data-test-id',
  'data-cy',
  'data-test',
  'data-qa',
  'data-automation-id',
  'data-e2e',
] as const;

export const SEMANTIC_ATTRIBUTES = [
  'aria-label',
  'name',
  'for',
  'data-name',
  'data-action',
  'data-field',
  'data-slot',
  'data-role',
  'itemprop',
  'placeholder',
  'alt',
  'title',
  'role',
  'type',
  'href',
] as const;

const KNOWN_DYNAMIC_CLASS_PATTERNS: RegExp[] = [
  /^__selector_lens/i,
  // Emotion, Chakra UI, MUI, Styled-JSX, Styled-components, Svelte, Astro, Angular, Vue scoped
  /^(?:css|chakra|mui|emotion|jss|makeStyles|Mui[A-Z]\w*)-[a-z0-9]{4,}$/i,
  /^sc-[a-zA-Z]{5,}$/,
  /^(?:svelte|astro)-[a-z0-9]{5,}$/i,
  /^jsx-\d{5,}$/i,
  /^_ng(?:content|host)-[\w-]+$/i,
  /^data-v-[a-f0-9]{6,}$/i,
  // Leading-underscore hash tokens like _oka4b_37, _1a2b3c_12, _aBcDeFg
  /^_[a-z0-9]{3,}_[a-z0-9]+$/i,
  /^_[a-zA-Z0-9]{6,}$/,
  // Tailwind arbitrary values or variant prefixes (hover:, md:, bg-[#111], w-1/2, !mt-2)
  /[\[\]:\/!]/,
  // Pure hex >= 7 chars con al menos un dígito (evita palabras como "defaced")
  /^(?=.*\d)[a-f0-9]{7,}$/i,
  // Suffix hex hash >= 6 chars with at least one digit (e.g. btn-9f8a2c1b)
  /[-_][a-f0-9]{6,}$/i,
];

// BEM limpio en minúsculas (card__title, nav-bar__item--active) es semántico y estable.
const CLEAN_BEM_PATTERN = /^[a-z][a-z0-9-]*__[a-z][a-z0-9-]*(?:--[a-z][a-z0-9-]*)?$/;

// CSS Modules típicos: Button_root__2x9aF, Card_header__a1B2c, Header-module--nav--3f9a1
const CSS_MODULE_HASH_PATTERN = /(?:__[a-zA-Z0-9_-]{4,}|-module--[\w-]+--[a-zA-Z0-9]{4,})$/;

const SINGLETON_UTILITIES = new Set([
  'flex',
  'inline-flex',
  'grid',
  'inline-grid',
  'block',
  'inline-block',
  'inline',
  'hidden',
  'contents',
  'table',
  'relative',
  'absolute',
  'fixed',
  'sticky',
  'static',
  'visible',
  'invisible',
  'border',
  'rounded',
  'shadow',
  'truncate',
  'underline',
  'no-underline',
  'italic',
  'uppercase',
  'lowercase',
  'capitalize',
  'sr-only',
  'container',
  'clearfix',
  'grow',
  'shrink',
  'antialiased',
  // Clases efímeras de estado visual/interacción (se rompen al quitar el mouse o recargar)
  'active',
  'selected',
  'hover',
  'hovered',
  'focus',
  'focused',
  'open',
  'opened',
  'closed',
  'expanded',
  'collapsed',
  'current',
  'disabled',
  'loading',
  'dragging',
  'show',
  'showing',
  'ember-view',
]);

const EPHEMERAL_STATE_PATTERNS: RegExp[] = [
  /^(?:is|has|js)-(?:active|selected|hover|hovered|focus|focused|open|opened|closed|expanded|collapsed|visible|hidden|current|loading|dragging|disabled)$/i,
  /^ng-(?:pristine|dirty|touched|untouched|valid|invalid|pending)$/i,
];

const UTILITY_CLASS_PATTERNS: RegExp[] = [
  // Spacing (Tailwind / Bootstrap): m-4, mx-auto, pt-2, -mt-1, px-3.5
  /^-?(?:m|p)[trblxy]?-(?:\d+(?:\.\d+)?|auto|px)$/,
  // Dimensions & positioning: w-full, h-10, min-w-0, gap-4, z-50, inset-0
  /^(?:w|h|size|min-w|max-w|min-h|max-h|gap|gap-[xy]|space-[xy]|inset|inset-[xy]|top|right|bottom|left|z)-(?:\d+(?:\.\d+)?|full|screen|auto|fit|min|max|px)$/,
  // Flexbox / grid utilities
  /^(?:flex-(?:row|col|wrap|nowrap|1|auto|initial|none|grow|shrink)|items-|justify-|content-|self-|place-|order-|grow-|shrink-|basis-|grid-(?:cols|rows)-|col-(?:span|start|end|auto)|row-(?:span|start|end))/,
  // Visual / typography / interaction utilities
  /^(?:text-(?:xs|sm|base|lg|xl|\dxl|left|center|right|justify|wrap|nowrap|ellipsis|clip|white|black|transparent|current|[a-z]+-\d{2,3})|bg-(?:white|black|transparent|current|[a-z]+-\d{2,3}|none|cover|contain|center)|border-(?:[trblxy]|0|2|4|8|solid|dashed|dotted|none|white|black|transparent|[a-z]+-\d{2,3})|rounded-(?:none|sm|md|lg|xl|2xl|3xl|full|[trbl]{1,2})|shadow-(?:none|sm|md|lg|xl|2xl|inner)|opacity-\d+|font-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black|sans|serif|mono)|leading-|tracking-|overflow-|whitespace-|break-|cursor-|select-|pointer-events-|transition|duration-|ease-|delay-|animate-|ring|outline-|fill-|stroke-|aspect-|object-|align-)/,
  // Bootstrap grid / utility shorthand
  /^(?:d-(?:none|block|flex|inline|grid)|col-(?:xs|sm|md|lg|xl|xxl)?-?\d+|row|g-[0-5]|gx-[0-5]|gy-[0-5]|fw-|fs-|lh-|text-muted|text-body|bg-light|bg-dark|float-|align-items-|justify-content-)/,
];

const DYNAMIC_ID_PATTERNS: RegExp[] = [
  // React useId: :r0:, :R1a2:, «r0»
  /^:[rR][a-zA-Z0-9_-]+:$/,
  // Radix UI, HeadlessUI, MUI, Ember, Angular, React Aria
  /^(?:radix|headlessui|mui|ember|react-aria|downshift|rc_select|select2|aria-id|uid|guid|auto-id)[-_:]?/i,
  // UUID v4/v7
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
  // Pure numeric
  /^\d+$/,
  // Long trailing numeric sequence (5+ digits) e.g. product-9847321, row_100452
  /[-_:]\d{5,}$/,
  // Trailing hex hash >= 6 chars with at least one digit
  /[-_][a-f0-9]{6,}$/i,
];

function countCaseTransitions(token: string): number {
  let transitions = 0;
  for (let i = 1; i < token.length; i += 1) {
    const prev = token[i - 1];
    const curr = token[i];
    const prevUpper = prev >= 'A' && prev <= 'Z';
    const prevLower = prev >= 'a' && prev <= 'z';
    const currUpper = curr >= 'A' && curr <= 'Z';
    const currLower = curr >= 'a' && curr <= 'z';
    if ((prevUpper && currLower) || (prevLower && currUpper)) {
      transitions += 1;
    }
  }
  return transitions;
}

function looksLikeRandomHashToken(token: string): boolean {
  if (token.length < 5) {
    return false;
  }
  const hasDigit = /\d/.test(token);
  const hasLetter = /[a-zA-Z]/.test(token);
  const digitCount = (token.match(/\d/g) ?? []).length;
  const caseTransitions = countCaseTransitions(token);

  // Mezcla de letras + >=2 dígitos en un token corto sin guiones (p. ej. oka4b37, x9k2m1)
  if (hasDigit && hasLetter && digitCount >= 2 && token.length <= 16 && !/^(?:v\d+|h\d+|col\d+|step\d+|tier\d+|item\d{1,3})$/i.test(token)) {
    // Excluir medidas comunes como 24px, 16rem, 100vh, 2xl
    if (/^\d+(?:px|rem|em|vh|vw|xl|xs|sm|md|lg)$/i.test(token)) {
      return false;
    }
    return true;
  }

  // Alta entropía por transiciones de mayúscula/minúscula (p. ej. bdfBwQ, kJ8xPq)
  if (caseTransitions >= 3 && token.length >= 6) {
    return true;
  }

  // Mezcla de mayúsculas, minúsculas y dígitos en un token compacto (p. ej. a1B2c, 2x9aF)
  if (hasDigit && /[a-z]/.test(token) && /[A-Z]/.test(token) && token.length >= 5) {
    return true;
  }

  return false;
}

/**
 * Determina si una clase CSS parece un hash autogenerado/dinámico (CSS Modules, Emotion,
 * Styled-components, Tailwind arbitrario, hashes aleatorios).
 */
export function isDynamicHashClass(className: string): boolean {
  const cls = className.trim();
  if (!cls) {
    return true;
  }

  // BEM limpio en minúsculas nunca se trata como hash dinámico
  if (CLEAN_BEM_PATTERN.test(cls)) {
    return false;
  }

  for (const pattern of KNOWN_DYNAMIC_CLASS_PATTERNS) {
    if (pattern.test(cls)) {
      // Para sufijo hex [-_][a-f0-9]{6,}, requerir al menos un dígito para no bloquear palabras hex como "facade" o "coffee"
      if (pattern.source === '[-_][a-f0-9]{6,}$') {
        const suffix = cls.split(/[-_]/).pop() ?? '';
        if (/\d/.test(suffix)) {
          return true;
        }
        continue;
      }
      return true;
    }
  }

  // CSS Modules con sufijo de hash: Card_title__2x9aF o Header_nav__3f8b1c
  if (CSS_MODULE_HASH_PATTERN.test(cls)) {
    const hashPart = cls.split(/__|module--/).pop() ?? '';
    if (/\d/.test(hashPart) || looksLikeRandomHashToken(hashPart)) {
      return true;
    }
  }

  // Segmentos separados por - o _ que parecen hashes aleatorios
  const segments = cls.split(/[-_]+/).filter(Boolean);
  for (const seg of segments) {
    if (looksLikeRandomHashToken(seg)) {
      return true;
    }
  }

  return false;
}

/** Determina si una clase es puramente utilitaria o de estado efímero (Tailwind / Bootstrap / UI state). */
export function isUtilityClass(className: string): boolean {
  const cls = className.trim();
  if (!cls) {
    return false;
  }
  if (SINGLETON_UTILITIES.has(cls)) {
    return true;
  }
  if (EPHEMERAL_STATE_PATTERNS.some((pattern) => pattern.test(cls))) {
    return true;
  }
  return UTILITY_CLASS_PATTERNS.some((pattern) => pattern.test(cls));
}

/** Determina si un atributo `id` parece autogenerado o volátil. */
export function isDynamicId(id: string): boolean {
  const trimmed = id.trim();
  if (!trimmed || trimmed.length > 64) {
    return true;
  }
  for (const pattern of DYNAMIC_ID_PATTERNS) {
    if (pattern.test(trimmed)) {
      if (pattern.source === '[-_][a-f0-9]{6,}$') {
        const suffix = trimmed.split(/[-_]/).pop() ?? '';
        if (/\d/.test(suffix)) {
          return true;
        }
        continue;
      }
      return true;
    }
  }

  const segments = trimmed.split(/[-_:]+/).filter(Boolean);
  if (segments.some((seg) => looksLikeRandomHashToken(seg))) {
    return true;
  }
  return false;
}

/** Clasifica las clases de un elemento en estables vs ignoradas (hashes/utilitarias). */
export function partitionClasses(classList: Iterable<string>): {
  all: string[];
  stable: string[];
  ignored: string[];
  dynamicHashes: string[];
  utilities: string[];
} {
  const all: string[] = [];
  const stable: string[] = [];
  const ignored: string[] = [];
  const dynamicHashes: string[] = [];
  const utilities: string[] = [];

  for (const raw of classList) {
    const cls = raw.trim();
    if (!cls) {
      continue;
    }
    all.push(cls);
    if (isDynamicHashClass(cls)) {
      dynamicHashes.push(cls);
      ignored.push(cls);
    } else if (isUtilityClass(cls)) {
      utilities.push(cls);
      ignored.push(cls);
    } else {
      stable.push(cls);
    }
  }

  return { all, stable, ignored, dynamicHashes, utilities };
}

/** Valida si el valor de un atributo semántico es útil y estable para un selector. */
export function isUsableSemanticAttrValue(attr: string, rawValue: string | null): boolean {
  if (!rawValue) {
    return false;
  }
  const value = rawValue.trim();
  if (!value || value.length > 80) {
    return false;
  }
  if (attr === 'href') {
    if (
      value === '#' ||
      value.startsWith('javascript:') ||
      value.includes('?') ||
      value.length > 60
    ) {
      return false;
    }
    // Evitar href con UUID o IDs numéricos largos
    if (/[0-9a-f]{8}-[0-9a-f]{4}-/i.test(value) || /\/\d{5,}/.test(value)) {
      return false;
    }
  }
  if (attr === 'for' && isDynamicId(value)) {
    return false;
  }
  return true;
}

/** Extrae texto limpio corto para matching con XPath normalize-space(). */
export function getCleanElementText(el: Element): string {
  const raw = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  return raw;
}

export const TEXT_FRIENDLY_TAGS = new Set([
  'a',
  'button',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'label',
  'span',
  'p',
  'li',
  'th',
  'td',
  'dt',
  'dd',
  'summary',
  'option',
  'legend',
  'strong',
  'em',
]);
