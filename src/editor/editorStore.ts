import { create } from 'zustand';
import type { BreakpointId, NodeId } from '../document/types';

interface EditorState {
  hoveredId: NodeId | null;
  selectedId: NodeId | null;
  /** The breakpoint style edits write to (the breakpoint switcher). */
  activeBreakpointId: BreakpointId;
  /** The text node being edited inline on the canvas, the artboard it is edited in, and where (iframe px). */
  editing: { id: NodeId; breakpointId: BreakpointId; point?: { x: number; y: number } } | null;
  setHovered: (id: NodeId | null) => void;
  setSelected: (id: NodeId | null) => void;
  setActiveBreakpoint: (id: BreakpointId) => void;
  setEditing: (editing: EditorState['editing']) => void;
}

export const useEditorStore = create<EditorState>()((set) => ({
  hoveredId: null,
  selectedId: null,
  activeBreakpointId: 'desktop',
  editing: null,
  setHovered: (hoveredId) => set({ hoveredId }),
  setSelected: (selectedId) => set({ selectedId }),
  setActiveBreakpoint: (activeBreakpointId) => set({ activeBreakpointId }),
  setEditing: (editing) => set({ editing }),
}));
