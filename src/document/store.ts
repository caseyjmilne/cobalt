import { create } from 'zustand';
import { useEditorStore } from '../editor/editorStore';
import { getElement } from '../elements/registry';
import { replaceTempClassIds } from './classIds';
import {
  ClassError,
  classChanges,
  cleanClassName,
  createClass,
  deleteClass,
  duplicateClass,
  EMPTY_CLASS_STATE,
  moveClass,
  hasClassChanges,
  renameClass,
  replaceClassIdsInState,
  setClassStyles,
  withClassStyles,
  type ClassState,
} from './classes';
import { emptyDocument } from './emptyDocument';
import { useHistoryStore } from './history';
import { bucketFor, resolveStyle, writeStyleValue, type EditState, type ResolvedStyle, type StyleTargetId } from './styles';
import type { BreakpointId, Document, FrameValues, Node, NodeId, NodeLink, Styles } from './types';
import {
  addClass,
  checkStyleEdit,
  insertNode,
  insertTree,
  moveNode,
  setHtmlId,
  setLink,
  setLayout,
  type LayoutSetting,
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
  type InsertTreeInput,
  type MoveNodeOptions,
} from './mutations';

/** Where a style edit goes: a target (the node, or one of its classes) and a state. */
export interface StyleTarget {
  target: StyleTargetId;
  state: EditState;
  /** A part of the node (element.json parts); its styles are the node's own, so target is 'local'. */
  part?: string;
}

