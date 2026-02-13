import pino from 'pino';
import type { ConversationMessage } from '../types/index.js';

const logger = pino({ name: 'compaction-manager' });

const DEFAULT_THRESHOLD = 80_000;

/**
 * Rough token count estimation.
 * ~4 characters per token for English text. This is a fast heuristic;
 * exact tokenization would require a tokenizer library.
 */
function estimateTokens(messages: ConversationMessage[]): number {
  let charCount = 0;
  for (const msg of messages) {
    if (typeof msg.content === 'string') {
      charCount += msg.content.length;
    } else {
      for (const block of msg.content) {
        if (block.type === 'text') {
          charCount += block.text.length;
        } else if (block.type === 'image') {
          // Base64 images are roughly 1 token per 3 bytes, but large
          // Estimate conservatively: ~1000 tokens per image
          charCount += 4000;
        }
      }
    }
  }
  return Math.ceil(charCount / 4);
}

/**
 * Checks if a message contains HITL decisions or payment confirmations
 * that must be preserved during compaction.
 */
function isPreservedMessage(msg: ConversationMessage): boolean {
  const content = typeof msg.content === 'string'
    ? msg.content
    : msg.content
        .filter((b): b is { type: 'text'; text: string } => b.type === 'text')
        .map((b) => b.text)
        .join(' ');

  const preservePatterns = [
    'hitl_decision',
    'payment_confirmation',
    'requires_hitl',
    'approved',
    'spt_reference',
    'HITL',
    'confirm',
  ];

  return preservePatterns.some((p) =>
    content.toLowerCase().includes(p.toLowerCase())
  );
}

export class CompactionManager {
  private readonly threshold: number;

  constructor() {
    this.threshold = parseInt(
      process.env.COMPACTION_THRESHOLD_TOKENS ?? DEFAULT_THRESHOLD.toString(),
      10
    );
  }

  /**
   * Estimate token count for the current conversation.
   */
  getTokenEstimate(messages: ConversationMessage[]): number {
    return estimateTokens(messages);
  }

  /**
   * Compact conversation history if token count exceeds threshold.
   * Preserves:
   * - Last 3 exchanges (6 messages: 3 user + 3 assistant)
   * - All HITL decisions and payment confirmations
   *
   * Compaction creates a summary of the older messages to reduce tokens
   * while retaining essential context.
   */
  async maybeCompact(
    messages: ConversationMessage[]
  ): Promise<ConversationMessage[]> {
    const tokenCount = estimateTokens(messages);

    if (tokenCount < this.threshold) {
      return messages;
    }

    logger.info(
      { tokenCount, threshold: this.threshold, messageCount: messages.length },
      'Compaction triggered'
    );

    const compacted = this.compact(messages);

    const newTokenCount = estimateTokens(compacted);
    logger.info(
      {
        originalTokens: tokenCount,
        compactedTokens: newTokenCount,
        originalMessages: messages.length,
        compactedMessages: compacted.length,
      },
      'Compaction complete'
    );

    return compacted;
  }

  /**
   * Perform the compaction: preserve last 3 exchanges and all HITL
   * decisions, summarize the rest.
   */
  private compact(messages: ConversationMessage[]): ConversationMessage[] {
    // Preserve the last 6 messages (3 exchanges)
    const preserveRecentCount = 6;
    const recentMessages = messages.slice(-preserveRecentCount);
    const olderMessages = messages.slice(0, -preserveRecentCount);

    if (olderMessages.length === 0) {
      return messages;
    }

    // Extract preserved (HITL/payment) messages from the older set
    const preservedOlder = olderMessages.filter(isPreservedMessage);

    // Create a summary of the non-preserved older messages
    const nonPreserved = olderMessages.filter((m) => !isPreservedMessage(m));
    const summaryParts: string[] = [];

    for (const msg of nonPreserved) {
      const text = typeof msg.content === 'string'
        ? msg.content
        : msg.content
            .filter((b): b is { type: 'text'; text: string } => b.type === 'text')
            .map((b) => b.text)
            .join(' ');

      // Take first 200 chars of each message for the summary
      if (text.length > 0) {
        summaryParts.push(`[${msg.role}]: ${text.slice(0, 200)}`);
      }
    }

    const result: ConversationMessage[] = [];

    // Add compacted summary as a system-style user message
    if (summaryParts.length > 0) {
      result.push({
        role: 'user',
        content: `[COMPACTED CONVERSATION HISTORY - ${nonPreserved.length} messages summarized]\n\n${summaryParts.join('\n\n')}`,
      });

      result.push({
        role: 'assistant',
        content: 'Understood. I have the context from the prior conversation. Continuing with the current task.',
      });
    }

    // Add preserved HITL/payment messages
    result.push(...preservedOlder);

    // Add recent messages
    result.push(...recentMessages);

    return result;
  }
}
