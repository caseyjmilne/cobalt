import { create } from 'zustand';
import type { Point } from '../canvas/coordinates';
import type { DropTarget } from '../canvas/dropTarget';
import type { BreakpointId, NodeId } from '../document/types';

export type DragSource =
  /** An element, or a pattern (type is then its root's type, which decides where it may drop). */
  | { kind: 'insert'; type: string; label: string; pattern?: string }
  | { kind: 'move'; nodeId: NodeId; breakpointId: BreakpointId; /** Pointer position inside the node, iframe px. */ grabOffset: Point };

/** A node's frame position shown while dragging, before it is committed. */
export interface FramePreview {
  nodeId: NodeId;
  /** The artboard's breakpoint: the move is shown, and saved, at that breakpoint. */
  breakpointId: BreakpointId;
  x: number;
  y: number;
}

export interface DragSession {
  source: DragSource;
  startClient: Point;
  /** Editor client coordinates of the pointer. */
  client: Point;
  /** False until the pointer moves past the drag threshold; until then it is a click. */
  started: boolean;
  target: DropTarget | null;
  preview: FramePreview | null;
}

interface DragState {
  session: DragSession | null;
  /** Set right after a drag ends so the click that follows it is ignored. */
  suppressClick: boolean;
  start: (source: DragSource, client: Point) => void;
  update: (changes: Partial<DragSession>) => void;
  end: (dragged: boolean) => void;
}

export const useDragStore = create<DragState>()((set) => ({
  session: null,
  suppressClick: false,
  start: (source, client) =>
    set({ session: { source, startClient: client, client, started: false, target: null, preview: null } }),
  update: (changes) => set((state) => (state.session ? { session: { ...state.session, ...changes } } : state)),
  end: (dragged) => {
    set({ session: null, suppressClick: dragged });
    if (dragged) setTimeout(() => set({ suppressClick: false }), 0);
  },
}));
