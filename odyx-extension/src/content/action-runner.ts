import type { ActionStep } from '../shared/types';
import { querySelectorSafe, elementFromPointSafe } from '../utils/dom-utils';

interface StepResult {
  action: string;
  target_found: boolean;
  fallback_used?: string;
}

export async function executeStep(step: ActionStep): Promise<StepResult> {
  const element = await findTarget(step);

  if (!element) {
    throw new Error(`Target not found for step ${step.step_id}: ${step.target.primary}`);
  }

  switch (step.action) {
    case 'click':
      return executeClick(element, step);

    case 'type':
      return executeType(element, step);

    case 'select':
      return executeSelect(element, step);

    case 'scroll':
      return executeScroll(element, step);

    case 'wait':
      return executeWait(step);

    case 'navigate':
      return executeNavigate(step);

    case 'screenshot':
      // Handled by service worker
      return { action: 'screenshot', target_found: true };

    default:
      throw new Error(`Unknown action: ${step.action}`);
  }
}

async function findTarget(step: ActionStep): Promise<Element | null> {
  const { target } = step;

  // Try primary CSS selector
  let el = querySelectorSafe(target.primary);
  if (el) return el;

  // Fallback 1: Try aria-label
  if (target.aria_label) {
    el = querySelectorSafe(`[aria-label="${CSS.escape(target.aria_label)}"]`);
    if (el) return el;
  }

  // Fallback 2: Try text content match
  if (target.text_content) {
    el = findByTextContent(target.text_content);
    if (el) return el;
  }

  // Fallback 3: Try data-testid or data-cy patterns
  const testId = extractTestId(target.primary);
  if (testId) {
    el = querySelectorSafe(`[data-testid="${CSS.escape(testId)}"]`) ??
         querySelectorSafe(`[data-cy="${CSS.escape(testId)}"]`);
    if (el) return el;
  }

  // Fallback 4: Try bounding box hint
  if (target.bounding_box_hint) {
    const { x, y, width, height } = target.bounding_box_hint;
    el = elementFromPointSafe(x + width / 2, y + height / 2);
    if (el) return el;
  }

  // Wait for element to appear (up to timeout)
  return waitForElement(step);
}

function findByTextContent(text: string): Element | null {
  const lowerText = text.toLowerCase().trim();

  // Search interactive elements first
  const candidates = document.querySelectorAll(
    'button, a, input, select, textarea, [role="button"], [role="link"]'
  );

  for (const el of candidates) {
    const elText = (el.textContent ?? '').toLowerCase().trim();
    if (elText.includes(lowerText) || lowerText.includes(elText)) {
      return el;
    }
  }

  return null;
}

function extractTestId(selector: string): string | null {
  const match = selector.match(/\[data-testid=["']([^"']+)["']\]/);
  return match ? match[1] : null;
}

function waitForElement(step: ActionStep): Promise<Element | null> {
  return new Promise((resolve) => {
    const timeout = step.timeout_ms || 5000;
    const start = Date.now();

    const check = (): void => {
      const el = querySelectorSafe(step.target.primary);
      if (el) {
        resolve(el);
        return;
      }

      if (Date.now() - start > timeout) {
        resolve(null);
        return;
      }

      requestAnimationFrame(check);
    };

    check();
  });
}

// ─── Action Executors ───

function executeClick(el: Element, _step: ActionStep): StepResult {
  if (el instanceof HTMLElement) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.focus();
    el.click();
  }

  return { action: 'click', target_found: true };
}

function executeType(el: Element, step: ActionStep): StepResult {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
    throw new Error('Type action target is not an input or textarea');
  }

  el.focus();

  // Clear existing value
  el.value = '';
  el.dispatchEvent(new Event('input', { bubbles: true }));

  // Type the new value
  const value = step.value ?? '';
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));

  return { action: 'type', target_found: true };
}

function executeSelect(el: Element, step: ActionStep): StepResult {
  if (!(el instanceof HTMLSelectElement)) {
    throw new Error('Select action target is not a select element');
  }

  const value = step.value ?? '';
  el.value = value;
  el.dispatchEvent(new Event('change', { bubbles: true }));

  return { action: 'select', target_found: true };
}

function executeScroll(el: Element, _step: ActionStep): StepResult {
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  return { action: 'scroll', target_found: true };
}

function executeWait(step: ActionStep): Promise<StepResult> {
  const ms = step.timeout_ms || 1000;
  return new Promise((resolve) => {
    setTimeout(() => resolve({ action: 'wait', target_found: true }), ms);
  });
}

function executeNavigate(step: ActionStep): StepResult {
  if (step.value) {
    window.location.href = step.value;
  }
  return { action: 'navigate', target_found: true };
}
