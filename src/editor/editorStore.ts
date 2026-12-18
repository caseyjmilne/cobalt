import { create } from 'zustand';
import { useDocumentStore } from '../document/store';
import type { EditState, StyleTargetId } from '../document/styles';
import type { BreakpointId, NodeId } from '../document/types';

interface EditorState {
  hoveredId: NodeId | null;
  selectedId: NodeId | null;
  /** The breakpoint style edits write to (the breakpoint switcher). */
  activeBreakpointId: BreakpointId;
  /** What style edits write to: the selected node's own styles, or one of its classes (by id). */
  activeTarget: StyleTargetId;
  /** The state style edits write to: normal, or states.<state>. Kept across selections. */
  activeState: EditState;
  /** The left panel shows the blocks to add even though an element is selected (the + button). */
  addPanelOpen: boolean;
  /** The text node being edited inline on the canvas, the artboard it is edited in, and where (iframe px). */
  editing: { id: NodeId; breakpointId: BreakpointId; point?: { x: number; y: number } } | null;
  setHovered: (id: NodeId | null) => void;
  /** Keeps the active class when the newly selected node has it too; otherwise back to local. */
  setSelected: (id: NodeId | null) => void;
  setActiveBreakpoint: (id: BreakpointId) => void;
  /** 'local', or a class the selected node has. Returns false (no change) for any other class. */
  setActiveTarget: (target: StyleTargetId) => boolean;
  setActiveState: (state: EditState) => void;
  /**
   * Back to 'local' when the active class is no longer on the selected node or no longer exists.
   * The document store calls this after every change (edit, undo, load).
   */
  reconcileActiveTarget: () => void;
  setAddPanelOpen: (open: boolean) => void;
  setEditing: (editing: EditorState['editing']) => void;
}

/** Whether `target` can be edited on node `id`: local always, a class only if the node has it and it exists. */
function isValidTarget(id: NodeId | null, target: StyleTargetId): boolean {
  if (target === 'local') return true;
  if (!id) return false;
  const { document, classes } = useDocumentStore.getState();
  return Boolean(document.nodes[id]?.classes?.includes(target) && classes.classes[target]);
}

export const useEditorStore = create<EditorState>()((set, get) => ({
  hoveredId: null,
  selectedId: null,
  activeBreakpointId: 'desktop',
  activeTarget: 'local',
  activeState: 'normal',
  editing: null,
  setHovered: (hoveredId) => set({ hoveredId }),
  setSelected: (selectedId) =>
    set({
      selectedId,
      activeTarget: isValidTarget(selectedId, get().activeTarget) ? get().activeTarget : 'local',
      // Selecting something shows its settings again.
      ...(selectedId && { addPanelOpen: false }),
    }),
  setActiveBreakpoint: (activeBreakpointId) => set({ activeBreakpointId }),
  setActiveTarget: (activeTarget) => {
    if (!isValidTarget(get().selectedId, activeTarget)) return false;
    set({ activeTarget });
    return true;
  },
  setActiveState: (activeState) => set({ activeState }),
  reconcileActiveTarget: () => {
    const { selectedId, activeTarget } = get();
    if (!isValidTarget(selectedId, activeTarget)) set({ activeTarget: 'local' });
  },
  addPanelOpen: false,
  setAddPanelOpen: (addPanelOpen) => set({ addPanelOpen }),
  setEditing: (editing) => set({ editing }),
}));
