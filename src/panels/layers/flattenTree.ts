import type { Document, NodeId } from '../../document/types';

export interface LayerRowData {
  id: NodeId;
  depth: number;
}

/**
 * The visible layer rows, depth-first in children order. The root (the page itself) has no row:
 * its children are the top level, at depth 0.
 */
export function flattenTree(document: Document, expandedIds: ReadonlySet<NodeId>): LayerRowData[] {
  const rows: LayerRowData[] = [];

  const visit = (id: NodeId, depth: number) => {
    const node = document.nodes[id];
    if (!node) return;
    rows.push({ id, depth });
    if (expandedIds.has(id)) {
      node.children.forEach((childId) => visit(childId, depth + 1));
    }
  };

  document.nodes[document.rootId]?.children.forEach((childId) => visit(childId, 0));
  return rows;
}
