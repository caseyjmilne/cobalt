import { create } from 'zustand';
import { emptyDocument } from './emptyDocument';
import { resolveStyle, type ResolvedStyle } from './styles';
import type { BreakpointId, Document, FrameValues, Node, NodeId } from './types';
import {
  insertNode,
  moveNode,
  MutationError,
  removeNode,
  renameNode,
  setNodeFlags,
  setStyle,
  updateFrame,
  updateProps,
  type InsertNodeInput,
  type MoveNodeOptions,
} from './mutations';

interface DocumentState {
  document: Document;
  /** True after any change that has not been saved. */
  isDirty: boolean;
  /** Replaces the document, e.g. after loading it. Clean unless `dirty` is set. */
  setDocument: (document: Document, options?: { dirty?: boolean }) => void;
  /** Marks `document` as saved, unless it has been changed again since. */
  markSaved: (document: Document) => void;
  /** Returns the new node's id, or null when the insert is not allowed. */
  insertNode: (input: InsertNodeInput) => NodeId | null;
  /** Returns false when the move is not allowed. */
  moveNode: (id: NodeId, parentId: NodeId, index?: number, options?: MoveNodeOptions) => boolean;
  /** Removes the node and its descendants. Returns false when not allowed. */
  removeNode: (id: NodeId) => boolean;
  /** Merges values into the node's frame. Returns false when not allowed. */
  updateFrame: (id: NodeId, values: Partial<FrameValues>, breakpoint?: 'base' | BreakpointId) => boolean;
  /** Sets the layer name; empty or null clears it. Returns false when not allowed. */
  renameNode: (id: NodeId, name: string | null) => boolean;
  /** Sets hidden and/or locked. Returns false when not allowed. */
  setNodeFlags: (id: NodeId, flags: Partial<Node['flags']>) => boolean;
  /** Merges props; null removes a prop. Returns false when not allowed. */
  updateProps: (id: NodeId, patch: Record<string, Node['props'][string] | null>) => boolean;
  /** Sets a style at a breakpoint; null or '' removes it there. Returns false for a disallowed property or unsafe value. */
  setStyle: (id: NodeId, breakpointId: BreakpointId, property: string, value: string | null) => boolean;
  /** The value that applies at a breakpoint, and which breakpoint it comes from. */
  resolveStyle: (id: NodeId, breakpointId: BreakpointId, property: string) => ResolvedStyle;
}

export const useDocumentStore = create<DocumentState>()((set, get) => {
  /** Applies a mutation; a MutationError leaves the document unchanged. */
  const apply = <T>(mutate: (document: Document) => { document: Document; result: T }, fallback: T): T => {
    try {
      const { document, result } = mutate(get().document);
      set({ document, isDirty: true });
      return result;
    } catch (error) {
      if (error instanceof MutationError) {
        console.warn(`[cobalt] ${error.message}`);
        return fallback;
      }
      throw error;
    }
  };

  return {
    // Blank until the document is loaded from the server.
    document: emptyDocument(),
    isDirty: false,
    setDocument: (document, options) => set({ document, isDirty: options?.dirty ?? false }),
    markSaved: (document) => {
      if (get().document === document) set({ isDirty: false });
    },
    insertNode: (input) =>
      apply((document) => {
        const inserted = insertNode(document, input);
        return { document: inserted.document, result: inserted.id as NodeId | null };
      }, null),
    moveNode: (id, parentId, index, options) =>
      apply((document) => ({ document: moveNode(document, id, parentId, index, options), result: true }), false),
    removeNode: (id) => apply((document) => ({ document: removeNode(document, id), result: true }), false),
    updateFrame: (id, values, breakpoint) =>
      apply((document) => ({ document: updateFrame(document, id, values, breakpoint), result: true }), false),
    renameNode: (id, name) => apply((document) => ({ document: renameNode(document, id, name), result: true }), false),
    setNodeFlags: (id, flags) =>
      apply((document) => ({ document: setNodeFlags(document, id, flags), result: true }), false),
    updateProps: (id, patch) => apply((document) => ({ document: updateProps(document, id, patch), result: true }), false),
    setStyle: (id, breakpointId, property, value) =>
      apply((document) => ({ document: setStyle(document, id, breakpointId, property, value), result: true }), false),
    resolveStyle: (id, breakpointId, property) => resolveStyle(get().document, id, breakpointId, property),
  };
});

export const selectRootId = (state: DocumentState): NodeId => state.document.rootId;

export const selectNode =
  (id: NodeId) =>
  (state: DocumentState): Node | undefined =>
    state.document.nodes[id];
