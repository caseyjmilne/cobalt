import type { Point } from './coordinates';
import type { Rect } from './rectStore';

export type Axis = 'vertical' | 'horizontal';

/** A line drawn between siblings, in iframe document px. */
export interface DropLine {
  axis: Axis;
  x: number;
  y: number;
  length: number;
}

/**
 * Insertion index and indicator line for a flow/flex/grid container.
 * `siblings` are the container's children rects in order, without the dragged node.
 */
export function flowDrop(siblings: Rect[], container: Rect, point: Point, axis: Axis): { index: number; line: DropLine } {
  const coordinate = axis === 'vertical' ? point.y : point.x;
  const index = siblings.filter((rect) =>
    axis === 'vertical' ? rect.y + rect.height / 2 < coordinate : rect.x + rect.width / 2 < coordinate,
  ).length;

  if (siblings.length === 0) {
    return {
      index: 0,
      line:
        axis === 'vertical'
          ? { axis, x: container.x, y: container.y, length: container.width }
          : { axis, x: container.x, y: container.y, length: container.height },
    };
  }

  const before = siblings[index];
  const after = siblings[index - 1];

  if (axis === 'vertical') {
    const y = before ? before.y : after.y + after.height;
    const anchor = before ?? after;
    return { index, line: { axis, x: anchor.x, y, length: anchor.width } };
  }

  const x = before ? before.x : after.x + after.width;
  const anchor = before ?? after;
  return { index, line: { axis, x, y: anchor.y, length: anchor.height } };
}

/**
 * Frame position inside a freeform container for a pointer at `point`, holding the node at `grabOffset`.
 * `container` is the parent's content box, which frame x/y are relative to.
 */
export function freeformDrop(container: Rect, point: Point, grabOffset: Point = { x: 0, y: 0 }): Point {
  return {
    x: Math.round(point.x - container.x - grabOffset.x),
    y: Math.round(point.y - container.y - grabOffset.y),
  };
}
