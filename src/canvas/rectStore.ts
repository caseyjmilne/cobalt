import { create } from 'zustand';
import type { BreakpointId, NodeId } from '../document/types';

/** A node's box in its iframe document: unscaled CSS px from the document's top-left. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type NodeRects = Record<NodeId, Rect>;

interface RectState {
  rects: Record<BreakpointId, NodeRects>;
  setRects: (breakpointId: BreakpointId, rects: NodeRects) => void;
}

export const useRectStore = create<RectState>()((set) => ({
  rects: {},
  setRects: (breakpointId, rects) => set((state) => ({ rects: { ...state.rects, [breakpointId]: rects } })),
}));

export function getNodeRect(breakpointId: BreakpointId, id: NodeId): Rect | undefined {
  return useRectStore.getState().rects[breakpointId]?.[id];
}
