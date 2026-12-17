import { create } from 'zustand';
import type { BreakpointId, NodeId } from '../document/types';

interface EditorState {
  hoveredId: NodeId | null;
  selectedId: NodeId | null;
  /** The breakpoint style edits write to (the breakpoint switcher). */
  activeBreakpointId: BreakpointId;
  /** The left panel shows the blocks to add even though an element is selected (the + button). */
  addPanelOpen: boolean;
  /** The text node being edited inline on the canvas, the artboard it is edited in, and where (iframe px). */
  editing: { id: NodeId; breakpointId: BreakpointId; point?: { x: number; y: number } } | null;
  setHovered: (id: NodeId | null) => void;
  setSelected: (id: NodeId | null) => void;
  setActiveBreakpoint: (id: BreakpointId) => void;
  setAddPanelOpen: (open: boolean) => void;
  setEditing: (editing: EditorState['editing']) => void;
}

export const useEditorStore = create<EditorState>()((set) => ({
  hoveredId: null,
  selectedId: null,
  activeBreakpointId: 'desktop',
  editing: null,
  setHovered: (hoveredId) => set({ hoveredId }),
  // Selecting something shows its settings again.
  setSelected: (selectedId) => set(selectedId ? { selectedId, addPanelOpen: false } : { selectedId }),
  setActiveBreakpoint: (activeBreakpointId) => set({ activeBreakpointId }),
  addPanelOpen: false,
  setAddPanelOpen: (addPanelOpen) => set({ addPanelOpen }),
  setEditing: (editing) => set({ editing }),
}));
