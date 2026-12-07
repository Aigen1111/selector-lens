import type {
  BackgroundCommandsResponse,
  BackgroundScrapeResponse,
  BackgroundToSidePanelEvent,
  BackgroundValidationResponse,
  ContentResponse,
  ContentToBackgroundEvent,
  SidePanelToBackgroundMessage,
  ToContentMessage,
} from '../shared/messages';
import type {
  InspectorState,
  TabConnectionStatus,
  TabDisconnectReason,
} from '../shared/types';

const EMPTY_INSPECTOR_STATE: InspectorState = {
  active: false,
  frozen: false,
  pickingExample: false,
  bundle: null,
};

let lastKnownWindowId: number | null = null;

function isKnownRestrictedUrl(url?: string | null): boolean {
  if (!url) {
    return false;
  }
  return (
    url.startsWith('chrome://') ||
    url.startsWith('chrome-extension://') ||
    url.startsWith('edge://') ||
    url.startsWith('about:') ||
    url.startsWith('devtools://') ||
    url.startsWith('view-source:') ||
    url.startsWith('https://chromewebstore.google.com') ||
    url.startsWith('https://chrome.google.com/webstore')
  );
}

function classifyInjectionError(error: unknown, url?: string | null): TabDisconnectReason {
  if (isKnownRestrictedUrl(url)) {
    return 'restricted-url';
  }
  const msg = error instanceof Error ? error.message : String(error ?? '');
  if (
    /cannot access a chrome:|extensions gallery|chrome-extension:|restricted|edge:|about:|devtools:|frame with id/i.test(
      msg,
    )
  ) {
    return 'restricted-url';
  }
  if (/cannot access contents of|manifest must request permission|missing host permission/i.test(msg)) {
    return 'needs-activation';
  }
  return 'needs-activation';
}

function buildDisconnectedStatus(
  tab: chrome.tabs.Tab | null,
  reason: TabDisconnectReason,
): TabConnectionStatus {
  return {
    connected: false,
    tabId: tab?.id ?? null,
    url: tab?.url ?? null,
    title: tab?.title ?? null,
    reason,
    inspector: EMPTY_INSPECTOR_STATE,
  };
}

function broadcastToSidePanel(event: BackgroundToSidePanelEvent): void {
  chrome.runtime.sendMessage(event).catch(() => {
    // El Side Panel puede no estar abierto; ignorar error esperado.
  });
}

async function getActiveTab(): Promise<chrome.tabs.Tab | null> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (tab?.windowId !== undefined) {
    lastKnownWindowId = tab.windowId;
  }
  return tab ?? null;
}

async function sendToContent(
  tabId: number,
  message: ToContentMessage,
): Promise<ContentResponse | null> {
  try {
    const response = (await chrome.tabs.sendMessage(tabId, message)) as ContentResponse | undefined;
    return response ?? null;
  } catch {
    return null;
  }
}

/**
 * Comprueba si el content script está vivo (PING) y, si `allowInject` es true,
 * intenta inyectar `content.js` respetando estrictamente `activeTab`.
 */
async function ensureConnected(
  tab: chrome.tabs.Tab,
  allowInject: boolean,
): Promise<TabConnectionStatus> {
  if (tab.id === undefined) {
    return buildDisconnectedStatus(tab, 'no-tab');
  }

  if (isKnownRestrictedUrl(tab.url)) {
    return buildDisconnectedStatus(tab, 'restricted-url');
  }

  const ping = await sendToContent(tab.id, { type: 'CONTENT_PING' });
  if (ping && ping.ok && 'state' in ping) {
    return {
      connected: true,
      tabId: tab.id,
      url: tab.url ?? null,
      title: tab.title ?? null,
      inspector: ping.state,
    };
  }

  if (!allowInject) {
    return buildDisconnectedStatus(tab, 'needs-activation');
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['content.js'],
    });
  } catch (err) {
    return buildDisconnectedStatus(tab, classifyInjectionError(err, tab.url));
  }

  const afterPing = await sendToContent(tab.id, { type: 'CONTENT_PING' });
  if (afterPing && afterPing.ok && 'state' in afterPing) {
    return {
      connected: true,
      tabId: tab.id,
      url: tab.url ?? null,
      title: tab.title ?? null,
      inspector: afterPing.state,
    };
  }

  return buildDisconnectedStatus(tab, 'disconnected');
}

