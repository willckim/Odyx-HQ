import { mapDOM } from './dom-mapper';
import { classifyPage } from './intent-classifier';
import { createDOMMutationObserver } from './mutation-observer';
import { DOM_SETTLEMENT_DELAY_MS, SCAN_DEBOUNCE_MS } from '../shared/constants';
import type { ExtensionMessage, ActionStep, SessionIntent } from '../shared/types';
import { executeStep } from './action-runner';

// ─── State ───

let mutationCleanup: (() => void) | null = null;
let scanDebounceTimer: ReturnType<typeof setTimeout> | null = null;

// ─── Helpers ───

function sendToServiceWorker(message: ExtensionMessage): void {
  try {
    if (!chrome.runtime?.id) return;
    chrome.runtime.sendMessage(message);
  } catch {
    // Extension context invalidated — silently ignore
  }
}

// ─── Core Handlers ───

async function handleExecuteStep(step: ActionStep): Promise<void> {
  try {
    const result = await executeStep(step);
    sendToServiceWorker({
      type: 'STEP_RESULT',
      payload: { step_id: step.step_id, success: true, result },
    });
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    sendToServiceWorker({
      type: 'STEP_RESULT',
      payload: { step_id: step.step_id, success: false, error },
    });
  }
}

/** Auto-scan: run DOM mapper + classifier, then send results to service worker. */
function autoScan(): void {
  if (scanDebounceTimer) clearTimeout(scanDebounceTimer);

  scanDebounceTimer = setTimeout(() => {
    const actionTree = mapDOM();
    const intents = classifyPage(actionTree.action_tree);

    sendToServiceWorker({
      type: 'PAGE_SCANNED',
      payload: { actionTree, intents },
    });
  }, SCAN_DEBOUNCE_MS);
}

function handleSessionRestored(session: SessionIntent): void {
  const actionTree = mapDOM();
  const intents = classifyPage(actionTree.action_tree);

  sendToServiceWorker({
    type: 'PAGE_SCANNED',
    payload: { actionTree, intents, resumedSession: session },
  });
}

// ─── Message Listener ───

chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  switch (message.type) {
    case 'EXECUTE_STEP':
      handleExecuteStep(message.payload as ActionStep);
      sendResponse({ ok: true });
      break;

    case 'SESSION_RESTORED':
      handleSessionRestored(message.payload as SessionIntent);
      sendResponse({ ok: true });
      break;

    default:
      break;
  }
  return true;
});

// ─── Initialization ───

function init(): void {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      setTimeout(onReady, DOM_SETTLEMENT_DELAY_MS);
    });
  } else {
    setTimeout(onReady, DOM_SETTLEMENT_DELAY_MS);
  }
}

function onReady(): void {
  // Notify service worker that the content script is ready
  sendToServiceWorker({
    type: 'ACTION_TREE_READY',
    payload: null,
  });

  // Run initial page scan
  autoScan();

  // Watch for DOM mutations and re-scan
  mutationCleanup = createDOMMutationObserver(() => {
    autoScan();
  });

  window.addEventListener('beforeunload', () => {
    if (mutationCleanup) {
      mutationCleanup();
      mutationCleanup = null;
    }
  });
}

init();
