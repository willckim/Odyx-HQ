import type { ActionNode, ActionTreePayload, BoundingBox } from '../shared/types';
import {
  MAX_ACTION_TREE_TOKENS,
  EMERGENCY_TOKEN_LIMIT,
  TEXT_TRUNCATE_DEFAULT,
  TEXT_TRUNCATE_EMERGENCY,
  AD_CLASS_PATTERNS,
  TRACKING_IFRAME_PATTERNS,
} from '../shared/constants';
import { generateNodeId } from '../utils/dom-utils';

// ─── Tags and roles for extraction ───

const PRUNE_TAGS = new Set([
  'script', 'style', 'noscript', 'link', 'meta', 'template',
]);

const INTERACTIVE_TAGS = new Set([
  'button', 'a', 'input', 'select', 'textarea', 'form', 'details', 'summary',
]);

const SEMANTIC_LANDMARK_TAGS = new Set([
  'main', 'nav', 'header', 'footer', 'section', 'article', 'aside', 'dialog',
]);

const DATA_DISPLAY_TAGS = new Set([
  'table', 'thead', 'tbody', 'tr', 'th', 'td', 'dl', 'dt', 'dd',
  'ul', 'ol', 'li', 'label', 'fieldset', 'legend', 'output', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
]);

const DATA_DISPLAY_ROLES = new Set([
  'grid', 'listbox', 'tree', 'treegrid', 'menu', 'menubar', 'tablist', 'tab', 'tabpanel',
]);

const STRUCTURAL_WRAPPERS = new Set(['div', 'span']);

// Attributes to capture
const CAPTURE_ATTRIBUTES = [
  'id', 'name', 'type', 'href', 'aria-label', 'aria-describedby',
  'aria-expanded', 'aria-checked', 'aria-selected', 'aria-required',
  'data-testid', 'data-cy', 'placeholder', 'value', 'for', 'action', 'method',
];

// ─── Phase 1: PRUNE ───

function shouldPruneElement(el: Element): boolean {
  const tag = el.tagName.toLowerCase();

  // Remove blocked tags
  if (PRUNE_TAGS.has(tag)) return true;

  // Remove non-interactive SVGs
  if (tag === 'svg' && !el.closest('button, a, [role="button"]')) return true;

  // Check computed visibility
  const style = getComputedStyle(el);
  if (style.display === 'none') return true;
  if (style.visibility === 'hidden') return true;
  if (style.opacity === '0') return true;

  // aria-hidden
  if (el.getAttribute('aria-hidden') === 'true') return true;

  // Ad containers
  const classes = el.className;
  if (typeof classes === 'string') {
    const lowerClasses = classes.toLowerCase();
    for (const pattern of AD_CLASS_PATTERNS) {
      if (lowerClasses.includes(pattern)) return true;
    }
  }

  // Tracking iframes
  if (tag === 'iframe') {
    const src = (el.getAttribute('src') ?? '').toLowerCase();
    for (const pattern of TRACKING_IFRAME_PATTERNS) {
      if (src.includes(pattern)) return true;
    }
  }

  return false;
}

// ─── Phase 2: FLATTEN ───

function isStructuralWrapper(el: Element): boolean {
  const tag = el.tagName.toLowerCase();
  if (!STRUCTURAL_WRAPPERS.has(tag)) return false;

  // Has semantic meaning if it has an ID, role, aria-label, or relevant data attribute
  if (el.id) return false;
  if (el.getAttribute('role')) return false;
  if (el.getAttribute('aria-label')) return false;
  if (el.getAttribute('data-testid')) return false;
  if (el.getAttribute('data-cy')) return false;
  if (el.getAttribute('onclick')) return false;
  if (el.getAttribute('tabindex')) return false;

  return true;
}

function isEmptyContainer(el: Element): boolean {
  const text = el.textContent?.trim() ?? '';
  if (text.length > 0) return false;

  // Has interactive children?
  for (const child of el.querySelectorAll('*')) {
    const childTag = child.tagName.toLowerCase();
    if (INTERACTIVE_TAGS.has(childTag)) return false;
    if (child.getAttribute('role') === 'button') return false;
  }

  return true;
}

