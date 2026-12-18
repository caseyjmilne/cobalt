import { create } from 'zustand';
import { getElement } from '../elements/registry';
import { emptyDocument } from './emptyDocument';
import { useHistoryStore } from './history';
import { resolveStyle, type ResolvedStyle } from './styles';
import type { BreakpointId, Document, FrameValues, Node, NodeId } from './types';
import {
  addClass,
  insertNode,
  moveNode,
  MutationError,
  removeClass,
  removeNode,
  renameNode,
  reorderClasses,
  setNodeFlags,
  setStyle,
  setVisibility,
  updateFrame,
  updateProps,
  type InsertNodeInput,
  type MoveNodeOptions,
} from './mutations';

interface DocumentState {
  document: Document;
  /** The document as last saved; the document is dirty when it is anything else. */
  savedDocument: Document;
  /** True when the document differs from the saved one (undoing back to it makes it clean). */
  isDirty: boolean;
  /** Replaces the document as loaded or saved: clean, and history starts over. */
  setDocument: (document: Document) => void;
  /** Replaces the whole document as one undoable step, e.g. "Clear page". */
  replaceDocument: (document: Document, label: string) => void;
  /** Marks `document` as saved. */
  markSaved: (document: Document) => void;
  /** Steps back one point in history. Returns false when there is nothing to undo. */
  undo: () => boolean;
  /** Steps forward one point. Returns false when there is nothing to redo. */
  redo: () => boolean;
  /** Restores any point in history (index into the history entries). */
  restore: (index: number) => boolean;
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
  /** Hides or shows a node at a breakpoint; null goes back to inheriting. Returns false when not allowed. */
  setVisibility: (id: NodeId, breakpointId: BreakpointId, hidden: boolean | null) => boolean;
  /** Assigns a global class (at `index`, default last). A class the node already has is ignored. Returns false when not allowed. */
  addClass: (id: NodeId, classId: string, index?: number) => boolean;
  /** Takes a class off the node. Returns false when not allowed. */
  removeClass: (id: NodeId, classId: string) => boolean;
  /** Sets the order of the node's classes (exactly its classes). Returns false when not allowed. */
  reorderClasses: (id: NodeId, classIds: string[]) => boolean;
}

/** A history step: what to call it, and a key so quick repeats on the same target merge. */
interface Step {
  label: string;
  mergeKey?: string;
}

/** A node's name for history labels: its layer name, else its element's label. */
export function nodeLabel(document: Document, id: NodeId): string {
  const node = document.nodes[id];
  if (!node) return 'element';
  return node.name ?? getElement(node.type)?.label ?? node.type;
}

