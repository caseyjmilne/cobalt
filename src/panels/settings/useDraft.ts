import { useEffect, useRef, useState } from 'react';

/** Pause after typing before a change is committed, so one burst of typing is one change. */
export const COMMIT_DELAY = 300;

/**
 * Local text for an input that commits to the store after a pause in typing, and on flush
 * (blur, Enter, unmount). The same value is never committed twice in a row.
 */
export function useDraft(value: string, commit: (value: string) => void) {
  const [draft, setDraft] = useState(value);
  const editing = useRef(false);
  // Bumped when typing ends, so the field shows what the store now holds (e.g. the inherited value
  // after it was cleared at a breakpoint).
  const [settled, setSettled] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastCommitted = useRef(value);
  const latest = useRef({ draft, commit });
  latest.current = { draft, commit };

  // Follow store changes (other inputs, selection changes) while the user is not typing here.
  useEffect(() => {
    if (!editing.current) {
      setDraft(value);
      lastCommitted.current = value;
    }
  }, [value, settled]);

  const send = (next: string) => {
    if (next === lastCommitted.current) return;
    lastCommitted.current = next;
    latest.current.commit(next);
  };

  const change = (next: string) => {
    editing.current = true;
    setDraft(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => send(next), COMMIT_DELAY);
  };

  const flush = () => {
    clearTimeout(timer.current);
    if (!editing.current) return;
    send(latest.current.draft);
    editing.current = false;
    setSettled((count) => count + 1);
  };

  // Commit a pending edit if the input goes away (e.g. the selection changes mid-typing).
  useEffect(() => () => flush(), []); // eslint-disable-line react-hooks/exhaustive-deps

  return { draft, change, flush };
}
