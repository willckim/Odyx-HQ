// ─── Inter-Agent Contracts (Spec Section 3) ───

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

export interface HITLApprovalToken {
  plan_id: string;
  step_id: string;
  action_hash: string;
  approved_at: string;
  user_id: string;
  nonce: string;
  signature: string;
}

// ─── Healing Interfaces (Spec Section 10) ───

export interface HealRequest {
  screenshot_b64: string;
  failed_step: ActionStep;
  viewport: { width: number; height: number };
  attempt_number: number;
  plan_id: string;
}

export interface HealResponse {
  action: 'execute' | 'abort';
  coordinates?: { x: number; y: number };
  new_text?: string;
  confidence?: number;
  reason?: string;
}

// ─── Semantic Intent Classification (Section 3.1) ───

export type PageIntent =
  | 'auth'
  | 'payment'
  | 'search'
  | 'registration'
  | 'contact'
  | 'checkout'
  | 'navigation'
  | 'data_entry'
  | 'unknown';

export interface DiscoveredIntent {
  intent: PageIntent;
  confidence: number;
  elements: ActionNode[];
  description: string;
  suggested_action: string;
}

export interface SessionIntent {
  intent_text: string;
  plan_id: string | null;
  origin_url: string;
  current_url: string;
  started_at: string;
  step_index: number;
}

// ─── Internal Message Types ───

export type MessageType =
  | 'ACTIVATE_OVERLAY'
  | 'DEACTIVATE_OVERLAY'
  | 'ACTION_TREE_READY'
  | 'EXECUTE_STEP'
  | 'STEP_RESULT'
  | 'CAPTURE_SCREENSHOT'
  | 'SCREENSHOT_RESULT'
  | 'SUBMIT_INTENT'
  | 'ACTION_PLAN_RECEIVED'
  | 'HITL_APPROVAL'
  | 'HITL_REJECTED'
  | 'HEAL_REQUEST'
  | 'HEAL_RESPONSE'
  | 'DOM_CHANGED'
  | 'EXECUTION_COMPLETE'
  | 'AUTH_STATUS'
  | 'REQUEST_AUTH_STATUS'
  | 'PING'
  | 'PAGE_SCANNED'
  | 'GUIDED_EXECUTE'
  | 'SESSION_RESTORED'
  | 'AGENT_MESSAGE';

export interface ExtensionMessage {
  type: MessageType;
  payload?: unknown;
  tabId?: number;
}

// ─── Overlay State ───

export interface ChatMessage {
  id: string;
  role: 'user' | 'agent' | 'system';
  content: string;
  timestamp: string;
}

export interface ExecutionState {
  plan_id: string | null;
  steps: ActionStep[];
  current_step_index: number;
  status: 'idle' | 'planning' | 'executing' | 'awaiting_hitl' | 'healing' | 'complete' | 'error';
  heal_attempts: number;
  error?: string;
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
