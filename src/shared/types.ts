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
