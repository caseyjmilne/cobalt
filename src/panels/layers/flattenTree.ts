import type { Document, NodeId } from '../../document/types';

export interface LayerRowData {
  id: NodeId;
  depth: number;
}

/** The visible layer rows, depth-first in children order. The root is always expanded. */
export function flattenTree(document: Document, expandedIds: ReadonlySet<NodeId>): LayerRowData[] {
  const rows: LayerRowData[] = [];

  const visit = (id: NodeId, depth: number) => {
    const node = document.nodes[id];
    if (!node) return;
    rows.push({ id, depth });
    if (id === document.rootId || expandedIds.has(id)) {
      node.children.forEach((childId) => visit(childId, depth + 1));
    }
  };

  visit(document.rootId, 0);
  return rows;
}
