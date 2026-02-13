import React, { useState, useCallback, useEffect } from 'react';
import { ChatPanel } from './ChatPanel';
import { HITLModal } from './HITLModal';
import { StatusBar } from './StatusBar';
import type {
  ChatMessage,
  ExecutionState,
  ActionPlanResponse,
  ExtensionMessage,
  HITLApprovalToken,
  DiscoveredIntent,
  SessionIntent,
} from '../../shared/types';

/**
 * OdyxApp — Side panel UI.
 * Persists across page navigations because the side panel stays mounted.
 */
export function OdyxApp(): React.ReactElement {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'agent',
      content: "Hello! I'm Odyx. Tell me what you'd like to do on this page.",
      timestamp: new Date().toISOString(),
    },
  ]);

  const [execution, setExecution] = useState<ExecutionState>({
    plan_id: null,
    steps: [],
    current_step_index: 0,
    status: 'idle',
    heal_attempts: 0,
  });

  const [hitlPlan, setHitlPlan] = useState<ActionPlanResponse | null>(null);
  const [discoveredIntents, setDiscoveredIntents] = useState<DiscoveredIntent[]>([]);
  const [isScanning, setIsScanning] = useState(true);
  const [thoughtLog, setThoughtLog] = useState<string[]>([]);

  const addMessage = useCallback((role: ChatMessage['role'], content: string) => {
    setMessages((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        role,
        content,
        timestamp: new Date().toISOString(),
      },
    ]);
  }, []);

  // Listen for messages from the service worker
  useEffect(() => {
    const handler = (message: ExtensionMessage): void => {
      switch (message.type) {
        case 'ACTION_PLAN_RECEIVED': {
          const plan = message.payload as ActionPlanResponse;
          setHitlPlan(plan.requires_hitl ? plan : null);
          setExecution((prev) => ({
            ...prev,
            status: plan.requires_hitl ? 'awaiting_hitl' : 'executing',
            plan_id: plan.plan_id,
            steps: plan.steps,
          }));
          addMessage('agent', `Plan generated with ${plan.steps.length} steps (confidence: ${(plan.confidence * 100).toFixed(0)}%).`);
          break;
        }

        case 'EXECUTION_COMPLETE': {
          const payload = message.payload as { status: string; current_step: number; heal_attempts: number };
          setExecution((prev) => ({
            ...prev,
            status: payload.status as ExecutionState['status'],
            current_step_index: payload.current_step,
            heal_attempts: payload.heal_attempts,
          }));
          if (payload.status === 'complete') {
            addMessage('agent', 'All steps completed successfully!');
          } else if (payload.status === 'error') {
            addMessage('agent', 'An error occurred during execution. Please try again.');
          }
          break;
        }

        case 'PAGE_SCANNED': {
          const scanPayload = message.payload as {
            intents: DiscoveredIntent[];
            resumedSession?: SessionIntent;
          };
          setIsScanning(false);
          setDiscoveredIntents(scanPayload.intents);

          const thoughts: string[] = [];
          if (scanPayload.intents.length === 0) {
            thoughts.push('No recognizable form patterns detected.');
          } else {
            const formTypes = scanPayload.intents.map((i) => i.description).join(', ');
            thoughts.push(`Found ${scanPayload.intents.length} form${scanPayload.intents.length !== 1 ? 's' : ''}: ${formTypes}`);
            for (const intent of scanPayload.intents) {
              const fieldCount = intent.elements.filter((e) => e.interactable).length;
              if (fieldCount > 0) {
                thoughts.push(`Detected ${fieldCount} interactive field${fieldCount !== 1 ? 's' : ''} for ${intent.intent}`);
              }
            }
          }

          if (scanPayload.resumedSession) {
            thoughts.push(`Resuming your session from ${new URL(scanPayload.resumedSession.origin_url).hostname}...`);
            addMessage('system', `Session resumed: "${scanPayload.resumedSession.intent_text}"`);
          }

          setThoughtLog(thoughts);
          break;
        }

        case 'AGENT_MESSAGE': {
          const agentPayload = message.payload as { content: string; reasoning?: string };
          if (agentPayload.reasoning) {
            setThoughtLog((prev) => [...prev, agentPayload.reasoning!]);
          }
          if (agentPayload.content) {
            addMessage('agent', agentPayload.content);
          }
          break;
        }
      }
    };

    chrome.runtime.onMessage.addListener(handler);
    return () => chrome.runtime.onMessage.removeListener(handler);
  }, [addMessage]);

  // Reset scanning state when the user navigates to a new page
  useEffect(() => {
    const navHandler = (details: chrome.webNavigation.WebNavigationFramedCallbackDetails) => {
      if (details.frameId !== 0) return;
      setIsScanning(true);
      setDiscoveredIntents([]);
      setThoughtLog([]);
    };

    chrome.webNavigation.onCommitted.addListener(navHandler);
    return () => chrome.webNavigation.onCommitted.removeListener(navHandler);
  }, []);

  const handleSendMessage = useCallback((text: string) => {
    addMessage('user', text);
    setExecution((prev) => ({ ...prev, status: 'planning' }));
    chrome.runtime.sendMessage({
      type: 'SUBMIT_INTENT',
      payload: { intent: text },
    } as ExtensionMessage);
  }, [addMessage]);

  const handleHITLApprove = useCallback((token: HITLApprovalToken) => {
    setHitlPlan(null);
    setExecution((prev) => ({ ...prev, status: 'executing' }));
    addMessage('system', 'Action approved. Executing...');
    chrome.runtime.sendMessage({
      type: 'HITL_APPROVAL',
      payload: token,
    } as ExtensionMessage);
  }, [addMessage]);

  const handleHITLReject = useCallback(() => {
    setHitlPlan(null);
    setExecution((prev) => ({ ...prev, status: 'idle' }));
    addMessage('system', 'Action cancelled by user.');
    chrome.runtime.sendMessage({
      type: 'HITL_REJECTED',
    } as ExtensionMessage);
  }, [addMessage]);

  const handleGuidedExecute = useCallback((intent: DiscoveredIntent) => {
    setExecution((prev) => ({ ...prev, status: 'planning' }));
    addMessage('system', `Executing: ${intent.suggested_action}`);
    chrome.runtime.sendMessage({
      type: 'GUIDED_EXECUTE',
      payload: { intent },
    } as ExtensionMessage);
  }, [addMessage]);

  return (
    <div className="odyx-panel">
      <div className="odyx-header">
        <span className="odyx-logo">Odyx</span>
      </div>

      <StatusBar execution={execution} />
      <ChatPanel
        messages={messages}
        thoughtLog={thoughtLog}
        discoveredIntents={discoveredIntents}
        isScanning={isScanning}
        execution={execution}
        onSendMessage={handleSendMessage}
        onExecuteIntent={handleGuidedExecute}
      />

      {hitlPlan && (
        <HITLModal
          plan={hitlPlan}
          execution={execution}
          onApprove={handleHITLApprove}
          onReject={handleHITLReject}
        />
      )}
    </div>
  );
}
