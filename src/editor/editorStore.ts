import { create } from 'zustand';
import type { NodeId } from '../document/types';

interface EditorState {
  hoveredId: NodeId | null;
  selectedId: NodeId | null;
  setHovered: (id: NodeId | null) => void;
  setSelected: (id: NodeId | null) => void;
}

export const useEditorStore = create<EditorState>()((set) => ({
  hoveredId: null,
  selectedId: null,
  setHovered: (hoveredId) => set({ hoveredId }),
  setSelected: (selectedId) => set({ selectedId }),
}));
