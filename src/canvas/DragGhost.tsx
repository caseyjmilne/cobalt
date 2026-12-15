import { useDragStore } from '../editor/dragStore';

/** Follows the pointer while an element is dragged in from the elements panel. */
export default function DragGhost() {
  const session = useDragStore((state) => state.session);
  if (!session?.started || session.source.kind !== 'insert') return null;

  return (
    <div className="cobalt-drag-ghost" style={{ left: session.client.x + 12, top: session.client.y + 12 }}>
      {session.source.label}
    </div>
  );
}
