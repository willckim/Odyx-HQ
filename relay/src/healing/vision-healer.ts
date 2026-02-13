import Anthropic from '@anthropic-ai/sdk';
import pino from 'pino';
import type { ActionStep, HealRequest, HealResponse } from '../types/index.js';

const logger = pino({ name: 'vision-healer' });

let client: Anthropic | null = null;

function getClient(): Anthropic {
  if (client) return client;
  client = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY,
  });
  return client;
}

function buildHealingPrompt(
  failedStep: ActionStep,
  viewport: { width: number; height: number }
): string {
  const target = failedStep.target;
  return `You are analyzing a screenshot of a web page. The user is trying to complete a checkout/payment flow. The previous step expected to find an element described as:

  Description: "${target.visual_description ?? 'N/A'}"
  Expected text: "${target.text_content ?? 'N/A'}"
  Expected location: approximately (${target.bounding_box_hint?.x ?? 'unknown'}, ${target.bounding_box_hint?.y ?? 'unknown'}) in a ${viewport.width}x${viewport.height} viewport
  Action needed: ${failedStep.action}

Identify the most likely matching element in the screenshot.
Return a JSON object with:
- x: center x coordinate of the element
- y: center y coordinate of the element
- confidence: 0.0 to 1.0
- element_text: the actual text on the element
- reasoning: brief explanation

If confidence < 0.7, set action to "abort" and explain why.`;
}

interface HealingResult {
  x: number;
  y: number;
  confidence: number;
  element_text: string;
  reasoning: string;
}

function parseHealingResponse(responseText: string): HealingResult {
  let jsonStr = responseText.trim();
  if (jsonStr.startsWith('```')) {
    const firstNewline = jsonStr.indexOf('\n');
    const lastFence = jsonStr.lastIndexOf('```');
    if (firstNewline !== -1 && lastFence > firstNewline) {
      jsonStr = jsonStr.slice(firstNewline + 1, lastFence).trim();
    }
  }
  return JSON.parse(jsonStr) as HealingResult;
}

export class VisionHealer {
  private readonly MAX_ATTEMPTS = 3;
  private readonly MIN_CONFIDENCE = 0.7;

  async heal(request: HealRequest): Promise<HealResponse> {
    const { screenshot_b64, failed_step, viewport } = request;

    logger.info(
      {
        step_id: failed_step.step_id,
        action: failed_step.action,
        target: failed_step.target.primary,
      },
      'Starting vision healing'
    );

    const anthropic = getClient();

    const response = await anthropic.messages.create({
      model: process.env.CLAUDE_MODEL ?? 'claude-opus-4-6',
      max_tokens: 1024,
      thinking: { type: 'enabled', budget_tokens: 5000 },
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: 'image/png',
                data: screenshot_b64,
              },
            },
            {
              type: 'text',
              text: buildHealingPrompt(failed_step, viewport),
            },
          ],
        },
      ],
    });

    // Extract text from response
    let responseText = '';
    for (const block of response.content) {
      if (block.type === 'text') {
        responseText += block.text;
      }
    }

    if (!responseText) {
      logger.warn('Empty response from healing vision');
      return { action: 'abort', reason: 'Empty response from vision analysis' };
    }

    try {
      const result = parseHealingResponse(responseText);

      logger.info(
        {
          confidence: result.confidence,
          x: result.x,
          y: result.y,
          element_text: result.element_text,
        },
        'Healing result'
      );

      if (result.confidence < this.MIN_CONFIDENCE) {
        return {
          action: 'abort',
          reason: result.reasoning,
          confidence: result.confidence,
        };
      }

      return {
        action: 'execute',
        coordinates: { x: result.x, y: result.y },
        new_text: result.element_text,
        confidence: result.confidence,
      };
    } catch (err) {
      logger.error({ err, responseText: responseText.slice(0, 500) }, 'Failed to parse healing response');
      return {
        action: 'abort',
        reason: 'Failed to parse vision analysis response',
      };
    }
  }

  get maxAttempts(): number {
    return this.MAX_ATTEMPTS;
  }

  get minConfidence(): number {
    return this.MIN_CONFIDENCE;
  }
}
