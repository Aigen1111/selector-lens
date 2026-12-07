import type {
  CommandShortcutInfo,
  DomNavDirection,
  InspectorState,
  PageScrapeResult,
  ScraperCategory,
  TabConnectionStatus,
  ValidationResult,
  ValidatorQueryMode,
} from './types';

/** Mensajes enviados del Service Worker al Content Script */
export type ToContentMessage =
  | { type: 'CONTENT_PING' }
  | { type: 'CONTENT_GET_STATE' }
  | { type: 'CONTENT_TOGGLE_INSPECTOR' }
  | { type: 'CONTENT_SET_INSPECTOR'; active: boolean }
  | { type: 'CONTENT_TOGGLE_FREEZE' }
  | { type: 'CONTENT_NAVIGATE_DOM'; direction: DomNavDirection }
  | { type: 'CONTENT_VALIDATE_SELECTOR'; query: string; mode: ValidatorQueryMode }
  | { type: 'CONTENT_CLEAR_VALIDATION' }
  | { type: 'CONTENT_SCRAPE_PAGE'; category: ScraperCategory; customSelector?: string }
  | { type: 'CONTENT_SCROLL_AND_SCRAPE'; category: ScraperCategory; customSelector?: string; steps?: number }
  | { type: 'CONTENT_START_PICK_EXAMPLE' }
  | { type: 'CONTENT_SCRAPE_SIMILAR_FROM_CURRENT' }
  | { type: 'CONTENT_HIGHLIGHT_SCRAPED_ROW'; groupId: string; domIndex: number | null; scroll?: boolean };

export type ContentResponse =
  | { ok: true; state: InspectorState }
  | { ok: true; result: ValidationResult }
  | { ok: true; scrape: PageScrapeResult }
  | { ok: true }
  | { ok: false; error: string };

/** Mensajes enviados del Side Panel al Service Worker */
export type SidePanelToBackgroundMessage =
  | { type: 'BG_GET_TAB_STATUS' }
  | { type: 'BG_GET_COMMANDS' }
  | { type: 'BG_OPEN_SHORTCUTS_PAGE' }
  | { type: 'BG_TOGGLE_INSPECTOR' }
  | { type: 'BG_SET_INSPECTOR'; active: boolean }
  | { type: 'BG_TOGGLE_FREEZE' }
  | { type: 'BG_NAVIGATE_DOM'; direction: DomNavDirection }
  | { type: 'BG_VALIDATE_SELECTOR'; query: string; mode: ValidatorQueryMode }
  | { type: 'BG_CLEAR_VALIDATION' }
  | { type: 'BG_SCRAPE_PAGE'; category: ScraperCategory; customSelector?: string }
  | { type: 'BG_SCROLL_AND_SCRAPE'; category: ScraperCategory; customSelector?: string; steps?: number }
  | { type: 'BG_START_PICK_EXAMPLE' }
  | { type: 'BG_SCRAPE_SIMILAR_FROM_CURRENT' }
  | { type: 'BG_HIGHLIGHT_SCRAPED_ROW'; groupId: string; domIndex: number | null; scroll?: boolean };

export type BackgroundValidationResponse =
  | { ok: true; result: ValidationResult }
  | { ok: false; status: TabConnectionStatus; error?: string };

export type BackgroundScrapeResponse =
  | { ok: true; scrape: PageScrapeResult }
  | { ok: false; status: TabConnectionStatus; error?: string };

export interface BackgroundCommandsResponse {
  commands: CommandShortcutInfo[];
}

/** Eventos push enviados desde Content Script -> Service Worker -> Side Panel */
export type ContentToBackgroundEvent =
  | { type: 'CONTENT_STATE_CHANGED'; state: InspectorState }
  | { type: 'CONTENT_SCRAPE_READY'; scrape: PageScrapeResult }
  | { type: 'CONTENT_TOAST'; message: string; kind: 'info' | 'success' | 'warn' };

export type BackgroundToSidePanelEvent =
  | { type: 'EVENT_TAB_STATUS'; status: TabConnectionStatus }
  | { type: 'EVENT_INSPECTOR_STATE'; tabId: number; state: InspectorState }
  | { type: 'EVENT_SCRAPE_READY'; tabId: number; scrape: PageScrapeResult }
  | { type: 'EVENT_TOAST'; message: string; kind: 'info' | 'success' | 'warn' };
