import { create } from 'zustand';

interface PanelState {
  /** Ids of collapsed settings sections. UI only, shared by every element (e.g. "style:spacing"). */
  collapsed: ReadonlySet<string>;
  toggleSection: (id: string) => void;
}

export const usePanelStore = create<PanelState>()((set) => ({
  collapsed: new Set(),
  toggleSection: (id) =>
    set((state) => {
      const collapsed = new Set(state.collapsed);
      if (collapsed.has(id)) collapsed.delete(id);
      else collapsed.add(id);
      return { collapsed };
    }),
}));
