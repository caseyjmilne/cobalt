import { getPattern } from '../elements/patterns';
import { useEffect } from 'react';
import { breakpointIndex, layoutModeAt } from '../document/responsive';
import { bucketFor } from '../document/styles';
import { useDocumentStore } from '../document/store';
import { useDragStore, type DragSession, type FramePreview } from '../editor/dragStore';
import { useEditorStore } from '../editor/editorStore';
import { useArtboards } from './ArtboardsContext';
import { useCanvasToIframe, type Point } from './coordinates';
import { computeDropTarget, type DropTarget } from './dropTarget';
import { getFrameDocument } from './frameRegistry';
import { useRectStore } from './rectStore';

/** Pointer travel (client px) before a press becomes a drag. */
const DRAG_THRESHOLD = 4;

/**
 * Runs a drag session started by the elements panel or an artboard overlay. Listens on the editor
 * window: the iframes ignore pointer events, so every move over an artboard arrives here, and
 * canvasToIframe converts it into the artboard's coordinates.
 */
export default function DragController() {
  const active = useDragStore((state) => state.session !== null);
  const canvasToIframe = useCanvasToIframe();
  const artboards = useArtboards();

  useEffect(() => {
    if (!active) return;

    const locate = (client: Point): DropTarget | null => {
      const session = useDragStore.getState().session!;
      const document = useDocumentStore.getState().document;

      for (const artboard of artboards) {
        const point = canvasToIframe(client, artboard.id);
        const frameDocument = getFrameDocument(artboard.id);
        const rects = useRectStore.getState().rects[artboard.id];
        if (!point || !frameDocument || !rects) continue;
        if (point.x < 0 || point.y < 0 || point.x > artboard.width || point.y > artboard.height) continue;

        return computeDropTarget(document, frameDocument, rects, artboard.id, point, session.source);
      }
      return null;
    };

    /** A move within the same freeform parent is previewed live instead of shown as a drop. */
    const livePreview = (session: DragSession, target: DropTarget | null): FramePreview | null => {
      if (session.source.kind !== 'move' || !target?.frame) return null;
      const node = useDocumentStore.getState().document.nodes[session.source.nodeId];
      return node?.parent === target.parentId ? { nodeId: node.id, breakpointId: target.breakpointId, ...target.frame } : null;
    };

    const onMove = (event: PointerEvent) => {
      const session = useDragStore.getState().session;
      if (!session) return;

      const client = { x: event.clientX, y: event.clientY };
      const moved = Math.hypot(client.x - session.startClient.x, client.y - session.startClient.y);
      if (!session.started && moved < DRAG_THRESHOLD) return;

      const target = locate(client);
      const preview = livePreview(session, target);
      useDragStore.getState().update({
        started: true,
        client,
        target: preview ? { ...target!, indicator: null } : target,
        preview,
      });
    };

    const onUp = () => {
      const session = useDragStore.getState().session;
      if (!session) return;
      if (session.started && session.target) commit(session, session.target);
      useDragStore.getState().end(session.started);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') useDragStore.getState().end(true);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('keydown', onKeyDown);
    document.body.classList.add('cobalt-is-dragging');

    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKeyDown);
      document.body.classList.remove('cobalt-is-dragging');
    };
  }, [active, artboards, canvasToIframe]);

  return null;
}

/** Applies the drop as a single document change. */
function commit(session: DragSession, target: DropTarget): void {
  const store = useDocumentStore.getState();
  const { source } = session;

  if (source.kind === 'insert') {
    const pattern = source.pattern ? getPattern(source.pattern) : undefined;
    const placement = { parentId: target.parentId, index: target.index, frame: target.frame };
    const id = pattern ? store.insertTree({ tree: pattern.content, ...placement }, pattern.title) : store.insertNode({ type: source.type, ...placement });
    if (id) useEditorStore.getState().setSelected(id);
    return;
  }

  const node = store.document.nodes[source.nodeId];
  if (!node) return;

  const parent = store.document.nodes[target.parentId];
  const index = Math.max(0, breakpointIndex(store.document, target.breakpointId));
  if (node.parent === target.parentId && layoutModeAt(store.document, parent, index) === 'freeform' && target.frame) {
    // Moved in the tablet artboard: a tablet override, which mobile inherits; desktop is the base.
    store.updateFrame(node.id, target.frame, bucketFor(store.document, target.breakpointId));
  } else {
    store.moveNode(node.id, target.parentId, target.index, target.frame ? { frame: target.frame } : undefined);
  }
  useEditorStore.getState().setSelected(node.id);
}
