import { MUTATION_DEBOUNCE_MS } from '../shared/constants';

type MutationCallback = (mutations: MutationRecord[]) => void;

export function createDOMMutationObserver(onMutations: MutationCallback): () => void {
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingMutations: MutationRecord[] = [];
  let paused = false;

  const observer = new MutationObserver((mutations) => {
    if (paused) return;

    pendingMutations.push(...mutations);

    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
    }

    debounceTimer = setTimeout(() => {
      const batch = pendingMutations;
      pendingMutations = [];
      debounceTimer = null;

      if (batch.length > 0) {
        onMutations(batch);
      }
    }, MUTATION_DEBOUNCE_MS);
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'style', 'disabled', 'hidden', 'aria-hidden', 'value'],
  });

  // Pause on navigation
  const handleBeforeUnload = (): void => {
    paused = true;
  };
  window.addEventListener('beforeunload', handleBeforeUnload);

  // Cleanup function
  return () => {
    observer.disconnect();
    window.removeEventListener('beforeunload', handleBeforeUnload);
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
    }
  };
}