interface DocumentState {
  document: Document;
  /** The document as last saved; the document is dirty when it is anything else. */
  savedDocument: Document;
  /** Every global class, with its draft (preview) styles, and their order. */
  classes: ClassState;
  /** The classes as the server last stored them; class changes are saved against these. */
  savedClasses: ClassState;
  /** True when the document or the classes differ from the saved ones (undoing back to them makes it clean). */
  isDirty: boolean;
  /** Replaces the document (and the classes) as loaded: clean, and history starts over. */
  setDocument: (document: Document, classes?: ClassState) => void;
  /** Replaces the whole document as one undoable step, e.g. "Clear page". */
  replaceDocument: (document: Document, label: string) => void;
  /** Marks `document` as saved. */
  markSaved: (document: Document) => void;
  /** Marks the classes the server stored (from a class save's response). */
  markClassesSaved: (classes: ClassState) => void;
  /**
   * After a class save: replaces saved ids (idMap: sent id → stored id) in the classes, the
   * document and every history point. Returns `sent`, the document as it was sent, with its ids
   * replaced (the same object the store now holds if nothing changed meanwhile).
   */
  applyClassIdMap: (idMap: Record<string, number>, sent: Document) => Document;
  /** Creates a class (temporary id until saved). Returns its id, or null for an invalid or taken name. */
  createClass: (name: string) => string | null;
  /** Creates a class and assigns it to a node (at the end), as one step. Returns its id, or null when not allowed. */
  createClassOn: (id: NodeId, name: string) => string | null;
  /**
   * Copies a class (same styles, name "<name>-copy"), puts it right after the original in the
   * site-wide order and on the node, as one step. Returns the copy's id, or null when not allowed.
   */
  duplicateClassOn: (id: NodeId, classId: string) => string | null;
  /**
   * Moves a class in the site-wide class order (later wins), just before `beforeId` or last when
   * null. Returns false when not allowed.
   */
  moveClass: (id: string, beforeId: string | null) => boolean;
  /** Renames a class everywhere. Returns false for an invalid or taken name. */
  renameClass: (id: string, name: string) => boolean;
  /** Deletes a class and takes it off every node of this document. */
  deleteClass: (id: string) => boolean;
  /** Replaces a class's styles. Returns false for a disallowed property or unsafe value. */
  setClassStyles: (id: string, styles: Styles) => boolean;
  /** Steps back one point in history. Returns false when there is nothing to undo. */
  undo: () => boolean;
  /** Steps forward one point. Returns false when there is nothing to redo. */
  redo: () => boolean;
  /** Restores any point in history (index into the history entries). */
  restore: (index: number) => boolean;
  /** Returns the new node's id, or null when the insert is not allowed. */
  insertNode: (input: InsertNodeInput) => NodeId | null;
  /** Inserts a pattern's tree as one change, labelled with `label`. Returns the tree's root id, or null when not allowed. */
  insertTree: (input: InsertTreeInput, label: string) => NodeId | null;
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
  /**
   * Sets a style at a breakpoint; null or '' removes it there. Writes to the active target (the
   * node's styles, or the active class's) in the active state, unless `to` says otherwise.
   * Returns false for a disallowed property, an unsafe value, or a class the node does not have.
   */
  setStyle: (id: NodeId, breakpointId: BreakpointId, property: string, value: string | null, to?: StyleTarget) => boolean;
  /**
   * The value that applies to the node at a breakpoint in the active state (or `state`), over its
   * classes and its own styles, and where it comes from.
   */
  resolveStyle: (id: NodeId, breakpointId: BreakpointId, property: string, state?: EditState, part?: string) => ResolvedStyle;
  /** Sets (or with null removes) an element's ID. Returns false when not valid or taken. */
  setHtmlId: (id: NodeId, value: string | null) => boolean;
  /** Sets (or with null removes) an element's link. Returns false when not allowed. */
  setLink: (id: NodeId, link: NodeLink | null) => boolean;
  /** Sets a layout setting (a Flexbox's direction or gap) at a breakpoint; null inherits again. Returns false when not allowed. */
  setLayout: (id: NodeId, breakpointId: BreakpointId, key: LayoutSetting, value: string | null) => boolean;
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

/** What a mutation returns: the new document and/or classes (unchanged when left out). */
interface Change<T> {
  document?: Document;
  classes?: ClassState;
  result: T;
}

function className(classes: ClassState, id: string): string {
  return `.${classes.classes[id]?.name ?? id}`;
}

/** The active target and state (editor UI state). */
function activeStyleTarget(): StyleTarget {
  const { activeTarget, activeState, activePart } = useEditorStore.getState();
  return activePart ? { target: 'local', state: activeState, part: activePart } : { target: activeTarget, state: activeState };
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
  const dirty = (state: Pick<DocumentState, 'document' | 'savedDocument' | 'classes' | 'savedClasses'>): boolean =>
    state.document !== state.savedDocument || hasClassChanges(classChanges(state.classes, state.savedClasses));

  /** Shows a document and classes; dirty means "not the saved ones". The active class is dropped if it no longer applies. */
  const show = (document: Document, classes: ClassState = get().classes) => {
    set({ document, classes, isDirty: dirty({ ...get(), document, classes }) });
    useEditorStore.getState().reconcileActiveTarget();
  };

  /** Applies a mutation as one history step; a MutationError or ClassError leaves everything unchanged. */
  const apply = <T>(mutate: (document: Document, classes: ClassState) => Change<T>, step: (before: Document, beforeClasses: ClassState) => Step, fallback: T): T => {
    try {
      const before = get().document;
      const beforeClasses = get().classes;
      const { document = before, classes = beforeClasses, result } = mutate(before, beforeClasses);
      // Nothing changed (e.g. a class the node already has): no history point, not dirty.
      if (document === before && classes === beforeClasses) return result;
      const { label, mergeKey } = step(before, beforeClasses);
      show(document, classes);
      useHistoryStore.getState().record(document, label, mergeKey, undefined, classes);
      return result;
    } catch (error) {
      if (error instanceof MutationError || error instanceof ClassError) {
        console.warn(`[cobalt] ${error.message}`);
        return fallback;
      }
      throw error;
    }
  };

  const jump = (index: number): boolean => {
    const entry = useHistoryStore.getState().jumpTo(index);
    if (!entry) return false;
    // Points restored from an earlier session carry no classes: the classes stay as they are.
    show(entry.document, entry.classes ?? get().classes);
    return true;
  };

  const initial = emptyDocument();

  return {
    // Blank until the document is loaded from the server.
    document: initial,
    savedDocument: initial,
    classes: EMPTY_CLASS_STATE,
    savedClasses: EMPTY_CLASS_STATE,
    isDirty: false,

    setDocument: (document, classes = get().classes) => {
      set({ document, savedDocument: document, classes, savedClasses: classes, isDirty: false });
      useHistoryStore.getState().reset(document, undefined, classes);
      useEditorStore.getState().reconcileActiveTarget();
    },
    replaceDocument: (document, label) => {
      show(document);
      useHistoryStore.getState().record(document, label, undefined, undefined, get().classes);
    },
    markSaved: (document) => set((state) => ({ savedDocument: document, isDirty: dirty({ ...state, savedDocument: document }) })),
    markClassesSaved: (savedClasses) => set((state) => ({ savedClasses, isDirty: dirty({ ...state, savedClasses }) })),

    applyClassIdMap: (idMap, sent) => {
      if (Object.keys(idMap).length === 0) return sent;
      // The same document object (e.g. in several history points) is rewritten once, to one object.
      const rewritten = new Map<Document, Document>();
      const rewriteDocument = (document: Document): Document => {
        let next = rewritten.get(document);
        if (!next) {
          next = replaceTempClassIds(document, idMap);
          rewritten.set(document, next);
        }
        return next;
      };
      const rewrittenClasses = new Map<ClassState, ClassState>();
      const rewriteClasses = (classes: ClassState): ClassState => {
        let next = rewrittenClasses.get(classes);
        if (!next) {
          next = replaceClassIdsInState(classes, idMap);
          rewrittenClasses.set(classes, next);
        }
        return next;
      };

      const sentRewritten = rewriteDocument(sent);
      // Merge keys name class ids too ("style:class:tmp_…:…"), so edits keep merging after a save.
      const rewriteMergeKey = (key: string) => key.split(':').map((part) => (part in idMap ? String(idMap[part]) : part)).join(':');
      useHistoryStore.getState().rewrite(rewriteDocument, rewriteClasses, rewriteMergeKey);
      const state = get();
      const document = rewriteDocument(state.document);
      const classes = rewriteClasses(state.classes);
      set({ document, classes, isDirty: dirty({ ...state, document, classes }) });
      // The active class may have been renumbered.
      const { activeTarget } = useEditorStore.getState();
      if (activeTarget in idMap) useEditorStore.setState({ activeTarget: String(idMap[activeTarget]) });
      return sentRewritten;
    },

    createClass: (name) =>
      apply<string | null>(
        (_document, classes) => {
          const created = createClass(classes, name);
          return { classes: created.state, result: created.id };
        },
        () => ({ label: `Create class .${cleanClassName(name)}` }),
        null,
      ),
    createClassOn: (id, name) =>
      apply<string | null>(
        (document, classes) => {
          const created = createClass(classes, name);
          return { document: addClass(document, id, created.id), classes: created.state, result: created.id };
        },
        (before) => ({ label: `Add class .${cleanClassName(name)} to ${nodeLabel(before, id)}` }),
        null,
      ),
    duplicateClassOn: (id, classId) =>
      apply<string | null>(
        (document, classes) => {
          const node = document.nodes[id];
          if (!node?.classes.includes(classId)) throw new MutationError(`The node does not have class "${classId}".`);
          const copy = duplicateClass(classes, classId);
          // Right after the original in the site-wide order, so it applies just above it.
          const next = copy.state.order[copy.state.order.indexOf(classId) + 1] ?? null;
          const placed = moveClass(copy.state, copy.id, next === copy.id ? null : next);
          return { document: addClass(document, id, copy.id, node.classes.indexOf(classId) + 1), classes: placed, result: copy.id };
        },
        (before, beforeClasses) => ({ label: `Duplicate class ${className(beforeClasses, classId)} on ${nodeLabel(before, id)}` }),
        null,
      ),
    moveClass: (id, beforeId) =>
      apply(
        (_document, classes) => ({ classes: moveClass(classes, id, beforeId), result: true }),
        (_before, beforeClasses) => ({ label: `Reorder class ${className(beforeClasses, id)}` }),
        false,
      ),
    renameClass: (id, name) =>
      apply(
        (_document, classes) => ({ classes: renameClass(classes, id, name), result: true }),
        (_before, beforeClasses) => ({ label: `Rename class ${className(beforeClasses, id)} to .${cleanClassName(name)}` }),
        false,
      ),
    deleteClass: (id) =>
      apply(
        (document, classes) => {
          const next = deleteClass(classes, id);
          // Take it off every node of this document, so the document stays valid.
          let nodes: Document['nodes'] | null = null;
          for (const node of Object.values(document.nodes)) {
            if (node.classes?.includes(id)) {
              nodes ??= { ...document.nodes };
              nodes[node.id] = { ...node, classes: node.classes.filter((classId) => classId !== id) };
            }
          }
          return { document: nodes ? { ...document, nodes } : document, classes: next, result: true };
        },
        (_before, beforeClasses) => ({ label: `Delete class ${className(beforeClasses, id)}` }),
        false,
      ),
    setClassStyles: (id, styles) =>
      apply(
        (_document, classes) => ({ classes: setClassStyles(classes, id, styles), result: true }),
        (_before, beforeClasses) => ({ label: `Change the styles of ${className(beforeClasses, id)}`, mergeKey: `class-styles:${id}` }),
        false,
      ),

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
    insertTree: (input, label) =>
      apply(
        (document) => {
          const inserted = insertTree(document, input);
          return { document: inserted.document, result: inserted.id as NodeId | null };
        },
        () => ({ label: `Add ${label}` }),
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
    setStyle: (id, breakpointId, property, value, to = activeStyleTarget()) =>
      apply(
        (document, classes) => {
          if (to.part) {
            // A part's styles: only a part the element has, and what that part supports.
            const element = getElement(document.nodes[id]?.type ?? '');
            const part = element?.parts.find((candidate) => candidate.name === to.part);
            if (!part) throw new MutationError(`${element?.label ?? 'The element'} has no part "${to.part}".`);
            if (!part.styleProperties.includes(property)) throw new MutationError(`${element!.label} ${part.title} does not support "${property}".`);
            return { document: setStyle(document, id, breakpointId, property, value, to.state, to.part), result: true };
          }
          if (to.target === 'local') {
            // An element's own styles: only what its type supports (its manifest's style features).
            const element = getElement(document.nodes[id]?.type ?? '');
            if (element && !element.styleProperties.includes(property)) throw new MutationError(`${element.label} does not support "${property}".`);
            return { document: setStyle(document, id, breakpointId, property, value, to.state), result: true };
          }

          // A class: only one the node has (the style panel edits the selected node's classes).
          const node = document.nodes[id];
          if (!node) throw new MutationError(`Node "${id}" does not exist.`);
          if (!node.classes?.includes(to.target)) throw new MutationError(`The node does not have class "${to.target}".`);
          const item = classes.classes[to.target];
          if (!item) throw new MutationError(`There is no class "${to.target}".`);

          const written = checkStyleEdit(document, breakpointId, property, value);
          const styles = writeStyleValue(item.styles, bucketFor(document, breakpointId), to.state, property, written);
          return { classes: withClassStyles(classes, to.target, styles), result: true };
        },
        (before, beforeClasses) => {
          const partTitle = to.part ? getElement(before.nodes[id]?.type ?? '')?.parts.find((part) => part.name === to.part)?.title ?? to.part : '';
          const where = to.target === 'local' ? `${nodeLabel(before, id)}${partTitle ? ` ${partTitle}` : ''}` : className(beforeClasses, to.target);
          const state = to.state === 'normal' ? '' : ` (${to.state})`;
          return {
            label: `${value === null || value.trim() === '' ? 'Reset' : 'Set'} ${words(property)} on ${where}${state}${breakpointSuffix(before, breakpointId)}`,
            mergeKey: `style:${to.target === 'local' ? id : `class:${to.target}`}${to.part ? `:part:${to.part}` : ''}:${breakpointId}:${to.state}:${property}`,
          };
        },
        false,
      ),
    resolveStyle: (id, breakpointId, property, state = useEditorStore.getState().activeState, part = useEditorStore.getState().activePart ?? undefined) =>
      resolveStyle(get().document, id, breakpointId, property, { classes: get().classes, state, part }),
    setHtmlId: (id, value) =>
      apply(
        (document) => ({ document: setHtmlId(document, id, value), result: true }),
        (before) => ({ label: `${value?.trim() ? 'Set' : 'Remove'} the ID of ${nodeLabel(before, id)}`, mergeKey: `html-id:${id}` }),
        false,
      ),
    setLink: (id, link) =>
      apply(
        (document) => ({ document: setLink(document, id, link), result: true }),
        (before) => ({ label: `${link?.url.trim() ? 'Set' : 'Remove'} the link of ${nodeLabel(before, id)}`, mergeKey: `link:${id}` }),
        false,
      ),
    setLayout: (id, breakpointId, key, value) =>
      apply(
        (document) => ({ document: setLayout(document, id, breakpointId, key, value), result: true }),
        (before) => ({
          label: `${value === null || value.trim() === '' ? 'Reset' : 'Set'} ${key} on ${nodeLabel(before, id)}${breakpointSuffix(before, breakpointId)}`,
          mergeKey: `layout:${id}:${breakpointId}:${key}`,
        }),
        false,
      ),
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
        (document, classes) => {
          if (!classes.classes[classId]) throw new MutationError(`There is no class "${classId}".`);
          return { document: addClass(document, id, classId, index), result: true };
        },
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