// ─── Phase 3: EXTRACT ───

function isRelevantElement(el: Element): boolean {
  const tag = el.tagName.toLowerCase();
  if (INTERACTIVE_TAGS.has(tag)) return true;
  if (SEMANTIC_LANDMARK_TAGS.has(tag)) return true;
  if (DATA_DISPLAY_TAGS.has(tag)) return true;

  const role = el.getAttribute('role');
  if (role && DATA_DISPLAY_ROLES.has(role)) return true;
  if (role === 'button' || role === 'link' || role === 'textbox' || role === 'checkbox' || role === 'radio') return true;

  return false;
}

function getVisibleText(el: Element, maxLen: number): string {
  let text = '';

  // For inputs, use placeholder or value
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    text = el.value || el.placeholder || '';
  } else if (el instanceof HTMLSelectElement) {
    const selected = el.options[el.selectedIndex];
    text = selected?.text ?? '';
  } else {
    // Get direct text content, not from deep children
    for (const child of el.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        text += child.textContent ?? '';
      }
    }
    text = text.trim();

    // If no direct text, try innerText (limited)
    if (!text && el instanceof HTMLElement) {
      text = el.innerText?.trim() ?? '';
    }
  }

  text = text.replace(/\s+/g, ' ').trim();
  return text.length > maxLen ? text.slice(0, maxLen) + '...' : text;
}

function extractAttributes(el: Element): Record<string, string> {
  const attrs: Record<string, string> = {};

  for (const name of CAPTURE_ATTRIBUTES) {
    const val = el.getAttribute(name);
    if (val !== null && val !== '') {
      // Strip href to path only
      if (name === 'href') {
        try {
          const url = new URL(val, window.location.origin);
          attrs[name] = url.pathname + url.search;
        } catch {
          attrs[name] = val;
        }
      } else {
        attrs[name] = val;
      }
    }
  }

  return attrs;
}

function getBoundingBox(el: Element): BoundingBox {
  const rect = el.getBoundingClientRect();
  return {
    x: Math.round(rect.x),
    y: Math.round(rect.y),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
  };
}

function isInteractable(el: Element): boolean {
  if (el instanceof HTMLButtonElement && el.disabled) return false;
  if (el instanceof HTMLInputElement && (el.disabled || el.readOnly)) return false;
  if (el instanceof HTMLTextAreaElement && (el.disabled || el.readOnly)) return false;
  if (el instanceof HTMLSelectElement && el.disabled) return false;

  const tag = el.tagName.toLowerCase();
  if (INTERACTIVE_TAGS.has(tag)) return true;

  const role = el.getAttribute('role');
  if (role === 'button' || role === 'link' || role === 'textbox' || role === 'checkbox' || role === 'radio') return true;

  const tabindex = el.getAttribute('tabindex');
  if (tabindex !== null && tabindex !== '-1') return true;

  return false;
}

// ─── Phase 4: STRUCTURE ───

