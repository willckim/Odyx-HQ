import React from 'react';
import type { ExecutionState } from '../../shared/types';

interface StatusBarProps {
  execution: ExecutionState;
}

export function StatusBar({ execution }: StatusBarProps): React.ReactElement {
  const { status, steps, current_step_index, heal_attempts } = execution;

  if (status === 'idle') return <div className="odyx-status-bar" />;

  const statusText: Record<string, string> = {
    planning: 'Analyzing page...',
    executing: `Executing step ${current_step_index + 1} of ${steps.length}...`,
    awaiting_hitl: 'Waiting for your approval...',
    healing: `Self-healing (attempt ${heal_attempts})...`,
    complete: 'All steps complete!',
    error: 'An error occurred.',
  };

  return (
    <div className={`odyx-status-bar odyx-status-${status}`}>
      <div className="odyx-status-text">{statusText[status] ?? status}</div>

      {steps.length > 0 && (
        <div className="odyx-step-indicators">
          {steps.map((step, i) => {
            let stepState: 'done' | 'active' | 'pending' = 'pending';
            if (i < current_step_index) stepState = 'done';
            else if (i === current_step_index && status === 'executing') stepState = 'active';

            return (
              <span
                key={step.step_id}
                className={`odyx-step-dot odyx-step-${stepState}`}
                title={`Step ${i + 1}: ${step.action}`}
              >
                {stepState === 'done' ? '\u2713' : stepState === 'active' ? '\u25CF' : '\u00B7'}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