/** "fontSize" → "font size". */
function words(property: string): string {
  return property.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`);
}

function breakpointSuffix(document: Document, breakpointId: BreakpointId): string {
  if (document.breakpoints[0]?.id === breakpointId) return '';
  const label = document.breakpoints.find((breakpoint) => breakpoint.id === breakpointId)?.label ?? breakpointId;
  return ` (${label})`;
}

export const useDocumentStore = create<DocumentState>()((set, get) => {
  /** Sets the document; dirty means "not the saved one". */
  const show = (document: Document) => set({ document, isDirty: document !== get().savedDocument });

  /** Applies a mutation as one history step; a MutationError leaves everything unchanged. */
  const apply = <T>(mutate: (document: Document) => { document: Document; result: T }, step: (before: Document) => Step, fallback: T): T => {
    try {
      const before = get().document;
      const { document, result } = mutate(before);
      // Nothing changed (e.g. a class the node already has): no history point, not dirty.
      if (document === before) return result;
      const { label, mergeKey } = step(before);
      show(document);
      useHistoryStore.getState().record(document, label, mergeKey);
      return result;
    } catch (error) {
      if (error instanceof MutationError) {
        console.warn(`[cobalt] ${error.message}`);
        return fallback;
      }
      throw error;
    }
  };

  const jump = (index: number): boolean => {
    const document = useHistoryStore.getState().jumpTo(index);
    if (!document) return false;
    show(document);
    return true;
  };

  const initial = emptyDocument();

  return {
    // Blank until the document is loaded from the server.
    document: initial,
    savedDocument: initial,
    isDirty: false,

    setDocument: (document) => {
      set({ document, savedDocument: document, isDirty: false });
      useHistoryStore.getState().reset(document);
    },
    replaceDocument: (document, label) => {
      show(document);
      useHistoryStore.getState().record(document, label);
    },
    markSaved: (document) => set({ savedDocument: document, isDirty: get().document !== document }),

    undo: () => jump(useHistoryStore.getState().index - 1),
    redo: () => jump(useHistoryStore.getState().index + 1),
    restore: (index) => jump(index),

    insertNode: (input) =>
      apply(
        (document) => {
          const inserted = insertNode(document, input);
          return { document: inserted.document, result: inserted.id as NodeId | null };
        },
        () => ({ label: `Add ${getElement(input.type)?.label ?? input.type}` }),
        null,
      ),
    moveNode: (id, parentId, index, options) =>
      apply(
        (document) => ({ document: moveNode(document, id, parentId, index, options), result: true }),
        (before) => ({ label: `Move ${nodeLabel(before, id)}` }),
        false,
      ),
    removeNode: (id) =>
      apply(
        (document) => ({ document: removeNode(document, id), result: true }),
        (before) => ({ label: `Delete ${nodeLabel(before, id)}` }),
        false,
      ),
    updateFrame: (id, values, breakpoint) =>
      apply(
        (document) => ({ document: updateFrame(document, id, values, breakpoint), result: true }),
        (before) => ({ label: `Move ${nodeLabel(before, id)}`, mergeKey: `frame:${id}:${breakpoint ?? 'base'}` }),
        false,
      ),
    renameNode: (id, name) =>
      apply(
        (document) => ({ document: renameNode(document, id, name), result: true }),
        (before) => ({ label: name?.trim() ? `Rename ${nodeLabel(before, id)} to ${name.trim()}` : `Clear the name of ${nodeLabel(before, id)}` }),
        false,
      ),
    setNodeFlags: (id, flags) =>
      apply(
        (document) => ({ document: setNodeFlags(document, id, flags), result: true }),
        (before) => {
          const name = nodeLabel(before, id);
          if (flags.hidden !== undefined) return { label: `${flags.hidden ? 'Hide' : 'Show'} ${name}` };
          return { label: `${flags.locked ? 'Lock' : 'Unlock'} ${name}` };
        },
        false,
      ),
    updateProps: (id, patch) =>
      apply(
        (document) => ({ document: updateProps(document, id, patch), result: true }),
        (before) => {
          const keys = Object.keys(patch);
          const name = nodeLabel(before, id);
          const label = keys.length === 1 && keys[0] === 'content' ? `Edit the text of ${name}` : `Change the ${keys.map(words).join(', ')} of ${name}`;
          return { label, mergeKey: `props:${id}:${keys.sort().join(',')}` };
        },
        false,
      ),
    setStyle: (id, breakpointId, property, value) =>
      apply(
        (document) => ({ document: setStyle(document, id, breakpointId, property, value), result: true }),
        (before) => ({
          label: `${value === null || value.trim() === '' ? 'Reset' : 'Set'} ${words(property)} on ${nodeLabel(before, id)}${breakpointSuffix(before, breakpointId)}`,
          mergeKey: `style:${id}:${breakpointId}:${property}`,
        }),
        false,
      ),
    resolveStyle: (id, breakpointId, property) => resolveStyle(get().document, id, breakpointId, property),
    setVisibility: (id, breakpointId, hidden) =>
      apply(
        (document) => ({ document: setVisibility(document, id, breakpointId, hidden), result: true }),
        (before) => {
          const where = before.breakpoints.find((breakpoint) => breakpoint.id === breakpointId)?.label ?? breakpointId;
          const name = nodeLabel(before, id);
          return { label: hidden === null ? `Reset the visibility of ${name} on ${where}` : `${hidden ? 'Hide' : 'Show'} ${name} on ${where}` };
        },
        false,
      ),
    addClass: (id, classId, index) =>
      apply(
        (document) => ({ document: addClass(document, id, classId, index), result: true }),
        (before) => ({ label: `Add a class to ${nodeLabel(before, id)}` }),
        false,
      ),
    removeClass: (id, classId) =>
      apply(
        (document) => ({ document: removeClass(document, id, classId), result: true }),
        (before) => ({ label: `Remove a class from ${nodeLabel(before, id)}` }),
        false,
      ),
    reorderClasses: (id, classIds) =>
      apply(
        (document) => ({ document: reorderClasses(document, id, classIds), result: true }),
        (before) => ({ label: `Reorder the classes of ${nodeLabel(before, id)}` }),
        false,
      ),
  };
});

export const selectRootId = (state: DocumentState): NodeId => state.document.rootId;

export const selectNode =
  (id: NodeId) =>
  (state: DocumentState): Node | undefined =>
    state.document.nodes[id];
