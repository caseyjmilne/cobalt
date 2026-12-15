import { canContain } from '../document/mutations';
import type { Document, NodeId } from '../document/types';

export interface InsertTarget {
  parentId: NodeId;
  index?: number;
}

/**
 * Where a new `type` node goes for the current selection: inside the selected node if it accepts
 * the type, otherwise right after it in its parent. With nothing selected, at the end of the root.
 */
export function resolveInsertTarget(document: Document, selectedId: NodeId | null, type: string): InsertTarget | null {
  const selected = (selectedId && document.nodes[selectedId]) || document.nodes[document.rootId];

  if (canContain(document, selected.id, type)) {
    return { parentId: selected.id };
  }

  const parent = selected.parent ? document.nodes[selected.parent] : undefined;
  if (parent && canContain(document, parent.id, type)) {
    return { parentId: parent.id, index: parent.children.indexOf(selected.id) + 1 };
  }

  return null;
}
