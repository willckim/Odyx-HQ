import type {
  ActionPlanResponse,
  ActionStep,
  ExtensionMessage,
  HealRequest,
  HealResponse,
} from '../shared/types';
import {
  MAX_HEAL_ATTEMPTS_PER_STEP,
  MAX_HEAL_ATTEMPTS_PER_PLAN,
} from '../shared/constants';
import type { RelayClient } from './relay-client';

interface StepResult {
  step_id: string;
  success: boolean;
  result?: unknown;
  error?: string;
}

export class ActionExecutor {
  private currentPlan: ActionPlanResponse | null = null;
  private currentStepIndex = 0;
  private currentTabId: number | null = null;
  private healAttemptsStep = 0;
  private healAttemptsPlan = 0;
  private pendingStepResolve: ((result: StepResult) => void) | null = null;
  private completeCallbacks: Array<() => void> = [];

  constructor(private relayClient: RelayClient) {}

  async execute(plan: ActionPlanResponse, tabId: number): Promise<void> {
    this.currentPlan = plan;
    this.currentStepIndex = 0;
    this.currentTabId = tabId;
    this.healAttemptsPlan = 0;

    this.broadcastStatus('executing');

    for (let i = 0; i < plan.steps.length; i++) {
      this.currentStepIndex = i;
      this.healAttemptsStep = 0;

      const step = plan.steps[i];
      const success = await this.executeStep(step);

      if (!success) {
        this.broadcastStatus('error');
        return;
      }
    }

    this.broadcastStatus('complete');
    this.currentPlan = null;
    for (const cb of this.completeCallbacks) cb();
  }

  handleStepResult(result: StepResult): void {
    if (this.pendingStepResolve) {
      this.pendingStepResolve(result);
      this.pendingStepResolve = null;
    }
  }

  handleHITLApproval(_payload: unknown): void {
    const plan = this.currentPlan;
    const tabId = this.currentTabId;
    if (!plan || tabId === null) return;
    this.execute(plan, tabId);
  }

  handleHITLRejection(): void {
    this.currentPlan = null;
    this.broadcastStatus('idle');
  }

  handleDOMChange(_payload: unknown): void {
    // During execution, DOM changes are expected. Only act if we're waiting for something.
  }

  onComplete(callback: () => void): void {
    this.completeCallbacks.push(callback);
  }

  private async executeStep(step: ActionStep): Promise<boolean> {
    // Send step to content script
    const result = await this.sendStepToContent(step);

    if (result.success) return true;

    // Handle failure
    switch (step.on_failure) {
      case 'skip':
        return true;

      case 'abort':
        return false;

      case 'heal':
        return this.attemptHealing(step);

      default:
        return false;
    }
  }

  private sendStepToContent(step: ActionStep): Promise<StepResult> {
    return new Promise((resolve) => {
      this.pendingStepResolve = resolve;

      const tabId = this.currentTabId;
      if (tabId === null) {
        resolve({ step_id: step.step_id, success: false, error: 'No active tab' });
        return;
      }

      const message: ExtensionMessage = {
        type: 'EXECUTE_STEP',
        payload: step,
      };

      chrome.tabs.sendMessage(tabId, message);

      // Timeout fallback
      setTimeout(() => {
        if (this.pendingStepResolve) {
          this.pendingStepResolve({
            step_id: step.step_id,
            success: false,
            error: 'Step execution timed out',
          });
          this.pendingStepResolve = null;
        }
      }, step.timeout_ms || 10_000);
    });
  }

  private async attemptHealing(step: ActionStep): Promise<boolean> {
    if (this.healAttemptsStep >= MAX_HEAL_ATTEMPTS_PER_STEP) return false;
    if (this.healAttemptsPlan >= MAX_HEAL_ATTEMPTS_PER_PLAN) return false;

    this.healAttemptsStep++;
    this.healAttemptsPlan++;
    this.broadcastStatus('healing');

    try {
      // Capture screenshot
      const screenshotBase64 = await this.captureScreenshot();
      if (!screenshotBase64) return false;

      // Request healing from relay
      const healRequest: HealRequest = {
        screenshot_b64: screenshotBase64,
        failed_step: step,
        viewport: {
          width: screen.width,
          height: screen.height,
        },
        attempt_number: this.healAttemptsStep,
        plan_id: this.currentPlan?.plan_id ?? '',
      };

      const healResponse: HealResponse = await this.relayClient.requestHealing(healRequest);

      if (healResponse.action === 'abort') return false;

      if (healResponse.coordinates) {
        // Create a healed step with updated target
        const healedStep: ActionStep = {
          ...step,
          target: {
            ...step.target,
            bounding_box_hint: {
              x: healResponse.coordinates.x,
              y: healResponse.coordinates.y,
              width: 1,
              height: 1,
            },
            ...(healResponse.new_text ? { text_content: healResponse.new_text } : {}),
          },
        };

        const result = await this.sendStepToContent(healedStep);
        return result.success;
      }

      return false;
    } catch {
      return false;
    }
  }

  private captureScreenshot(): Promise<string | null> {
    return new Promise((resolve) => {
      const tabId = this.currentTabId;
      if (tabId === null) {
        resolve(null);
        return;
      }

      chrome.tabs.captureVisibleTab(
        chrome.windows.WINDOW_ID_CURRENT,
        { format: 'png' },
        (dataUrl) => {
          if (chrome.runtime.lastError || !dataUrl) {
            resolve(null);
            return;
          }
          resolve(dataUrl.replace(/^data:image\/png;base64,/, ''));
        }
      );
    });
  }

  private broadcastStatus(status: string): void {
    const tabId = this.currentTabId;
    if (tabId === null) return;

    const message: ExtensionMessage = {
      type: 'EXECUTION_COMPLETE',
      payload: {
        status,
        plan_id: this.currentPlan?.plan_id,
        current_step: this.currentStepIndex,
        total_steps: this.currentPlan?.steps.length ?? 0,
        heal_attempts: this.healAttemptsPlan,
      },
    };

    chrome.tabs.sendMessage(tabId, message);
  }
}
