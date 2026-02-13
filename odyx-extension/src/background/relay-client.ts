import { RELAY_URL, WS_URL, API, EXTENSION_VERSION } from '../shared/constants';
import type {
  ActionPlanResponse,
  ActionTreePayload,
  HealRequest,
  HealResponse,
  HITLApprovalToken,
} from '../shared/types';
import type { AuthManager } from './auth-manager';

export class RelayClient {
  private ws: WebSocket | null = null;
  private reconnectAttempts = 0;
  private readonly maxReconnectAttempts = 5;
  private readonly reconnectDelayBase = 1000;
  private messageHandlers = new Map<string, (data: unknown) => void>();

  constructor(private authManager: AuthManager) {}

  // ─── REST Methods ───

  async submitIntent(intent: string, actionTree: ActionTreePayload): Promise<ActionPlanResponse> {
    const response = await this.post(API.INTENT_PLAN, {
      intent,
      action_tree: actionTree,
    });

    return response as ActionPlanResponse;
  }

  async requestHealing(request: HealRequest): Promise<HealResponse> {
    const response = await this.post(API.INTENT_HEAL, request);
    return response as HealResponse;
  }

  async confirmAction(planId: string, approvalToken: HITLApprovalToken): Promise<void> {
    await this.post(API.INTENT_CONFIRM, {
      plan_id: planId,
      approval_token: approvalToken,
    });
  }

  async createSPT(params: {
    amount: number;
    currency: string;
    merchant_url: string;
    payment_method_id: string;
  }): Promise<{ spt_id: string; brand: string; last4: string; expires_at: string }> {
    const response = await this.post(API.PAYMENT_CREATE_SPT, params);
    return response as { spt_id: string; brand: string; last4: string; expires_at: string };
  }

  // ─── WebSocket Connection ───

  async connect(): Promise<void> {
    const token = await this.authManager.getAccessToken();
    if (!token) {
      throw new Error('Not authenticated');
    }

    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(`${WS_URL}?token=${encodeURIComponent(token)}`);

      this.ws.onopen = () => {
        this.reconnectAttempts = 0;
        resolve();
      };

      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data as string) as { type: string; payload: unknown };
          const handler = this.messageHandlers.get(data.type);
          if (handler) {
            handler(data.payload);
          }
        } catch {
          // Ignore malformed messages
        }
      };

      this.ws.onclose = () => {
        this.attemptReconnect();
      };

      this.ws.onerror = (err) => {
        reject(err);
      };
    });
  }

  disconnect(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  onMessage(type: string, handler: (data: unknown) => void): void {
    this.messageHandlers.set(type, handler);
  }

  send(type: string, payload: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, payload }));
    }
  }

  // ─── Internal ───

  private async post(path: string, body: unknown): Promise<unknown> {
    const token = await this.authManager.getAccessToken();

    const response = await fetch(`${RELAY_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        'X-Odyx-Client-Version': EXTENSION_VERSION,
        'X-Odyx-Request-ID': crypto.randomUUID(),
      },
      body: JSON.stringify(body),
    });

    if (response.status === 401) {
      // Try to refresh token
      const refreshed = await this.authManager.refreshToken();
      if (refreshed) {
        return this.post(path, body);
      }
      throw new Error('Authentication expired. Please log in again.');
    }

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Relay error ${response.status}: ${errorBody}`);
    }

    return response.json();
  }

  private attemptReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      return;
    }

    this.reconnectAttempts++;
    const delay = this.reconnectDelayBase * Math.pow(2, this.reconnectAttempts - 1);

    setTimeout(() => {
      this.connect().catch(() => {
        // Reconnect will be retried via onclose
      });
    }, delay);
  }
}
