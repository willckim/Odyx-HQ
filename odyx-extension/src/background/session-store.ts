import type { SessionIntent } from '../shared/types';

const SESSION_KEY = 'odyx_active_session';

/** Persist the user's active intent across page navigations. */
export async function saveSession(intent: SessionIntent): Promise<void> {
  await chrome.storage.session.set({ [SESSION_KEY]: intent });
}

/** Load the currently active session intent, if any. */
export async function loadSession(): Promise<SessionIntent | null> {
  const result = await chrome.storage.session.get(SESSION_KEY);
  return (result[SESSION_KEY] as SessionIntent) ?? null;
}

/** Clear the active session on completion or cancel. */
export async function clearSession(): Promise<void> {
  await chrome.storage.session.remove(SESSION_KEY);
}
