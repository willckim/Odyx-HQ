import React, { useState, useRef, useEffect } from 'react';
import type { ChatMessage, DiscoveredIntent, ExecutionState, PageIntent } from '../../shared/types';

// ─── Props ───

interface ChatPanelProps {
  messages: ChatMessage[];
  thoughtLog: string[];
  discoveredIntents: DiscoveredIntent[];
  isScanning: boolean;
  execution: ExecutionState;
  onSendMessage: (text: string) => void;
  onExecuteIntent: (intent: DiscoveredIntent) => void;
}

// ─── Intent icon map ───

const INTENT_ICONS: Record<PageIntent, string> = {
  auth: '\uD83D\uDD12',       // lock
  payment: '\uD83D\uDCB3',    // credit card
  search: '\uD83D\uDD0D',     // magnifying glass
  registration: '\uD83D\uDCDD', // memo
  contact: '\u2709\uFE0F',    // envelope
  checkout: '\uD83D\uDED2',   // shopping cart
  navigation: '\uD83E\uDDED', // compass
  data_entry: '\uD83D\uDCCB', // clipboard
  unknown: '\u2753',           // question mark
};

// ─── Component ───

export function ChatPanel({
  messages,
  thoughtLog,
  discoveredIntents,
  isScanning,
  execution,
  onSendMessage,
  onExecuteIntent,
}: ChatPanelProps): React.ReactElement {
  const [input, setInput] = useState('');
  const feedEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Auto-scroll on any feed change
  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, thoughtLog, discoveredIntents, isScanning]);

  // Focus input on mount
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setInput('');
  };

  const isAgentBusy = execution.status === 'planning' || execution.status === 'executing' || execution.status === 'healing';

  return (
    <div className="odyx-chat">
      <div className="odyx-messages">

        {/* ── Scanning indicator (top of feed) ── */}
        {isScanning && (
          <div className="odyx-feed-scan">
            <div className="odyx-feed-scan-bar" />
            <span className="odyx-feed-scan-text">Scanning page structure...</span>
          </div>
        )}

        {/* ── Thought log entries ── */}
        {thoughtLog.map((thought, i) => (
          <div key={`thought-${i}`} className="odyx-feed-thought">
            <span className="odyx-feed-thought-dot" />
            <span className="odyx-feed-thought-text">{thought}</span>
          </div>
        ))}

        {/* ── Discovered intent cards ── */}
        {discoveredIntents.length > 0 && (
          <div className="odyx-feed-intents">
            <div className="odyx-feed-intents-label">Detected on this page:</div>
            {discoveredIntents.map((intent, i) => (
              <div key={`intent-${i}`} className="odyx-feed-intent-card">
                <div className="odyx-feed-intent-row">
                  <span className="odyx-feed-intent-icon">{INTENT_ICONS[intent.intent]}</span>
                  <div className="odyx-feed-intent-body">
                    <span className="odyx-feed-intent-name">{intent.description}</span>
                    <span className="odyx-feed-intent-conf">
                      {(intent.confidence * 100).toFixed(0)}% confidence
                    </span>
                  </div>
                </div>
                <button
                  className="odyx-feed-intent-btn"
                  onClick={() => onExecuteIntent(intent)}
                  disabled={isAgentBusy}
                >
                  {intent.suggested_action}
                </button>
              </div>
            ))}
          </div>
        )}

        {/* ── Chat messages ── */}
        {messages.map((msg) => (
          <div key={msg.id} className={`odyx-message odyx-message-${msg.role}`}>
            <div className="odyx-message-role">
              {msg.role === 'user' ? 'You' : msg.role === 'agent' ? 'Odyx' : 'System'}
            </div>
            <div className="odyx-message-content">{msg.content}</div>
          </div>
        ))}

        {/* ── Typing indicator when agent is working ── */}
        {isAgentBusy && (
          <div className="odyx-message odyx-message-agent">
            <div className="odyx-message-role">Odyx</div>
            <div className="odyx-message-content odyx-typing-indicator">
              <span /><span /><span />
            </div>
          </div>
        )}

        <div ref={feedEndRef} />
      </div>

      {/* ── Input ── */}
      <form className="odyx-input-form" onSubmit={handleSubmit}>
        <input
          ref={inputRef}
          type="text"
          className="odyx-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={isAgentBusy ? 'Odyx is working...' : 'Tell Odyx what to do...'}
          disabled={isAgentBusy}
          aria-label="Intent input"
        />
        <button
          type="submit"
          className="odyx-send-btn"
          disabled={!input.trim() || isAgentBusy}
        >
          Send
        </button>
      </form>
    </div>
  );
}
