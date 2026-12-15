import type { NodeId } from '../document/types';
import type { Point } from './coordinates';

/** The id of the innermost node under a point in the iframe's viewport coordinates. */
export function nodeIdAtPoint(frameDocument: Document, point: Point): NodeId | null {
  const element = frameDocument.elementFromPoint(point.x, point.y);
  const node = element?.closest<HTMLElement>('[data-pb-id]');
  return node?.dataset.pbId ?? null;
}
