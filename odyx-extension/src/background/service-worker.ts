import { RelayClient } from './relay-client';
import { AuthManager } from './auth-manager';
import { ActionExecutor } from './action-executor';
import { saveSession, loadSession, clearSession } from './session-store';
import type {
  ExtensionMessage,
  ActionTreePayload,
  ActionPlanResponse,
  DiscoveredIntent,
  SessionIntent,
} from '../shared/types';

// ─── State ───

const authManager = new AuthManager();
const relayClient = new RelayClient(authManager);
const actionExecutor = new ActionExecutor(relayClient);

// ─── Side Panel Behavior ───

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

// ─── Messaging Helpers ───

/** Send a message to the side panel (and any other extension pages). */
function sendToSidePanel(message: ExtensionMessage): void {
  chrome.runtime.sendMessage(message).catch(() => {
    // Side panel not open — ignore
  });
}

/** Send a message to a specific tab's content script. */
function sendToContentScript(tabId: number, message: ExtensionMessage): void {
  chrome.tabs.sendMessage(tabId, message).catch(() => {
    // Content script not ready or not injected — ignore
  });
}

// ─── Message Router ───

chrome.runtime.onMessage.addListener(
  (message: ExtensionMessage, sender, sendResponse) => {
    const tabId = sender.tab?.id;

    switch (message.type) {
      case 'ACTION_TREE_READY': {
        if (message.payload === null) {
          sendResponse({ ok: true });
          break;
        }
        if (tabId !== undefined) {
          actionTrees.set(tabId, message.payload as ActionTreePayload);
        }
        sendResponse({ ok: true });
        break;
      }

      case 'SUBMIT_INTENT': {
        const payload = message.payload as { intent: string };
        // Resolve the active tab to associate the intent with
        getActiveTabId().then((activeTabId) => {
          handleSubmitIntent(payload.intent, activeTabId)
            .then((plan) => sendResponse({ ok: true, plan }))
            .catch((err: unknown) => {
              const error = err instanceof Error ? err.message : String(err);
              sendResponse({ ok: false, error });
            });
        });
        return true; // Async response
      }

      case 'CAPTURE_SCREENSHOT': {
        handleScreenshotCapture(tabId ?? 0)
          .then((data) => sendResponse({ success: true, data }))
          .catch((err: unknown) => {
            const error = err instanceof Error ? err.message : String(err);
            sendResponse({ success: false, error });
          });
        return true;
      }

      case 'STEP_RESULT': {
        actionExecutor.handleStepResult(message.payload as {
          step_id: string;
          success: boolean;
          result?: unknown;
          error?: string;
        });
        sendResponse({ ok: true });
        break;
      }

      case 'HITL_APPROVAL': {
        actionExecutor.handleHITLApproval(message.payload);
        sendResponse({ ok: true });
        break;
      }

      case 'HITL_REJECTED': {
        actionExecutor.handleHITLRejection();
        sendResponse({ ok: true });
        break;
      }

      case 'DOM_CHANGED': {
        actionExecutor.handleDOMChange(message.payload);
        sendResponse({ ok: true });
        break;
      }

      case 'REQUEST_AUTH_STATUS': {
        authManager.getStatus()
          .then((status) => sendResponse({ ok: true, status }))
          .catch((err: unknown) => {
            const error = err instanceof Error ? err.message : String(err);
            sendResponse({ ok: false, error });
          });
        return true;
      }

      case 'PAGE_SCANNED': {
        const scanPayload = message.payload as {
          actionTree: ActionTreePayload;
          intents: DiscoveredIntent[];
          resumedSession?: SessionIntent;
        };

        // Store the action tree from the content script
        if (tabId !== undefined) {
          actionTrees.set(tabId, scanPayload.actionTree);
        }

        // Forward scan results to the side panel
        sendToSidePanel({
          type: 'PAGE_SCANNED',
          payload: {
            intents: scanPayload.intents,
            resumedSession: scanPayload.resumedSession,
          },
        });

        sendResponse({ ok: true });
        break;
      }

      case 'GUIDED_EXECUTE': {
        const guidedPayload = message.payload as { intent: DiscoveredIntent };
        getActiveTabId().then((activeTabId) => {
          handleGuidedExecute(guidedPayload.intent, activeTabId)
            .then((plan) => sendResponse({ ok: true, plan }))
            .catch((err: unknown) => {
              const error = err instanceof Error ? err.message : String(err);
              sendResponse({ ok: false, error });
            });
        });
        return true;
      }

      case 'AGENT_MESSAGE': {
        // Forward agent message to the side panel
        sendToSidePanel({
          type: 'AGENT_MESSAGE',
          payload: message.payload,
        });
        sendResponse({ ok: true });
        break;
      }

      default:
        sendResponse({ ok: false, error: 'Unknown message type' });
    }

    return false;
  }
);

