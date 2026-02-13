import type { Request } from 'express';

// ============================================================================
// Enums
// ============================================================================

export type Tier = 'FREE' | 'PRO' | 'ENTERPRISE';

// ============================================================================
// Inter-Agent Contracts (Spec Section 3)
// ============================================================================

export interface ActionPlanResponse {
  plan_id: string;
  steps: ActionStep[];
  spt_reference?: string;
  requires_hitl: boolean;
  confidence: number;
  fallback_strategy: 'retry' | 'screenshot' | 'abort';
}

export interface ActionStep {
  step_id: string;
  action: 'click' | 'type' | 'select' | 'scroll' | 'wait' | 'screenshot' | 'navigate';
  target: SemanticSelector;
  value?: string;
  timeout_ms: number;
  on_failure: 'heal' | 'skip' | 'abort';
}

export interface SemanticSelector {
  primary: string;
  aria_label?: string;
  text_content?: string;
  visual_description?: string;
  bounding_box_hint?: BoundingBox;
}

export interface ActionTreePayload {
  url: string;
  title: string;
  timestamp: string;
  action_tree: ActionNode[];
  screenshot_b64?: string;
  viewport: { width: number; height: number };
}

export interface ActionNode {
  node_id: string;
  tag: string;
  role?: string;
  text?: string;
  attributes: Record<string, string>;
  children?: ActionNode[];
  bounding_box: BoundingBox;
  interactable: boolean;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

// ============================================================================
// Claude Integration (Spec Section 8)
// ============================================================================

export interface ClaudeRequest {
  model: 'claude-opus-4-6';
  max_tokens: number;
  thinking: { type: 'adaptive' };
  system: string;
  messages: ConversationMessage[];
}

export interface ConversationMessage {
  role: 'user' | 'assistant';
  content: string | ContentBlock[];
}

export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: 'image/png'; data: string } };

// ============================================================================
// Stripe ACP (Spec Section 9)
// ============================================================================

export interface CreateSPTRequest {
  amount: number;
  currency: string;
  merchant_url: string;
  payment_method_id: string;
}

export interface CreateSPTResponse {
  spt_id: string;
  brand: string;
  last4: string;
  expires_at: string;
}

export interface ConfirmPaymentRequest {
  spt_id: string;
  plan_id: string;
  hitl_approval_token: string;
}

// ============================================================================
// Self-Healing (Spec Section 10)
// ============================================================================

export interface HealRequest {
  screenshot_b64: string;
  failed_step: ActionStep;
  viewport: { width: number; height: number };
}

export interface HealResponse {
  action: 'execute' | 'abort';
  coordinates?: { x: number; y: number };
  new_text?: string;
  confidence?: number;
  reason?: string;
}

export interface VisualFingerprint {
  site_domain: string;
  page_type: 'checkout' | 'form' | 'portal' | 'general';
  element_fingerprints: ElementFingerprint[];
  last_updated: string;
  success_rate: number;
}

export interface ElementFingerprint {
  semantic_role: string;
  visual_features: {
    color_signature: string;
    relative_position: string;
    size_category: string;
    text_pattern: string;
  };
  historical_selectors: string[];
}

// ============================================================================
// HITL (Spec Section 11)
// ============================================================================

export interface HITLApprovalToken {
  plan_id: string;
  step_id: string;
  action_hash: string;
  approved_at: string;
  user_id: string;
  nonce: string;
  signature: string;
}

// ============================================================================
// Auth
// ============================================================================

export interface JWTPayload {
  sub: string;
  tier: Tier;
  stripe_customer_id: string | null;
  iat: number;
  exp: number;
  iss: 'odyx-relay';
  aud: 'odyx-extension';
  jti: string;
}

export interface AuthenticatedRequest extends Request {
  user?: JWTPayload;
  requestId?: string;
}

// ============================================================================
// API Request/Response Contracts
// ============================================================================

export interface IntentPlanRequest {
  intent: string;
  action_tree: ActionTreePayload;
  session_context?: ConversationMessage[];
}

export interface IntentHealRequest {
  screenshot_b64: string;
  failed_step: ActionStep;
  viewport: { width: number; height: number };
  plan_id: string;
}

export interface IntentConfirmRequest {
  plan_id: string;
  approval_token: HITLApprovalToken;
}

export interface UserProfile {
  id: string;
  email: string;
  tier: Tier;
  stripe_customer_id: string | null;
  created_at: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  cursor?: string;
  has_more: boolean;
}
