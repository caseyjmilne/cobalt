import { canContain, isSelfOrAncestor } from '../document/mutations';
import { breakpointIndex, layoutAt } from '../document/responsive';
import type { BreakpointId, Document, LayoutValues, NodeId } from '../document/types';
import type { DragSource } from '../editor/dragStore';
import type { Point } from './coordinates';
import { flowDrop, freeformDrop, type Axis, type DropLine } from './dropGeometry';
import type { NodeRect, NodeRects, Rect } from './rectStore';

export interface DropTarget {
  breakpointId: BreakpointId;
  parentId: NodeId;
  /** Position in the parent's children (without the dragged node). Undefined appends. */
  index?: number;
  /** Base frame position, when the parent is freeform. */
  frame?: Point;
  /** What to draw: the target container, and for flow parents a line where the node will go. */
  indicator: { container: Rect; line?: DropLine } | null;
}

export function draggedType(document: Document, source: DragSource): string | undefined {
  return source.kind === 'insert' ? source.type : document.nodes[source.nodeId]?.type;
}

/**
 * The deepest node under `point` that can hold the dragged type, skipping the dragged node and
 * its descendants. Falls back to the root.
 */
export function findDropContainer(
  document: Document,
  frameDocument: globalThis.Document,
  point: Point,
  type: string,
  draggedId?: NodeId,
): NodeId | null {
  const isDragged = (id: NodeId) => draggedId !== undefined && isSelfOrAncestor(document, draggedId, id);

  for (const element of frameDocument.elementsFromPoint(point.x, point.y)) {
    const id = element.closest<HTMLElement>('[data-co-id]')?.dataset.coId;
    if (!id || !document.nodes[id] || isDragged(id)) continue;

    for (let current: NodeId | null = id; current !== null; current = document.nodes[current].parent) {
      if (canContain(document, current, type, draggedId)) return current;
    }
  }

  return canContain(document, document.rootId, type, draggedId) ? document.rootId : null;
}

export function computeDropTarget(
  document: Document,
  frameDocument: globalThis.Document,
  rects: NodeRects,
  breakpointId: BreakpointId,
  point: Point,
  source: DragSource,
): DropTarget | null {
  const type = draggedType(document, source);
  if (!type) return null;

  const draggedId = source.kind === 'move' ? source.nodeId : undefined;
  const parentId = findDropContainer(document, frameDocument, point, type, draggedId);
  const container = parentId ? rects[parentId] : undefined;
  if (!parentId || !container) return null;

  const parent = document.nodes[parentId];
  // The parent's layout as this artboard shows it (it may be freeform on desktop only).
  const layout = layoutAt(document, parent, Math.max(0, breakpointIndex(document, breakpointId)));

  if ((layout.mode ?? 'flow') === 'freeform') {
    const grabOffset = source.kind === 'move' ? source.grabOffset : undefined;
    // Frame x/y are relative to the parent's content box (spec §6).
    return { breakpointId, parentId, frame: freeformDrop(container.content, point, grabOffset), indicator: { container } };
  }

  const siblings = parent.children
    .filter((id) => id !== draggedId)
    .map((id) => rects[id])
    .filter((rect): rect is NodeRect => rect !== undefined);

  const { index, line } = dropInFlow(siblings, container, point, layout);
  return { breakpointId, parentId, index, indicator: { container, line } };
}

/**
 * Where a drop goes among `siblings` (in document order) of a flow or flex parent: the index in
 * the children, and the line to draw. A reversed flex shows its children in the opposite order,
 * so the spot is found among them as shown.
 */
export function dropInFlow(siblings: Rect[], container: Rect, point: Point, layout: LayoutValues): { index: number; line: DropLine } {
  const reversed = layout.mode === 'flex' && (layout.direction === 'row-reverse' || layout.direction === 'column-reverse');
  const { index, line } = flowDrop(reversed ? [...siblings].reverse() : siblings, container, point, axisOf(layout));
  return { index: reversed ? siblings.length - index : index, line };
}

function axisOf(layout: LayoutValues): Axis {
  return layout.mode === 'flex' && (layout.direction === 'row' || layout.direction === 'row-reverse' || layout.direction === undefined)
    ? 'horizontal'
    : 'vertical';
}