// ─── Action Trees per tab ───

const actionTrees = new Map<number, ActionTreePayload>();

// ─── Helpers ───

async function getActiveTabId(): Promise<number> {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const id = tabs[0]?.id;
  if (!id) throw new Error('No active tab found');
  return id;
}

// ─── Intent Submission ───

async function handleSubmitIntent(intent: string, tabId: number): Promise<ActionPlanResponse | null> {
  const tree = actionTrees.get(tabId);
  if (!tree) {
    throw new Error('No action tree available. Navigate to a page first.');
  }

  const plan = await relayClient.submitIntent(intent, tree);

  await saveSession({
    intent_text: intent,
    plan_id: plan.plan_id,
    origin_url: tree.url,
    current_url: tree.url,
    started_at: new Date().toISOString(),
    step_index: 0,
  });

  if (plan.requires_hitl) {
    sendToSidePanel({
      type: 'ACTION_PLAN_RECEIVED',
      payload: plan,
    });
  } else {
    actionExecutor.execute(plan, tabId);
  }

  return plan;
}

// ─── Guided Execute ───

async function handleGuidedExecute(intent: DiscoveredIntent, tabId: number): Promise<ActionPlanResponse | null> {
  const intentText = `${intent.suggested_action} (detected: ${intent.description})`;
  return handleSubmitIntent(intentText, tabId);
}

// ─── Screenshot Capture ───

async function handleScreenshotCapture(tabId: number): Promise<string> {
  if (tabId === 0) {
    throw new Error('No tab ID available for screenshot');
  }

  return new Promise((resolve, reject) => {
    chrome.tabs.captureVisibleTab(
      chrome.windows.WINDOW_ID_CURRENT,
      { format: 'png' },
      (dataUrl) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (!dataUrl) {
          reject(new Error('Failed to capture screenshot'));
          return;
        }
        const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
        resolve(base64);
      }
    );
  });
}

// ─── Cross-Domain Session Restoration ───

chrome.webNavigation.onCompleted.addListener(async (details) => {
  if (details.frameId !== 0) return;
  if (!details.url.startsWith('http')) return;

  const session = await loadSession();
  if (!session) return;

  session.current_url = details.url;
  await saveSession(session);

  // Tell the content script on the new page to re-scan with session context
  sendToContentScript(details.tabId, {
    type: 'SESSION_RESTORED',
    payload: session,
  });
});

// ─── Relay WebSocket → Side Panel forwarding ───

relayClient.onMessage('AGENT_MESSAGE', (data) => {
  sendToSidePanel({
    type: 'AGENT_MESSAGE',
    payload: data,
  });
});

// ─── Keyboard Shortcut ───

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'toggle-overlay') {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    if (tab?.id && tab.windowId) {
      await chrome.sidePanel.open({ tabId: tab.id });
    }
  }
});

// ─── Clean up on tab close ───

chrome.tabs.onRemoved.addListener((tabId) => {
  actionTrees.delete(tabId);
});

// ─── Clean session on execution complete ───

actionExecutor.onComplete(() => {
  clearSession();
  sendToSidePanel({
    type: 'EXECUTION_COMPLETE',
    payload: { status: 'complete', current_step: 0, heal_attempts: 0 },
  });
});
