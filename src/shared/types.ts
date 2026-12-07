export type SelectorStrategy =
  | 'testid'
  | 'id'
  | 'semantic-attr'
  | 'text'
  | 'stable-class'
  | 'adjacent-sibling'
  | 'parent-anchor'
  | 'structural-path';

export type FragilityLevel = 'safe' | 'warn' | 'danger';

export interface LintIssue {
  code:
    | 'NTH_CHILD'
    | 'NTH_OF_TYPE'
    | 'ABSOLUTE_PATH'
    | 'POSITIONAL_XPATH'
    | 'DYNAMIC_HASH_CLASS'
    | 'DYNAMIC_ID'
    | 'UTILITY_CLASS'
    | 'GENERIC_CHAIN'
    | 'DEEP_SELECTOR';
  severity: 'warn' | 'danger';
  message: string;
  suggestion: string;
}

export interface LintReport {
  level: FragilityLevel;
  score: number;
  issues: LintIssue[];
}

export interface DomNavigationCapabilities {
  hasParent: boolean;
  hasFirstChild: boolean;
  hasPrevSibling: boolean;
  hasNextSibling: boolean;
}

export interface MoneyMatch {
  raw: string;
  currency: string;
  amountMin: number | null;
  amountMax: number | null;
  period: string;
}

export interface ExtractedElementData {
  plainText: string;
  title: string;
  link: string | null;
  image: string | null;
  money: MoneyMatch[];
  fields: Array<{ label: string; value: string }>;
}

export interface ElementSnapshot {
  tag: string;
  id: string | null;
  classes: string[];
  stableClasses: string[];
  ignoredClasses: string[];
  textPreview: string;
  dimensions: {
    width: number;
    height: number;
  };
  inShadowDom: boolean;
  inIframe: boolean;
  breadcrumb: string[];
  nav: DomNavigationCapabilities;
}

export interface SelectorCandidate {
  selector: string;
  strategy: SelectorStrategy;
  matchCount: number;
  isUnique: boolean;
  lint: LintReport;
}

export interface SelectorBundle {
  css: SelectorCandidate;
  xpath: SelectorCandidate;
  jsSnippet: string;
  similarSelector: string | null;
  similarCount: number;
  extracted: ExtractedElementData;
  element: ElementSnapshot;
  warnings: string[];
}

export type ValidatorQueryMode = 'auto' | 'css' | 'xpath';

export interface ValidationResult {
  query: string;
  detectedMode: 'css' | 'xpath';
  valid: boolean;
  matchCount: number;
  error?: string;
  lint: LintReport;
  sampleTexts: string[];
}

export interface InspectorState {
  active: boolean;
  frozen: boolean;
  pickingExample: boolean;
  bundle: SelectorBundle | null;
}

export type TabDisconnectReason =
  | 'no-tab'
  | 'restricted-url'
  | 'needs-activation'
  | 'disconnected';

export interface TabConnectionStatus {
  connected: boolean;
  tabId: number | null;
  url: string | null;
  title: string | null;
  reason?: TabDisconnectReason;
  inspector: InspectorState;
}

export type DomNavDirection = 'up' | 'down' | 'left' | 'right';

export interface CommandShortcutInfo {
  name: string;
  description: string;
  shortcut: string;
}

/* ==================== Full-Page Scraper & Excel Export ==================== */

export type ScraperCategory =
  | 'jobs'
  | 'money'
  | 'lists'
  | 'tables'
  | 'contacts'
  | 'similar';

export interface ScrapeColumn {
  key: string;
  label: string;
  type: 'text' | 'number' | 'url';
  defaultEnabled: boolean;
}

export interface ScrapedRow {
  id: string;
  domIndex: number;
  title: string;
  subtitle: string;
  badge: string;
  link: string;
  values: Record<string, string | number | null>;
}

export interface ScrapedGroup {
  id: string;
  label: string;
  selector: string;
  columns: ScrapeColumn[];
  rows: ScrapedRow[];
}

export interface PageScrapeResult {
  category: ScraperCategory;
  pageUrl: string;
  pageTitle: string;
  scannedAt: string;
  groups: ScrapedGroup[];
  activeGroupId: string | null;
  note?: string;
}
