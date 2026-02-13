import React, { useMemo } from 'react';
import type {
  ActionPlanResponse,
  ExecutionState,
  HITLApprovalToken,
} from '../../shared/types';

interface HITLModalProps {
  plan: ActionPlanResponse;
  execution: ExecutionState;
  onApprove: (token: HITLApprovalToken) => void;
  onReject: () => void;
}

export function HITLModal({ plan, execution, onApprove, onReject }: HITLModalProps): React.ReactElement {
  const summary = useMemo(() => {
    const paymentStep = plan.steps.find(
      (s) => s.action === 'click' && s.target.text_content?.toLowerCase().includes('pay')
    );
    return {
      action: paymentStep?.target.text_content ?? 'Execute action plan',
      amount: paymentStep?.value ?? null,
    };
  }, [plan]);

  const handleApprove = async (): Promise<void> => {
    // Build the action hash from visible plan details
    const actionDetails = JSON.stringify({
      plan_id: plan.plan_id,
      steps: plan.steps.map((s) => s.step_id),
      confidence: plan.confidence,
    });

    const encoder = new TextEncoder();
    const data = encoder.encode(actionDetails);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const actionHash = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');

    const token: HITLApprovalToken = {
      plan_id: plan.plan_id,
      step_id: plan.steps[execution.current_step_index]?.step_id ?? '',
      action_hash: actionHash,
      approved_at: new Date().toISOString(),
      user_id: '', // Filled by service worker from JWT
      nonce: crypto.randomUUID(),
      signature: '', // Signed server-side with session key
    };

    onApprove(token);
  };

  return (
    <div className="odyx-hitl-overlay">
      <div className="odyx-hitl-modal">
        <div className="odyx-hitl-header">
          <span className="odyx-hitl-icon">!</span>
          <span>Odyx Needs Your Approval</span>
        </div>

        <div className="odyx-hitl-body">
          <div className="odyx-hitl-detail">
            <span className="odyx-hitl-label">Action:</span>
            <span>{summary.action}</span>
          </div>

          {summary.amount && (
            <div className="odyx-hitl-detail">
              <span className="odyx-hitl-label">Amount:</span>
              <span>{summary.amount}</span>
            </div>
          )}

          {plan.spt_reference && (
            <div className="odyx-hitl-detail">
              <span className="odyx-hitl-label">Payment:</span>
              <span>Secured by Stripe ACP</span>
            </div>
          )}

          <div className="odyx-hitl-detail">
            <span className="odyx-hitl-label">Confidence:</span>
            <span>{(plan.confidence * 100).toFixed(0)}%</span>
          </div>

          <div className="odyx-hitl-steps">
            {plan.steps.map((step, i) => {
              const status =
                i < execution.current_step_index
                  ? 'done'
                  : i === execution.current_step_index
                    ? 'current'
                    : 'pending';

              return (
                <div key={step.step_id} className={`odyx-hitl-step odyx-hitl-step-${status}`}>
                  <span className="odyx-hitl-step-icon">
                    {status === 'done' ? '\u2713' : status === 'current' ? '\u25CB' : '\u00B7'}
                  </span>
                  <span>
                    Step {i + 1}: {step.action} {step.target.text_content ?? step.target.primary}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="odyx-hitl-footer">
          <button className="odyx-btn odyx-btn-cancel" onClick={onReject}>
            Cancel
          </button>
          <button className="odyx-btn odyx-btn-approve" onClick={handleApprove}>
            Approve
          </button>
        </div>

        <div className="odyx-hitl-security">
          Payment secured by Stripe ACP
        </div>
      </div>
    </div>
  );
}
