import { act } from 'react';
import { createRoot } from 'react-dom/client';

/** Mounts a hook in a throwaway component (test helper). */
export function renderHook(hook: () => void): { unmount: () => void } {
  const container = document.createElement('div');
  const root = createRoot(container);
  function Probe() {
    hook();
    return null;
  }
  act(() => root.render(<Probe />));
  return { unmount: () => act(() => root.unmount()) };
}
