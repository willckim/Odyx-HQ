/**
 * Generate a compact CSS selector for an element.
 * Prefers id > data-testid > data-cy > tag+nth-child.
 */
export function generateSelector(element: Element): string {
  // ID-based selector (most stable)
  if (element.id) {
    return `#${CSS.escape(element.id)}`;
  }

  // data-testid based
  const testId = element.getAttribute('data-testid');
  if (testId) {
    return `[data-testid="${CSS.escape(testId)}"]`;
  }

  // data-cy based
  const cy = element.getAttribute('data-cy');
  if (cy) {
    return `[data-cy="${CSS.escape(cy)}"]`;
  }

  // Build a compact path
  const parts: string[] = [];
  let current: Element | null = element;

  while (current && current !== document.documentElement) {
    let selector = current.tagName.toLowerCase();

    if (current.id) {
      parts.unshift(`#${CSS.escape(current.id)}`);
      break;
    }

    // Add nth-child for disambiguation
    const parent = current.parentElement;
    if (parent) {
      const siblings = Array.from(parent.children).filter(
        (c) => c.tagName === current!.tagName
      );
      if (siblings.length > 1) {
        const index = siblings.indexOf(current) + 1;
        selector += `:nth-of-type(${index})`;
      }
    }

    parts.unshift(selector);
    current = current.parentElement;

    // Limit depth to prevent overly long selectors
    if (parts.length >= 4) break;
  }

  return parts.join(' > ');
}

/**
 * Generate a stable node_id from tag, position, and text content.
 */
export function generateNodeId(tag: string, position: number, text: string): string {
  const input = `${tag}:${position}:${text.slice(0, 32)}`;
  // Simple hash (djb2)
  let hash = 5381;
  for (let i = 0; i < input.length; i++) {
    hash = ((hash << 5) + hash + input.charCodeAt(i)) & 0xffffffff;
  }
  return `n_${(hash >>> 0).toString(36)}`;
}

/**
 * Safe querySelector that catches errors from invalid selectors.
 */
export function querySelectorSafe(selector: string): Element | null {
  try {
    return document.querySelector(selector);
  } catch {
    return null;
  }
}

/**
 * Safe elementFromPoint wrapper.
 */
export function elementFromPointSafe(x: number, y: number): Element | null {
  try {
    return document.elementFromPoint(x, y);
  } catch {
    return null;
  }
}
