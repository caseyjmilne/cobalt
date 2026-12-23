import { getElement } from '../elements/registry';
import { isAllowedStyleProperty, isSafeCustomCss, isSafeStyleValue } from './styleSafety';
import { bucketFor, writeStyleValue, type EditState } from './styles';
import { LAYOUT_VALUES } from '../elements/manifest';
import type { PatternNode } from '../elements/patterns';
import { isSafeUrl } from '../elements/template';
import type { BreakpointId, Document, FrameValues, LayoutMode, LayoutValues, Node, NodeId, NodeLink, Props, Styles } from './types';

/** Thrown when a mutation would break a spec §10 invariant. The document is left unchanged. */
export class MutationError extends Error {}

export interface InsertNodeInput {
  type: string;
  parentId: NodeId;
  /** Position in the parent's children. Defaults to the end. */
  index?: number;
  props?: Props;
  /** Base frame, used when the parent is freeform. */
  frame?: FrameValues;
  /** Explicit id, mainly for tests. Generated when omitted. */
  id?: NodeId;
}

export interface MoveNodeOptions {
  /** Base frame to set, e.g. the drop position when moving into a freeform parent. */
  frame?: FrameValues;
}

const DEFAULT_FRAME: FrameValues = { x: 0, y: 0, w: 'auto', h: 'auto' };

export function layoutModeOf(node: Node): LayoutMode {
  return node.layout?.base?.mode ?? 'flow';
}

export function isContainer(node: Node): boolean {
  const allowed = getElement(node.type)?.allowedChildren;
  return allowed === null || (allowed !== undefined && allowed.length > 0);
}

/**
 * Whether a node of `type` may be placed inside `parentId`: the parent accepts the type, the type
 * may go inside the parent's type, and the parent has room. `nodeId` is the node being moved, if
 * any: it does not count against the parent's room.
 */
export function canContain(document: Document, parentId: NodeId, type: string, nodeId?: NodeId): boolean {
  const parent = document.nodes[parentId];
  const parentElement = parent && getElement(parent.type);
  const element = getElement(type);
  // There is exactly one root, so it can never be placed anywhere.
  if (!parentElement || !element || type === 'root') return false;
  if (parentElement.allowedChildren !== null && !parentElement.allowedChildren.includes(type)) return false;
  if (element.allowedParents !== null && !element.allowedParents.includes(parent.type)) return false;
  const others = parent.children.filter((childId) => childId !== nodeId).length;
  return parentElement.maxChildren === null || others < parentElement.maxChildren;
}

/** Whether `ancestorId` is `id` itself or one of its ancestors. */
export function isSelfOrAncestor(document: Document, ancestorId: NodeId, id: NodeId): boolean {
  for (let current: NodeId | null = id; current !== null; current = document.nodes[current]?.parent ?? null) {
    if (current === ancestorId) return true;
  }
  return false;
}

