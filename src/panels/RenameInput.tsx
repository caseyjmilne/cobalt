import { useRef, type KeyboardEvent } from 'react';
import { useDocumentStore } from '../document/store';
import type { NodeId } from '../document/types';

/** Enter saves, Escape cancels, blur saves. Empty input clears the name. */
export default function RenameInput({ id, initial, onDone }: { id: NodeId; initial: string; onDone: () => void }) {
  const done = useRef(false);

  const finish = (value: string | null) => {
    if (done.current) return;
    done.current = true;
    if (value !== null) useDocumentStore.getState().renameNode(id, value);
    onDone();
  };

  return (
    <input
      className="cobalt-layer__rename"
      defaultValue={initial}
      autoFocus
      aria-label="Layer name"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
        event.stopPropagation();
        if (event.key === 'Enter') finish(event.currentTarget.value);
        if (event.key === 'Escape') finish(null);
      }}
      onBlur={(event) => finish(event.currentTarget.value)}
    />
  );
}