function buildTree(root: Element, textLimit: number, positionIndex: { value: number }): ActionNode | null {
  if (shouldPruneElement(root)) return null;

  const tag = root.tagName.toLowerCase();
  const relevant = isRelevantElement(root);

  // Process children
  const childNodes: ActionNode[] = [];
  for (const child of root.children) {
    const childNode = buildTree(child, textLimit, positionIndex);
    if (childNode) {
      childNodes.push(childNode);
    }
  }

  // Flatten: if this is a structural wrapper with no semantic meaning,
  // return children directly (handled by caller)
  if (!relevant && isStructuralWrapper(root)) {
    if (childNodes.length === 0 && isEmptyContainer(root)) return null;
    if (childNodes.length === 1) return childNodes[0];
    // Multiple children from a structural wrapper: create a synthetic group only if children exist
    if (childNodes.length > 1) {
      // Return a minimal grouping node
      const idx = positionIndex.value++;
      return {
        node_id: generateNodeId(tag, idx, ''),
        tag,
        attributes: {},
        children: childNodes,
        bounding_box: getBoundingBox(root),
        interactable: false,
      };
    }
    return null;
  }

  // This element is relevant - extract it
  if (!relevant && childNodes.length === 0) return null;

  const idx = positionIndex.value++;
  const text = getVisibleText(root, textLimit);
  const role = root.getAttribute('role') ?? undefined;
  const attrs = extractAttributes(root);

  const node: ActionNode = {
    node_id: generateNodeId(tag, idx, text),
    tag,
    ...(role ? { role } : {}),
    ...(text ? { text } : {}),
    attributes: attrs,
    ...(childNodes.length > 0 ? { children: childNodes } : {}),
    bounding_box: getBoundingBox(root),
    interactable: isInteractable(root),
  };

  return node;
}

// ─── Phase 5: COMPRESS ───

function estimateTokens(obj: unknown): number {
  const json = JSON.stringify(obj);
  // Rough estimate: 1 token ~= 4 characters
  return Math.ceil(json.length / 4);
}

function compressTree(nodes: ActionNode[], targetTokens: number): ActionNode[] {
  let current = nodes;
  let tokens = estimateTokens(current);

  if (tokens <= targetTokens) return current;

  // Stage 1: Drop non-interactable leaf nodes
  current = filterNodes(current, (n) => n.interactable || !!(n.children && n.children.length > 0));
  tokens = estimateTokens(current);
  if (tokens <= targetTokens) return current;

  // Stage 2: Drop nav elements
  current = filterNodes(current, (n) => n.tag !== 'nav');
  tokens = estimateTokens(current);
  if (tokens <= targetTokens) return current;

  // Stage 3: Drop footer/header
  current = filterNodes(current, (n) => n.tag !== 'footer' && n.tag !== 'header');
  tokens = estimateTokens(current);
  if (tokens <= targetTokens) return current;

  // Stage 4: Truncate text to 50 chars
  current = truncateText(current, TEXT_TRUNCATE_EMERGENCY);
  return current;
}

function filterNodes(nodes: ActionNode[], predicate: (n: ActionNode) => boolean): ActionNode[] {
  const result: ActionNode[] = [];
  for (const node of nodes) {
    if (!predicate(node)) continue;
    const filtered = { ...node };
    if (filtered.children) {
      filtered.children = filterNodes(filtered.children, predicate);
      if (filtered.children.length === 0) delete filtered.children;
    }
    result.push(filtered);
  }
  return result;
}

function truncateText(nodes: ActionNode[], maxLen: number): ActionNode[] {
  return nodes.map((node) => {
    const copy = { ...node };
    if (copy.text && copy.text.length > maxLen) {
      copy.text = copy.text.slice(0, maxLen) + '...';
    }
    if (copy.children) {
      copy.children = truncateText(copy.children, maxLen);
    }
    return copy;
  });
}

// ─── Public API ───

export function mapDOM(): ActionTreePayload {
  const positionIndex = { value: 0 };
  const rawNodes: ActionNode[] = [];

  // Walk top-level body children
  for (const child of document.body.children) {
    const node = buildTree(child, TEXT_TRUNCATE_DEFAULT, positionIndex);
    if (node) rawNodes.push(node);
  }

  // Phase 5: compress to token budget
  let actionTree = compressTree(rawNodes, MAX_ACTION_TREE_TOKENS);

  // Emergency: if still over limit, apply again with emergency threshold
  if (estimateTokens(actionTree) > EMERGENCY_TOKEN_LIMIT) {
    actionTree = compressTree(actionTree, MAX_ACTION_TREE_TOKENS);
  }

  return {
    url: window.location.href,
    title: document.title,
    timestamp: new Date().toISOString(),
    action_tree: actionTree,
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
    },
  };
}

export { estimateTokens };