async function connectTabAndNotify(
  tab: chrome.tabs.Tab | undefined,
  toggleInspectorAfterConnect: boolean,
): Promise<void> {
  const targetTab = tab ?? (await getActiveTab());
  if (!targetTab || targetTab.id === undefined) {
    broadcastToSidePanel({
      type: 'EVENT_TAB_STATUS',
      status: buildDisconnectedStatus(null, 'no-tab'),
    });
    return;
  }

  const status = await ensureConnected(targetTab, true);
  if (status.connected && toggleInspectorAfterConnect) {
    const toggled = await sendToContent(targetTab.id, { type: 'CONTENT_TOGGLE_INSPECTOR' });
    if (toggled && toggled.ok && 'state' in toggled) {
      status.inspector = toggled.state;
    }
  }

  broadcastToSidePanel({ type: 'EVENT_TAB_STATUS', status });
}

async function refreshActiveTabStatus(tabId?: number): Promise<TabConnectionStatus> {
  let tab: chrome.tabs.Tab | null = null;
  if (tabId !== undefined) {
    try {
      tab = await chrome.tabs.get(tabId);
    } catch {
      tab = null;
    }
  } else {
    tab = await getActiveTab();
  }

  if (!tab) {
    return buildDisconnectedStatus(null, 'no-tab');
  }

  return ensureConnected(tab, false);
}

/**
 * Abre el Side Panel de forma estrictamente SÍNCRONA para preservar el gesto de usuario de Chrome MV3.
 */
function openSidePanelSync(tab?: chrome.tabs.Tab): void {
  const windowId = tab?.windowId ?? lastKnownWindowId;
  if (windowId !== null && windowId !== undefined) {
    void chrome.sidePanel.open({ windowId }).catch(() => {});
  } else if (tab?.id !== undefined) {
    void chrome.sidePanel.open({ tabId: tab.id }).catch(() => {});
  }
}

chrome.action.onClicked.addListener((tab) => {
  if (tab.windowId !== undefined) {
    lastKnownWindowId = tab.windowId;
  }
  openSidePanelSync(tab);
  void connectTabAndNotify(tab, false);
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (tab?.windowId !== undefined) {
    lastKnownWindowId = tab.windowId;
  }

  if (command === 'open-side-panel') {
    openSidePanelSync(tab);
    void connectTabAndNotify(tab, false);
    return;
  }

  if (command === 'toggle-inspector') {
    void connectTabAndNotify(tab, true);
  }
});

chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
  lastKnownWindowId = windowId;
  void refreshActiveTabStatus(tabId).then((status) => {
    broadcastToSidePanel({ type: 'EVENT_TAB_STATUS', status });
  });
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (!tab.active) {
    return;
  }
  if (changeInfo.status === 'complete' || changeInfo.url) {
    void refreshActiveTabStatus(tabId).then((status) => {
      broadcastToSidePanel({ type: 'EVENT_TAB_STATUS', status });
    });
  }
});

chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    return;
  }
  lastKnownWindowId = windowId;
  void refreshActiveTabStatus().then((status) => {
    broadcastToSidePanel({ type: 'EVENT_TAB_STATUS', status });
  });
});

