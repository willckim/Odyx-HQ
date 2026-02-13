import type { ActionNode } from '../shared/types';

// Patterns that could indicate prompt injection attempts
const INJECTION_PATTERNS = [
  /ignore\s+(previous|above|all)\s+(instructions?|prompts?)/i,
  /you\s+are\s+(now|a)\s+/i,
  /system\s*:\s*/i,
  /\bprompt\s*injection\b/i,
  /<\/?script/i,
  /javascript\s*:/i,
  /on(click|load|error|mouse)\s*=/i,
  /data\s*:\s*text\/html/i,
];

/**
 * Sanitize an Action Tree by stripping dangerous content and
 * validating node structure.
 */
export function sanitizeActionTree(nodes: ActionNode[]): ActionNode[] {
  return nodes.map(sanitizeNode).filter(isValidNode);
}

function sanitizeNode(node: ActionNode): ActionNode {
  const sanitized: ActionNode = {
    ...node,
    text: node.text ? sanitizeText(node.text) : undefined,
    attributes: sanitizeAttributes(node.attributes),
  };

  if (sanitized.children) {
    sanitized.children = sanitized.children.map(sanitizeNode).filter(isValidNode);
    if (sanitized.children.length === 0) {
      delete sanitized.children;
    }
  }

  return sanitized;
}

function sanitizeText(text: string): string {
  let clean = text;

  // Remove any script tags
  clean = clean.replace(/<script[\s\S]*?<\/script>/gi, '');

  // Remove HTML tags entirely
  clean = clean.replace(/<[^>]+>/g, '');

  // Check for injection patterns and redact
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(clean)) {
      clean = clean.replace(pattern, '[REDACTED]');
    }
  }

  return clean.trim();
}

function sanitizeAttributes(attrs: Record<string, string>): Record<string, string> {
  const sanitized: Record<string, string> = {};

  for (const [key, value] of Object.entries(attrs)) {
    // Skip event handlers
    if (key.startsWith('on')) continue;

    // Skip javascript: URLs
    if (value.startsWith('javascript:')) continue;

    // Skip data: URLs except for known safe patterns
    if (value.startsWith('data:') && !value.startsWith('data:image/')) continue;

    // Sanitize the value
    sanitized[key] = sanitizeText(value);
  }

  return sanitized;
}

function isValidNode(node: ActionNode): boolean {
  // Must have required fields
  if (!node.node_id || !node.tag) return false;

  // Must have a bounding box
  if (!node.bounding_box) return false;

  // Tag must be a known HTML tag pattern
  if (!/^[a-z][a-z0-9-]*$/.test(node.tag)) return false;

  return true;
}
