import type {
  ContentResponse,
  ContentToBackgroundEvent,
  ToContentMessage,
} from '../shared/messages';
import { DomInspectorController } from './inspector';

declare global {
  interface Window {
    __SELECTOR_LENS_LOADED__?: boolean;
  }
}

function sendEventToBackground(event: ContentToBackgroundEvent): void {
  try {
    chrome.runtime.sendMessage(event).catch(() => {
      // Ignorar si el Side Panel o el Service Worker no están escuchando activamente
    });
  } catch {
    // Contexto de extensión invalidado tras recarga
  }
}

function bootstrapContentScript(): void {
  if (window.__SELECTOR_LENS_LOADED__) {
    return;
  }
  window.__SELECTOR_LENS_LOADED__ = true;

  const controller = new DomInspectorController(
    (state) => {
      sendEventToBackground({ type: 'CONTENT_STATE_CHANGED', state });
    },
    (message, kind) => {
      sendEventToBackground({ type: 'CONTENT_TOAST', message, kind });
    },
  );

  chrome.runtime.onMessage.addListener(
    (
      message: ToContentMessage,
      _sender,
      sendResponse: (response: ContentResponse) => void,
    ) => {
      if (!message || typeof message !== 'object' || !('type' in message)) {
        return false;
      }

      switch (message.type) {
        case 'CONTENT_PING':
        case 'CONTENT_GET_STATE':
          sendResponse({ ok: true, state: controller.getState() });
          return false;

        case 'CONTENT_TOGGLE_INSPECTOR':
          sendResponse({ ok: true, state: controller.toggleActive() });
          return false;

        case 'CONTENT_SET_INSPECTOR':
          sendResponse({ ok: true, state: controller.setActive(message.active) });
          return false;

        case 'CONTENT_TOGGLE_FREEZE':
          sendResponse({ ok: true, state: controller.toggleFreeze() });
          return false;

        case 'CONTENT_NAVIGATE_DOM':
          sendResponse({ ok: true, state: controller.navigateDom(message.direction) });
          return false;

        case 'CONTENT_VALIDATE_SELECTOR': {
          const result = controller.validateSelector(message.query, message.mode);
          sendResponse({ ok: true, result });
          return false;
        }

        case 'CONTENT_CLEAR_VALIDATION':
          controller.clearValidation();
          sendResponse({ ok: true });
          return false;

        default:
          return false;
      }
    },
  );
}

bootstrapContentScript();
