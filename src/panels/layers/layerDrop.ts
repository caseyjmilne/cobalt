import { canContain, isContainer, isSelfOrAncestor } from '../../document/mutations';
import type { Document, NodeId } from '../../document/types';
import type { LayerDropZone } from '../../editor/layersStore';

/**
 * Which part of a row the pointer is over, from its vertical position in the row (0 top, 1 bottom).
 * Containers get a middle "inside" band; other rows split in half.
 */
export function zoneAt(fraction: number, container: boolean): LayerDropZone {
  if (!container) return fraction < 0.5 ? 'above' : 'below';
  if (fraction < 0.25) return 'above';
  if (fraction > 0.75) return 'below';
  return 'inside';
}

/**
 * Where dropping `draggedId` on `targetId`'s zone puts it, as moveNode arguments.
 * Null when the drop is not allowed: the root, into itself or a descendant, or a parent whose
 * allowedChildren reject the type. The index is counted without the dragged node, like moveNode.
 */
export function resolveLayerDrop(
  document: Document,
  draggedId: NodeId,
  targetId: NodeId,
  zone: LayerDropZone,
): { parentId: NodeId; index?: number } | null {
  const dragged = document.nodes[draggedId];
  const target = document.nodes[targetId];
  if (!dragged || !target || draggedId === document.rootId) return null;
  if (isSelfOrAncestor(document, draggedId, targetId)) return null;

  if (zone === 'inside') {
    return isContainer(target) && canContain(document, targetId, dragged.type, draggedId) ? { parentId: targetId } : null;
  }

  const parentId = target.parent;
  if (parentId === null || !canContain(document, parentId, dragged.type, draggedId)) return null;

  const siblings = document.nodes[parentId].children.filter((id) => id !== draggedId);
  const position = siblings.indexOf(targetId);
  return { parentId, index: zone === 'above' ? position : position + 1 };
}