export function createNodeId(document: Document): NodeId {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id: NodeId;
  do {
    id = 'n_' + Array.from({ length: 8 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
  } while (document.nodes[id]);
  return id;
}

export function insertNode(document: Document, input: InsertNodeInput): { document: Document; id: NodeId } {
  const element = getElement(input.type);
  if (!element) throw new MutationError(`Unknown element type "${input.type}".`);

  const parent = document.nodes[input.parentId];
  if (!parent) throw new MutationError(`Parent "${input.parentId}" does not exist.`);
  if (!canContain(document, input.parentId, input.type)) {
    throw new MutationError(`"${input.type}" is not allowed inside "${parent.type}".`);
  }

  const id = input.id ?? createNodeId(document);
  if (document.nodes[id]) throw new MutationError(`Node "${id}" already exists.`);
  if (!/^n_[a-z0-9]{6,10}$/.test(id)) throw new MutationError(`Invalid node id "${id}".`);

  const node: Node = {
    id,
    type: input.type,
    parent: input.parentId,
    children: [],
    classes: [],
    props: { ...element.defaultProps, ...input.props },
    styles: structuredClone(element.defaultStyles ?? {}),
    bindings: {},
    flags: { hidden: false, locked: false },
  };

  if (element.layout) {
    node.layout = { base: { mode: element.layout.mode, ...element.layout.default } as LayoutValues };
  } else if (element.allowedChildren === null || element.allowedChildren.length > 0) {
    node.layout = { base: { mode: 'flow' } };
  }
  if (layoutModeOf(parent) === 'freeform' || input.frame) {
    node.frame = { base: { ...DEFAULT_FRAME, ...input.frame } };
  }

  return {
    id,
    document: {
      ...document,
      nodes: {
        ...document.nodes,
        [id]: node,
        [parent.id]: { ...parent, children: insertAt(parent.children, id, input.index) },
      },
    },
  };
}

export interface InsertTreeInput {
  tree: PatternNode;
  parentId: NodeId;
  /** Position of the tree's root in the parent's children. Defaults to the end. */
  index?: number;
  /** Base frame of the tree's root, used when the parent is freeform. */
  frame?: FrameValues;
}

/**
 * Inserts a tree of nodes (a pattern), each checked as insertNode checks one. Props and styles go
 * over each element's defaults; styles per bucket (base, a breakpoint, a state's bucket).
 */
export function insertTree(document: Document, input: InsertTreeInput): { document: Document; id: NodeId } {
  const insertOne = (current: Document, node: PatternNode, parentId: NodeId, index?: number, frame?: FrameValues) => {
    const inserted = insertNode(current, { type: node.type, parentId, index, frame, props: node.props });
    let next = inserted.document;
    const added = next.nodes[inserted.id];
    const styles = node.styles ? mergeStyles(added.styles, node.styles) : added.styles;
    const name = node.name?.trim();
    next = { ...next, nodes: { ...next.nodes, [inserted.id]: { ...added, styles, ...(name && { name }) } } };
    for (const child of node.children ?? []) next = insertOne(next, child, inserted.id).document;
    return { document: next, id: inserted.id };
  };
  return insertOne(document, input.tree, input.parentId, input.index, input.frame);
}

/** `over` on top of `under`, bucket by bucket. */
function mergeStyles(under: Styles, over: Styles): Styles {
  const merged = structuredClone(under) as Record<string, unknown>;
  for (const [bucket, values] of Object.entries(over)) {
    if (bucket === 'states') {
      const states = { ...(merged.states as Record<string, Record<string, object>> | undefined) };
      for (const [state, buckets] of Object.entries(values as Record<string, Record<string, object>>)) {
        states[state] = { ...states[state] };
        for (const [stateBucket, stateValues] of Object.entries(buckets)) {
          states[state][stateBucket] = { ...states[state][stateBucket], ...stateValues };
        }
      }
      merged.states = states;
    } else {
      merged[bucket] = { ...(merged[bucket] as object | undefined), ...(values as object) };
    }
  }
  return merged as Styles;
}

export function moveNode(
  document: Document,
  id: NodeId,
  parentId: NodeId,
  index?: number,
  options: MoveNodeOptions = {},
): Document {
  const node = document.nodes[id];
  if (!node) throw new MutationError(`Node "${id}" does not exist.`);
  if (id === document.rootId) throw new MutationError('The root node cannot be moved.');

  const newParent = document.nodes[parentId];
  if (!newParent) throw new MutationError(`Parent "${parentId}" does not exist.`);
  if (isSelfOrAncestor(document, id, parentId)) throw new MutationError('A node cannot be moved into itself or its descendants.');
  if (!canContain(document, parentId, node.type, id)) throw new MutationError(`"${node.type}" is not allowed inside "${newParent.type}".`);

  const oldParent = document.nodes[node.parent!];
  const nodes = { ...document.nodes };

  // Remove first, so `index` is a position in the parent's children without the moved node.
  nodes[oldParent.id] = { ...oldParent, children: oldParent.children.filter((childId) => childId !== id) };
  nodes[parentId] = { ...nodes[parentId], children: insertAt(nodes[parentId].children, id, index) };

  const moved: Node = { ...node, parent: parentId };
  if (options.frame) {
    moved.frame = { ...node.frame, base: { ...node.frame?.base, ...options.frame } };
  } else if (layoutModeOf(newParent) === 'freeform' && !node.frame?.base) {
    moved.frame = { ...node.frame, base: { ...DEFAULT_FRAME } };
  }
  nodes[id] = moved;

  return { ...document, nodes };
}

/** Removes a node and all its descendants. */
export function removeNode(document: Document, id: NodeId): Document {
  const node = document.nodes[id];
  if (!node) throw new MutationError(`Node "${id}" does not exist.`);
  if (id === document.rootId) throw new MutationError('The root node cannot be removed.');

  const nodes = { ...document.nodes };
  const stack = [id];
  while (stack.length > 0) {
    const current = stack.pop()!;
    stack.push(...nodes[current].children);
    delete nodes[current];
  }

  const parent = nodes[node.parent!];
  nodes[parent.id] = { ...parent, children: parent.children.filter((childId) => childId !== id) };

  return { ...document, nodes };
}

/** Merges values into a node's frame for one breakpoint ('base' by default). */
export function updateFrame(
  document: Document,
  id: NodeId,
  values: Partial<FrameValues>,
  breakpoint: 'base' | BreakpointId = 'base',
): Document {
  const node = document.nodes[id];
  if (!node) throw new MutationError(`Node "${id}" does not exist.`);
  if (id === document.rootId) throw new MutationError('The root node has no frame.');
  if (breakpoint !== 'base' && !document.breakpoints.some((candidate) => candidate.id === breakpoint)) {
    throw new MutationError(`Unknown breakpoint "${breakpoint}".`);
  }

  for (const key of ['x', 'y', 'rotate'] as const) {
    const value = values[key];
    if (value !== undefined && !Number.isFinite(value)) throw new MutationError(`frame.${key} must be a finite number.`);
  }
  for (const key of ['w', 'h'] as const) {
    const value = values[key];
    if (value !== undefined && value !== 'auto' && value !== 'fill' && !(Number.isFinite(value) && value >= 0)) {
      throw new MutationError(`frame.${key} must be a non-negative number, "auto" or "fill".`);
    }
  }
  if (values.z !== undefined && !Number.isInteger(values.z)) throw new MutationError('frame.z must be an integer.');

  const frame = { ...node.frame, [breakpoint]: { ...node.frame?.[breakpoint], ...values } };

  return { ...document, nodes: { ...document.nodes, [id]: { ...node, frame } } };
}

function insertAt(list: NodeId[], id: NodeId, index?: number): NodeId[] {
  const at = index === undefined ? list.length : Math.max(0, Math.min(index, list.length));
  return [...list.slice(0, at), id, ...list.slice(at)];
}

/** Sets a node's layer name. An empty or null name removes it, so the registry label is shown. */
export function renameNode(document: Document, id: NodeId, name: string | null): Document {
  const node = document.nodes[id];
  if (!node) throw new MutationError(`Node "${id}" does not exist.`);
  if (id === document.rootId) throw new MutationError('The root node cannot be renamed.');

  const trimmed = name?.trim() ?? '';
  const { name: _previous, ...rest } = node;
  const renamed: Node = trimmed === '' ? rest : { ...rest, name: trimmed };

  return { ...document, nodes: { ...document.nodes, [id]: renamed } };
}

/** Sets a node's hidden and/or locked flags. */
export function setNodeFlags(document: Document, id: NodeId, flags: Partial<Node['flags']>): Document {
  const node = document.nodes[id];
  if (!node) throw new MutationError(`Node "${id}" does not exist.`);
  if (id === document.rootId) throw new MutationError('The root node cannot be hidden or locked.');

  return { ...document, nodes: { ...document.nodes, [id]: { ...node, flags: { ...node.flags, ...flags } } } };
}

/**
 * Merges a patch into a node's props. A null value removes the prop (its default applies).
 * Only props the element declares can be set.
 */
export function updateProps(document: Document, id: NodeId, patch: Record<string, Props[string] | null>): Document {
  const node = document.nodes[id];
  if (!node) throw new MutationError(`Node "${id}" does not exist.`);

  const element = getElement(node.type);
  const known = Object.keys(element?.defaultProps ?? {});
  const props: Props = { ...node.props };

  for (const [key, value] of Object.entries(patch)) {
    if (!known.includes(key)) throw new MutationError(`"${key}" is not a prop of "${node.type}".`);
    if (value === null) delete props[key];
    else props[key] = value;
  }

  return { ...document, nodes: { ...document.nodes, [id]: { ...node, props } } };
}

/**
 * Sets one style property at a breakpoint (`base` for the widest). Null or an empty string removes
 * the key at that breakpoint, and an emptied breakpoint is removed too: it never stores "".
 * The property must be on the allowlist and the value must pass the sanitizer.
 */
export function setStyle(
  document: Document,
  id: NodeId,
  breakpointId: BreakpointId,
  property: string,
  value: string | null,
  state: EditState = 'normal',
  part?: string,
): Document {
  const node = document.nodes[id];
  if (!node) throw new MutationError(`Node "${id}" does not exist.`);
  const trimmed = checkStyleEdit(document, breakpointId, property, value);
  const bucket = bucketFor(document, breakpointId);
  if (!part) {
    return { ...document, nodes: { ...document.nodes, [id]: { ...node, styles: writeStyleValue(node.styles, bucket, state, property, trimmed) } } };
  }

  // A part's styles: an emptied part, and then an emptied `parts`, is removed.
  const parts = { ...node.styles.parts };
  const written = writeStyleValue(parts[part] ?? {}, bucket, state, property, trimmed);
  if (Object.keys(written).length > 0) parts[part] = written;
  else delete parts[part];
  const styles: Styles = { ...node.styles, parts };
  if (Object.keys(parts).length === 0) delete styles.parts;
  return { ...document, nodes: { ...document.nodes, [id]: { ...node, styles } } };
}

/** An element ID (General > ID): a letter, then letters, digits, - or _. Mirrors DocumentRenderer::HTML_ID_PATTERN. */
export const HTML_ID_PATTERN = /^[A-Za-z][A-Za-z0-9_-]*$/;

/** Sets (or with null / '' removes) an element's ID: valid, and unique in the document. */
export function setHtmlId(document: Document, id: NodeId, value: string | null): Document {
  const node = document.nodes[id];
  if (!node) throw new MutationError(`Node "${id}" does not exist.`);
  if (id === document.rootId) throw new MutationError('The page has no ID.');
  const trimmed = value?.trim() ?? '';
  if (trimmed !== '' && !HTML_ID_PATTERN.test(trimmed)) throw new MutationError('An ID starts with a letter, then letters, digits, - or _.');
  const taken = trimmed !== '' && Object.values(document.nodes).some((other) => other.id !== id && other.htmlId === trimmed);
  if (taken) throw new MutationError(`"${trimmed}" is already the ID of another element.`);
  const { htmlId: _previous, ...rest } = node;
  return { ...document, nodes: { ...document.nodes, [id]: trimmed === '' ? rest : { ...rest, htmlId: trimmed } } };
}

/**
 * Sets (or with null / an empty URL removes) an element's link: only on elements that have one,
 * to a safe URL, and never inside or around another link (browsers split nested <a> apart).
 */
export function setLink(document: Document, id: NodeId, link: NodeLink | null): Document {
  const node = document.nodes[id];
  if (!node) throw new MutationError(`Node "${id}" does not exist.`);
  const url = link?.url.trim() ?? '';
  const { link: _previous, ...rest } = node;
  if (url === '') return { ...document, nodes: { ...document.nodes, [id]: rest } };

  if (!getElement(node.type)?.link) throw new MutationError(`"${node.type}" has no link.`);
  if (!isSafeUrl(url)) throw new MutationError('A link is a relative, #, http(s), mailto or tel URL.');
  if (linkedAncestor(document, id) || linkedDescendant(document, id)) throw new MutationError('A link cannot be inside another link.');
  return { ...document, nodes: { ...document.nodes, [id]: { ...rest, link: { url, ...(link?.newTab && { newTab: true }) } } } };
}

function linkedAncestor(document: Document, id: NodeId): boolean {
  for (let current = document.nodes[id]?.parent ?? null; current !== null; current = document.nodes[current]?.parent ?? null) {
    if (document.nodes[current]?.link) return true;
  }
  return false;
}

function linkedDescendant(document: Document, id: NodeId): boolean {
  return (document.nodes[id]?.children ?? []).some((child) => Boolean(document.nodes[child]?.link) || linkedDescendant(document, child));
}

export type LayoutSetting = 'direction' | 'justify' | 'align' | 'gap' | 'columnGap' | 'rowGap' | 'wrap';

/**
 * Sets (or with null removes, to inherit again) a layout setting of a node at a breakpoint. Only
 * the settings its element's layout offers (a Flexbox: direction, gap); the mode stays fixed.
 */
export function setLayout(document: Document, id: NodeId, breakpointId: BreakpointId, key: LayoutSetting, value: string | null): Document {
  const node = document.nodes[id];
  if (!node) throw new MutationError(`Node "${id}" does not exist.`);
  const layout = getElement(node.type)?.layout;
  if (!layout || !layout.settings.includes(key)) throw new MutationError(`"${node.type}" has no layout setting "${key}".`);
  if (!document.breakpoints.some((breakpoint) => breakpoint.id === breakpointId)) throw new MutationError(`Unknown breakpoint "${breakpointId}".`);

  const trimmed = value?.trim() ?? '';
  const allowed = LAYOUT_VALUES[key];
  if (trimmed !== '' && allowed && !allowed.includes(trimmed)) throw new MutationError(`"${trimmed}" is not a flex ${key === 'direction' ? 'direction' : `${key} value`}.`);
  if (trimmed !== '' && !allowed && !isSafeStyleValue(trimmed)) throw new MutationError(`Unsafe value for "${key}".`);

  const bucket = bucketFor(document, breakpointId);
  const values: Record<string, unknown> = { ...node.layout?.[bucket] };
  if (trimmed === '') delete values[key];
  else values[key] = trimmed;
  const next = { ...node.layout } as Record<string, LayoutValues>;
  if (bucket === 'base' || Object.keys(values).length > 0) next[bucket] = values as LayoutValues;
  else delete next[bucket];
  return { ...document, nodes: { ...document.nodes, [id]: { ...node, layout: next as Node['layout'] } } };
}

/** A layout setting as it applies at a breakpoint, and the breakpoint it is set on (desktop-first). */
export function resolveLayout(document: Document, id: NodeId, breakpointId: BreakpointId, key: LayoutSetting): { value: string | undefined; sourceBreakpointId: BreakpointId | undefined } {
  const node = document.nodes[id];
  const index = document.breakpoints.findIndex((breakpoint) => breakpoint.id === breakpointId);
  for (let i = index; i >= 0 && node; i--) {
    const breakpoint = document.breakpoints[i];
    const value = node.layout?.[bucketFor(document, breakpoint.id)]?.[key];
    if (typeof value === 'string') return { value, sourceBreakpointId: breakpoint.id };
    // wrap: true, from older documents, is wrap.
    if (key === 'wrap' && value === true) return { value: 'wrap', sourceBreakpointId: breakpoint.id };
  }
  return { value: undefined, sourceBreakpointId: undefined };
}

/**
 * Checks a style edit (known breakpoint, allowlisted property, safe value) and returns the value
 * to write: trimmed, or null to remove it.
 */
export function checkStyleEdit(document: Document, breakpointId: BreakpointId, property: string, value: string | null): string | null {
  if (!document.breakpoints.some((breakpoint) => breakpoint.id === breakpointId)) {
    throw new MutationError(`Unknown breakpoint "${breakpointId}".`);
  }
  if (!isAllowedStyleProperty(property)) throw new MutationError(`"${property}" is not an allowed style property.`);

  const trimmed = value?.trim() ?? '';
  const safe = property === 'customCss' ? isSafeCustomCss(trimmed) : isSafeStyleValue(trimmed);
  if (trimmed !== '' && !safe) throw new MutationError(property === 'customCss' ? 'Custom CSS takes declarations only (no { } < @ or \\).' : `Unsafe value for "${property}".`);
  return trimmed === '' ? null : trimmed;
}

/**
 * Hides or shows a node at a breakpoint (`hidden: null` removes the setting there, so it inherits
 * again). An emptied breakpoint is removed; the root cannot be hidden.
 */
export function setVisibility(document: Document, id: NodeId, breakpointId: BreakpointId, hidden: boolean | null): Document {
  const node = document.nodes[id];
  if (!node) throw new MutationError(`Node "${id}" does not exist.`);
  if (id === document.rootId) throw new MutationError('The page cannot be hidden.');
  if (!document.breakpoints.some((breakpoint) => breakpoint.id === breakpointId)) {
    throw new MutationError(`Unknown breakpoint "${breakpointId}".`);
  }

  const bucket = bucketFor(document, breakpointId);
  const visibility = { ...node.visibility };
  if (hidden === null) delete visibility[bucket];
  else visibility[bucket] = { hidden };

  const next: Node = { ...node, visibility };
  if (Object.keys(visibility).length === 0) delete next.visibility;

  return { ...document, nodes: { ...document.nodes, [id]: next } };
}

/**
 * A global class id on a node: a cobalt_class post id as a string, or in the editor a temporary
 * id ("tmp_…") until autosave stores the class and replaces it.
 */
export const CLASS_ID_PATTERN = /^([0-9]+|tmp_[a-z0-9]+)$/;

function classesNode(document: Document, id: NodeId): Node {
  const node = document.nodes[id];
  if (!node) throw new MutationError(`Node "${id}" does not exist.`);
  if (id === document.rootId) throw new MutationError('The root node cannot have classes.');
  return node;
}

function withClasses(document: Document, node: Node, classes: string[]): Document {
  return { ...document, nodes: { ...document.nodes, [node.id]: { ...node, classes } } };
}

/**
 * Assigns a class to a node, at `index` in its class list (clamped; default: last, so it wins).
 * A class the node already has is ignored: the document is returned unchanged.
 */
export function addClass(document: Document, id: NodeId, classId: string, index?: number): Document {
  const node = classesNode(document, id);
  if (!CLASS_ID_PATTERN.test(classId)) throw new MutationError(`Invalid class id "${classId}".`);

  const classes = node.classes ?? [];
  if (classes.includes(classId)) return document;

  const at = index === undefined ? classes.length : Math.max(0, Math.min(Math.trunc(index), classes.length));
  return withClasses(document, node, [...classes.slice(0, at), classId, ...classes.slice(at)]);
}

/** Takes a class off a node (the class itself is not deleted). Unchanged when the node does not have it. */
export function removeClass(document: Document, id: NodeId, classId: string): Document {
  const node = classesNode(document, id);
  const classes = node.classes ?? [];
  if (!classes.includes(classId)) return document;
  return withClasses(document, node, classes.filter((existing) => existing !== classId));
}

/** Sets the order of a node's classes. `classIds` must hold exactly the node's classes. */
export function reorderClasses(document: Document, id: NodeId, classIds: string[]): Document {
  const node = classesNode(document, id);
  const classes = node.classes ?? [];

  const sameSet = classIds.length === classes.length && new Set(classIds).size === classIds.length && classIds.every((classId) => classes.includes(classId));
  if (!sameSet) throw new MutationError('A reorder must list exactly the node\'s classes.');
  if (classIds.every((classId, index) => classes[index] === classId)) return document;

  return withClasses(document, node, [...classIds]);
}
