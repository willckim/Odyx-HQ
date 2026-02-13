import Anthropic from '@anthropic-ai/sdk';
import pino from 'pino';
import type {
  ActionPlanResponse,
  ActionTreePayload,
  ConversationMessage,
  ContentBlock,
} from '../types/index.js';

const logger = pino({ name: 'claude-client' });

const SYSTEM_PROMPT = `You are Odyx, a universal agentic checkout assistant. You receive semantic Action Trees representing web page structures and user intents to execute.

RULES:
1. Generate precise, ordered Action Plans with specific DOM selectors.
2. Every payment or form submission action MUST be marked requires_hitl: true.
3. Never include or request raw credit card numbers, SSNs, or passwords.
4. If the Action Tree is ambiguous, request clarification — do NOT guess.
5. For self-healing: analyze screenshots to identify UI elements by visual appearance, text content, and spatial position.
6. Always provide a confidence score (0.0-1.0) for each step.
7. If overall plan confidence < 0.6, recommend aborting with explanation.
8. Minimize steps. Prefer direct actions over navigation when possible.
9. Account for common patterns: cookie banners, CAPTCHA gates, login walls.
10. Flag any detected CAPTCHA or 2FA requirement immediately — these require human intervention, not automation.

Respond with a valid JSON object matching the ActionPlanResponse interface:
{
  "plan_id": "uuid",
  "steps": [{ "step_id": "string", "action": "click|type|select|scroll|wait|screenshot|navigate", "target": { "primary": "css-selector", "aria_label": "string", "text_content": "string", "visual_description": "string" }, "value": "string?", "timeout_ms": number, "on_failure": "heal|skip|abort" }],
  "spt_reference": "string?",
  "requires_hitl": boolean,
  "confidence": number,
  "fallback_strategy": "retry|screenshot|abort"
}`;

let client: Anthropic | null = null;

function getClient(): Anthropic {
  if (client) return client;
  client = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY,
  });
  return client;
}

function getModel(): string {
  return process.env.CLAUDE_MODEL ?? 'claude-opus-4-6';
}

function getMaxTokens(): number {
  return parseInt(process.env.CLAUDE_MAX_TOKENS ?? '16384', 10);
}

/**
 * Build the messages array for Claude from an intent and action tree.
 */
function buildMessages(
  intent: string,
  actionTree: ActionTreePayload,
  sessionContext?: ConversationMessage[]
): Array<{ role: 'user' | 'assistant'; content: string | ContentBlock[] }> {
  const messages: Array<{ role: 'user' | 'assistant'; content: string | ContentBlock[] }> = [];

  // Prepend any session context (prior conversation turns)
  if (sessionContext) {
    for (const msg of sessionContext) {
      messages.push({
        role: msg.role,
        content: msg.content,
      });
    }
  }

  // Current request
  messages.push({
    role: 'user',
    content: `User Intent: ${intent}

Page URL: ${actionTree.url}
Page Title: ${actionTree.title}
Viewport: ${actionTree.viewport.width}x${actionTree.viewport.height}
Timestamp: ${actionTree.timestamp}

Action Tree:
${JSON.stringify(actionTree.action_tree, null, 2)}`,
  });

  return messages;
}

/**
 * Parse the Claude response text into an ActionPlanResponse.
 * Handles responses that may include markdown code fences.
 */
function parseActionPlanResponse(text: string): ActionPlanResponse {
  // Strip markdown code fences if present
  let jsonStr = text.trim();
  if (jsonStr.startsWith('```')) {
    const firstNewline = jsonStr.indexOf('\n');
    const lastFence = jsonStr.lastIndexOf('```');
    if (firstNewline !== -1 && lastFence > firstNewline) {
      jsonStr = jsonStr.slice(firstNewline + 1, lastFence).trim();
    }
  }

  const parsed = JSON.parse(jsonStr) as ActionPlanResponse;

  // Validate essential fields
  if (!parsed.plan_id || !Array.isArray(parsed.steps)) {
    throw new Error('Invalid ActionPlanResponse: missing plan_id or steps');
  }

  return parsed;
}

/**
 * Send an Action Tree and user intent to Claude, get back an Action Plan.
 */
export async function generateActionPlan(
  intent: string,
  actionTree: ActionTreePayload,
  sessionContext?: ConversationMessage[]
): Promise<ActionPlanResponse> {
  const anthropic = getClient();
  const messages = buildMessages(intent, actionTree, sessionContext);

  logger.info(
    { url: actionTree.url, intent: intent.slice(0, 100) },
    'Generating action plan'
  );

  const response = await anthropic.messages.create({
    model: getModel(),
    max_tokens: getMaxTokens(),
    thinking: { type: 'enabled', budget_tokens: 10000 },
    system: SYSTEM_PROMPT,
    messages,
  });

  // Extract the text content from the response
  let responseText = '';
  for (const block of response.content) {
    if (block.type === 'text') {
      responseText += block.text;
    }
  }

  if (!responseText) {
    throw new Error('Empty response from Claude');
  }

  const plan = parseActionPlanResponse(responseText);

  logger.info(
    {
      plan_id: plan.plan_id,
      steps: plan.steps.length,
      confidence: plan.confidence,
      requires_hitl: plan.requires_hitl,
    },
    'Action plan generated'
  );

  return plan;
}

/**
 * Send a raw set of messages to Claude and get back the response content.
 * Used by the compaction manager and healing system.
 */
export async function sendRawMessages(
  messages: Array<{ role: 'user' | 'assistant'; content: string | ContentBlock[] }>,
  systemPrompt?: string,
  maxTokens?: number
): Promise<string> {
  const anthropic = getClient();

  const response = await anthropic.messages.create({
    model: getModel(),
    max_tokens: maxTokens ?? getMaxTokens(),
    thinking: { type: 'enabled', budget_tokens: 10000 },
    system: systemPrompt ?? SYSTEM_PROMPT,
    messages,
  });

  let text = '';
  for (const block of response.content) {
    if (block.type === 'text') {
      text += block.text;
    }
  }

  return text;
}
