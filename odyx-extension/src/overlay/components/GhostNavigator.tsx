import React from 'react';
import type { DiscoveredIntent, PageIntent } from '../../shared/types';

interface GhostNavigatorProps {
  intents: DiscoveredIntent[];
  isScanning: boolean;
  thoughtLog: string[];
  onExecute: (intent: DiscoveredIntent) => void;
}

const INTENT_ICONS: Record<PageIntent, string> = {
  auth: '\uD83D\uDD12',
  payment: '\uD83D\uDCB3',
  search: '\uD83D\uDD0D',
  registration: '\uD83D\uDCDD',
  contact: '\u2709\uFE0F',
  checkout: '\uD83D\uDED2',
  navigation: '\uD83E\uDDED',
  data_entry: '\uD83D\uDCCB',
  unknown: '\u2753',
};

export function GhostNavigator({
  intents,
  isScanning,
  thoughtLog,
  onExecute,
}: GhostNavigatorProps): React.ReactElement | null {
  // Hide when nothing to show
  if (!isScanning && intents.length === 0 && thoughtLog.length === 0) {
    return null;
  }

  return (
    <div className="odyx-ghost-panel">
      {/* Scanning indicator */}
      {isScanning && (
        <div className="odyx-ghost-scanning">
          <div className="odyx-ghost-scan-bar" />
          <span className="odyx-ghost-scan-text">Scanning page...</span>
        </div>
      )}

      {/* Thought log */}
      {thoughtLog.length > 0 && (
        <div className="odyx-ghost-thoughts">
          {thoughtLog.map((thought, i) => (
            <div key={i} className="odyx-ghost-thought">
              {thought}
            </div>
          ))}
        </div>
      )}

      {/* Intent cards */}
      {intents.length > 0 && (
        <div className="odyx-ghost-intents">
          {intents.map((intent, i) => (
            <div key={i} className="odyx-ghost-intent-card">
              <div className="odyx-ghost-intent-header">
                <span className="odyx-ghost-intent-icon">
                  {INTENT_ICONS[intent.intent]}
                </span>
                <div className="odyx-ghost-intent-info">
                  <span className="odyx-ghost-intent-label">{intent.description}</span>
                  <span className="odyx-ghost-intent-confidence">
                    {(intent.confidence * 100).toFixed(0)}% confidence
                  </span>
                </div>
              </div>
              <button
                className="odyx-ghost-execute-btn"
                onClick={() => onExecute(intent)}
              >
                {intent.suggested_action}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
