import { create } from 'zustand';
import type { Document, NodeId } from '../document/types';

export type LayerDropZone = 'above' | 'below' | 'inside';

export interface LayerDrag {
  draggedId: NodeId;
  /** Pointer position where the press started (client px). */
  start: { x: number; y: number };
  started: boolean;
  /** The row under the pointer and where on it; null when the drop would be invalid. */
  target: { id: NodeId; zone: LayerDropZone } | null;
}

interface LayersState {
  /** UI-only: which layer rows are expanded. Not part of the document. */
  expandedIds: Set<NodeId>;
  initialized: boolean;
  drag: LayerDrag | null;
  suppressClick: boolean;
  /** Expands every node shallower than `depth` (root is depth 0). Runs once. */
  initialize: (document: Document, depth?: number) => void;
  /** Expansion for a newly loaded document: like initialize, but always runs. */
  reinitialize: (document: Document) => void;
  toggle: (id: NodeId) => void;
  expand: (ids: NodeId[]) => void;
  startDrag: (draggedId: NodeId, start: { x: number; y: number }) => void;
  updateDrag: (changes: Partial<LayerDrag>) => void;
  endDrag: () => void;
  reset: () => void;
}

export const DEFAULT_EXPANDED_DEPTH = 2;

export const useLayersStore = create<LayersState>()((set, get) => ({
  expandedIds: new Set(),
  initialized: false,
  drag: null,
  suppressClick: false,

  initialize: (document, depth = DEFAULT_EXPANDED_DEPTH) => {
    if (get().initialized) return;

    const expandedIds = new Set<NodeId>();
    const visit = (id: NodeId, level: number) => {
      const node = document.nodes[id];
      if (!node || level >= depth) return;
      expandedIds.add(id);
      node.children.forEach((childId) => visit(childId, level + 1));
    };
    visit(document.rootId, 0);

    set({ expandedIds, initialized: true });
  },

  reinitialize: (document) => {
    set({ initialized: false });
    get().initialize(document);
  },

  toggle: (id) =>
    set((state) => {
      const expandedIds = new Set(state.expandedIds);
      if (expandedIds.has(id)) expandedIds.delete(id);
      else expandedIds.add(id);
      return { expandedIds };
    }),

  expand: (ids) =>
    set((state) => {
      if (ids.every((id) => state.expandedIds.has(id))) return state;
      return { expandedIds: new Set([...state.expandedIds, ...ids]) };
    }),

  startDrag: (draggedId, start) => set({ drag: { draggedId, start, started: false, target: null } }),
  updateDrag: (changes) => set((state) => (state.drag ? { drag: { ...state.drag, ...changes } } : state)),
  endDrag: () => {
    const dragged = get().drag?.started ?? false;
    set({ drag: null, suppressClick: dragged });
    if (dragged) setTimeout(() => set({ suppressClick: false }), 0);
  },

  reset: () => set({ expandedIds: new Set(), initialized: false, drag: null, suppressClick: false }),
}));

/** Ids of a node's ancestors, nearest first. */
export function ancestorsOf(document: Document, id: NodeId): NodeId[] {
  const ancestors: NodeId[] = [];
  for (let current = document.nodes[id]?.parent ?? null; current !== null; current = document.nodes[current]?.parent ?? null) {
    ancestors.push(current);
  }
  return ancestors;
}
