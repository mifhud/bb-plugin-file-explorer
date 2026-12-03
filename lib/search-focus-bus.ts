/**
 * "Find a file" from the command palette has to reach an input that does not
 * exist yet: the action opens the panel, and the panel mounts after. Same
 * one-slot hand-off as `reveal-bus`, for the same reason.
 */
type FocusListener = () => void;

const listeners = new Set<FocusListener>();
let pending = false;

/**
 * "Find a file" lives in the Files tab. A request to focus it must also bring
 * that tab back, or the panel never mounts and the pending focus waits for a
 * tab switch the user did not ask for.
 */
const filesTabListeners = new Set<FocusListener>();
let filesTabPending = false;

export function requestFilesTab(): void {
  if (filesTabListeners.size === 0) {
    filesTabPending = true;
    return;
  }
  filesTabPending = false;
  for (const listener of Array.from(filesTabListeners)) listener();
}

export function subscribeFilesTab(listener: FocusListener): () => void {
  filesTabListeners.add(listener);
  if (filesTabPending) {
    filesTabPending = false;
    listener();
  }
  return () => {
    filesTabListeners.delete(listener);
  };
}

export function requestSearchFocus(): void {
  if (listeners.size === 0) {
    pending = true;
    return;
  }
  pending = false;
  for (const listener of Array.from(listeners)) listener();
}

export function subscribeSearchFocus(listener: FocusListener): () => void {
  listeners.add(listener);
  if (pending) {
    pending = false;
    listener();
  }
  return () => {
    listeners.delete(listener);
  };
}
