import type { ActionNode, PageIntent, DiscoveredIntent } from '../shared/types';
import { INTENT_KEYWORDS } from '../shared/constants';

// ─── Helpers ───

/** Collect all text signals from a node: tag, text, attributes (name, placeholder, aria-label, type, action). */
function collectSignals(node: ActionNode): string {
  const parts: string[] = [node.tag];

  if (node.text) parts.push(node.text);
  if (node.role) parts.push(node.role);

  const attrs = node.attributes;
  if (attrs.name) parts.push(attrs.name);
  if (attrs.placeholder) parts.push(attrs.placeholder);
  if (attrs['aria-label']) parts.push(attrs['aria-label']);
  if (attrs.type) parts.push(attrs.type);
  if (attrs.action) parts.push(attrs.action);
  if (attrs.id) parts.push(attrs.id);
  if (attrs.for) parts.push(attrs.for);

  return parts.join(' ').toLowerCase();
}

/** Group nodes by their closest form ancestor (or root). */
function groupByForm(tree: ActionNode[]): Map<string, ActionNode[]> {
  const groups = new Map<string, ActionNode[]>();

  function walk(nodes: ActionNode[], currentFormId: string): void {
    for (const node of nodes) {
      const formId = node.tag === 'form' ? node.node_id : currentFormId;

      // Only collect interactable elements or elements with text signals
      if (node.interactable || node.text) {
        const group = groups.get(formId) ?? [];
        group.push(node);
        groups.set(formId, group);
      }

      if (node.children) {
        walk(node.children, formId);
      }
    }
  }

  walk(tree, '__root__');
  return groups;
}

/** Score a group of nodes against each intent category. */
function scoreGroup(nodes: ActionNode[]): Map<PageIntent, { score: number; matched: ActionNode[] }> {
  const combinedSignals = nodes.map(collectSignals).join(' ');
  const scores = new Map<PageIntent, { score: number; matched: ActionNode[] }>();

  const categories = Object.keys(INTENT_KEYWORDS) as PageIntent[];

  for (const category of categories) {
    const keywords = INTENT_KEYWORDS[category as keyof typeof INTENT_KEYWORDS];
    let score = 0;
    const matched: ActionNode[] = [];

    for (const keyword of keywords) {
      if (combinedSignals.includes(keyword)) {
        score++;
        // Find which nodes contributed to this match
        for (const node of nodes) {
          const nodeSignals = collectSignals(node);
          if (nodeSignals.includes(keyword) && !matched.includes(node)) {
            matched.push(node);
          }
        }
      }
    }

    if (score > 0) {
      scores.set(category, { score, matched });
    }
  }

  return scores;
}

/** Generate a human-readable description for a discovered intent. */
function describeIntent(intent: PageIntent, elements: ActionNode[]): string {
  const interactableCount = elements.filter((e) => e.interactable).length;
  const labels: Record<PageIntent, string> = {
    auth: 'Authentication form',
    payment: 'Payment form',
    search: 'Search interface',
    registration: 'Registration form',
    contact: 'Contact form',
    checkout: 'Checkout flow',
    navigation: 'Navigation menu',
    data_entry: 'Data entry form',
    unknown: 'Unidentified form',
  };

  return `${labels[intent]} with ${interactableCount} interactive element${interactableCount !== 1 ? 's' : ''}`;
}

/** Suggest an action for the given intent. */
function suggestAction(intent: PageIntent): string {
  const actions: Record<PageIntent, string> = {
    auth: 'Auto-fill credentials and sign in',
    payment: 'Review payment fields before submitting',
    search: 'Enter search query and submit',
    registration: 'Fill registration details and create account',
    contact: 'Compose and send contact message',
    checkout: 'Review cart and proceed to payment',
    navigation: 'Navigate to the desired section',
    data_entry: 'Fill in form fields and submit',
    unknown: 'Analyze and interact with form elements',
  };

  return actions[intent];
}

// ─── Public API ───

/**
 * Classify the page's forms and input groups by purpose.
 * Walks the Action Tree, groups elements by parent form,
 * and matches keyword patterns for deterministic classification.
 */
export function classifyPage(tree: ActionNode[]): DiscoveredIntent[] {
  const groups = groupByForm(tree);
  const results: DiscoveredIntent[] = [];

  for (const [_formId, nodes] of groups) {
    const scores = scoreGroup(nodes);

    if (scores.size === 0) continue;

    // Find the top-scoring intent
    let bestIntent: PageIntent = 'unknown';
    let bestScore = 0;
    let bestMatched: ActionNode[] = [];
    let totalScore = 0;

    for (const [intent, { score, matched }] of scores) {
      totalScore += score;
      if (score > bestScore) {
        bestScore = score;
        bestIntent = intent;
        bestMatched = matched;
      }
    }

    // Confidence is the ratio of the best score to total keywords matched,
    // clamped between 0.3 (minimum for any match) and 1.0
    const confidence = Math.min(1.0, Math.max(0.3, bestScore / Math.max(totalScore, 1)));

    results.push({
      intent: bestIntent,
      confidence,
      elements: bestMatched,
      description: describeIntent(bestIntent, bestMatched),
      suggested_action: suggestAction(bestIntent),
    });
  }

  // Sort by confidence descending
  results.sort((a, b) => b.confidence - a.confidence);

  return results;
}