chrome.runtime.onMessage.addListener(
  (
    message: SidePanelToBackgroundMessage | ContentToBackgroundEvent,
    sender,
    sendResponse,
  ) => {
    if (!message || typeof message !== 'object' || !('type' in message)) {
      return false;
    }

    if (message.type === 'CONTENT_STATE_CHANGED') {
      if (sender.tab?.active && sender.tab.id !== undefined) {
        broadcastToSidePanel({
          type: 'EVENT_INSPECTOR_STATE',
          tabId: sender.tab.id,
          state: message.state,
        });
      }
      return false;
    }

    if (message.type === 'CONTENT_SCRAPE_READY') {
      if (sender.tab?.active && sender.tab.id !== undefined) {
        broadcastToSidePanel({
          type: 'EVENT_SCRAPE_READY',
          tabId: sender.tab.id,
          scrape: message.scrape,
        });
      }
      return false;
    }

    if (message.type === 'CONTENT_TOAST') {
      if (sender.tab?.active) {
        broadcastToSidePanel({
          type: 'EVENT_TOAST',
          message: message.message,
          kind: message.kind,
        });
      }
      return false;
    }

    const handleSidePanelRequest = async (): Promise<unknown> => {
      if (message.type === 'BG_GET_COMMANDS') {
        const list = await chrome.commands.getAll();
        const resp: BackgroundCommandsResponse = {
          commands: list
            .filter((c) => Boolean(c.name))
            .map((c) => ({
              name: c.name ?? '',
              description: c.description ?? '',
              shortcut: c.shortcut ?? '',
            })),
        };
        return resp;
      }

      if (message.type === 'BG_OPEN_SHORTCUTS_PAGE') {
        await chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
        return { ok: true };
      }

      const tab = await getActiveTab();
      if (!tab || tab.id === undefined) {
        const disconnected = buildDisconnectedStatus(null, 'no-tab');
        if (
          message.type === 'BG_VALIDATE_SELECTOR' ||
          message.type === 'BG_SCRAPE_PAGE' ||
          message.type === 'BG_SCROLL_AND_SCRAPE' ||
          message.type === 'BG_SCRAPE_SIMILAR_FROM_CURRENT'
        ) {
          return { ok: false, status: disconnected };
        }
        return disconnected;
      }

      if (message.type === 'BG_GET_TAB_STATUS') {
        return ensureConnected(tab, true);
      }

      if (message.type === 'BG_CLEAR_VALIDATION') {
        await sendToContent(tab.id, { type: 'CONTENT_CLEAR_VALIDATION' });
        return { ok: true };
      }

      const status = await ensureConnected(tab, true);
      if (!status.connected) {
        if (
          message.type === 'BG_VALIDATE_SELECTOR' ||
          message.type === 'BG_SCRAPE_PAGE' ||
          message.type === 'BG_SCROLL_AND_SCRAPE' ||
          message.type === 'BG_SCRAPE_SIMILAR_FROM_CURRENT'
        ) {
          return { ok: false, status };
        }
        return status;
      }

      switch (message.type) {
        case 'BG_TOGGLE_INSPECTOR': {
          const res = await sendToContent(tab.id, { type: 'CONTENT_TOGGLE_INSPECTOR' });
          if (res && res.ok && 'state' in res) status.inspector = res.state;
          return status;
        }

        case 'BG_SET_INSPECTOR': {
          const res = await sendToContent(tab.id, {
            type: 'CONTENT_SET_INSPECTOR',
            active: message.active,
          });
          if (res && res.ok && 'state' in res) status.inspector = res.state;
          return status;
        }

        case 'BG_TOGGLE_FREEZE': {
          const res = await sendToContent(tab.id, { type: 'CONTENT_TOGGLE_FREEZE' });
          if (res && res.ok && 'state' in res) status.inspector = res.state;
          return status;
        }

        case 'BG_NAVIGATE_DOM': {
          const res = await sendToContent(tab.id, {
            type: 'CONTENT_NAVIGATE_DOM',
            direction: message.direction,
          });
          if (res && res.ok && 'state' in res) status.inspector = res.state;
          return status;
        }

        case 'BG_START_PICK_EXAMPLE': {
          const res = await sendToContent(tab.id, { type: 'CONTENT_START_PICK_EXAMPLE' });
          if (res && res.ok && 'state' in res) status.inspector = res.state;
          return status;
        }

        case 'BG_HIGHLIGHT_SCRAPED_ROW': {
          await sendToContent(tab.id, {
            type: 'CONTENT_HIGHLIGHT_SCRAPED_ROW',
            groupId: message.groupId,
            domIndex: message.domIndex,
            scroll: message.scroll,
          });
          return { ok: true };
        }

        case 'BG_VALIDATE_SELECTOR': {
          const res = await sendToContent(tab.id, {
            type: 'CONTENT_VALIDATE_SELECTOR',
            query: message.query,
            mode: message.mode,
          });
          if (res && res.ok && 'result' in res) {
            const okResp: BackgroundValidationResponse = { ok: true, result: res.result };
            return okResp;
          }
          const failResp: BackgroundValidationResponse = {
            ok: false,
            status: buildDisconnectedStatus(tab, 'disconnected'),
            error: 'No se recibió respuesta de la pestaña activa.',
          };
          return failResp;
        }

        case 'BG_SCRAPE_PAGE':
        case 'BG_SCROLL_AND_SCRAPE':
        case 'BG_SCRAPE_SIMILAR_FROM_CURRENT': {
          const contentMsg: ToContentMessage =
            message.type === 'BG_SCRAPE_PAGE'
              ? {
                  type: 'CONTENT_SCRAPE_PAGE',
                  category: message.category,
                  customSelector: message.customSelector,
                }
              : message.type === 'BG_SCROLL_AND_SCRAPE'
                ? {
                    type: 'CONTENT_SCROLL_AND_SCRAPE',
                    category: message.category,
                    customSelector: message.customSelector,
                    steps: message.steps,
                  }
                : { type: 'CONTENT_SCRAPE_SIMILAR_FROM_CURRENT' };

          const res = await sendToContent(tab.id, contentMsg);
          if (res && res.ok && 'scrape' in res) {
            const okResp: BackgroundScrapeResponse = { ok: true, scrape: res.scrape };
            return okResp;
          }
          const failResp: BackgroundScrapeResponse = {
            ok: false,
            status: buildDisconnectedStatus(tab, 'disconnected'),
            error:
              res && !res.ok
                ? res.error
                : 'No se pudo escanear la pestaña activa. Intenta reactivarla con el icono.',
          };
          return failResp;
        }

        default:
          return status;
      }
    };

    void handleSidePanelRequest().then(sendResponse);
    return true;
  },
);
