import type { ClassItem } from '../api/classesApi';
import { isAllowedStyleProperty, isSafeStyleValue } from './styleSafety';
import type { Styles, StyleValues } from './types';

/**
 * Global classes in the editor: every class (id → class) and their order. Immutable like the
 * document, so history points share unchanged classes and `===` tells what changed.
 *
 * Ids are strings, as on nodes ("12"). A class created in the editor has a temporary id
 * ("tmp_…") until autosave stores it and the server's idMap replaces it everywhere.
 */
export interface EditorClass {
  id: string;
  /** Without the leading dot: [a-z0-9_-], 1–64 characters, unique. */
  name: string;
  /** Position among all classes (menu_order on the server). */
  order: number;
  /** Same shape as node styles: base, breakpoint ids, states. */
  styles: Styles;
}

export interface ClassState {
  classes: Record<string, EditorClass>;
  /** Every class id, in order. */
  order: string[];
}

export const EMPTY_CLASS_STATE: ClassState = { classes: {}, order: [] };

export const CLASS_NAME_PATTERN = /^[a-z0-9_-]+$/;
export const CLASS_NAME_MAX_LENGTH = 64;
export const TEMP_CLASS_ID_PATTERN = /^tmp_[a-z0-9]+$/;

/** Thrown by the class functions below; the store turns it into a `false`/`null` result. */
export class ClassError extends Error {}

/** Class state from the server's items (numeric ids), in order. */
export function classStateFrom(items: ClassItem[]): ClassState {
  const sorted = [...items].sort((a, b) => a.order - b.order || a.id - b.id);
  const classes: Record<string, EditorClass> = {};
  for (const item of sorted) classes[String(item.id)] = fromServer(item);
  return { classes, order: sorted.map((item) => String(item.id)) };
}

export function fromServer(item: ClassItem): EditorClass {
  return { id: String(item.id), name: item.name, order: item.order, styles: emptyObjectsOut(item.styles ?? {}) };
}

/** "  .card " → "card": as stored. */
export function cleanClassName(name: string): string {
  return name.trim().replace(/^\.+/, '');
}

/** Why a (cleaned) name is not valid, or null. Uniqueness is checked separately. */
export function classNameError(name: string): string | null {
  if (name === '') return 'A class needs a name.';
  if (name.length > CLASS_NAME_MAX_LENGTH) return `Class names are at most ${CLASS_NAME_MAX_LENGTH} characters.`;
  if (!CLASS_NAME_PATTERN.test(name)) return 'Class names may only use lowercase letters, digits, - and _.';
  return null;
}

export function classByName(state: ClassState, name: string): EditorClass | undefined {
  return Object.values(state.classes).find((item) => item.name === name);
}

let tempCounter = 0;

export function createTempClassId(state: ClassState): string {
  let id: string;
  do id = `tmp_${Date.now().toString(36)}${(tempCounter++).toString(36)}`;
  while (state.classes[id]);
  return id;
}

function checkedName(state: ClassState, name: string, exceptId?: string): string {
  const cleaned = cleanClassName(name);
  const error = classNameError(cleaned);
  if (error) throw new ClassError(error);
  const existing = classByName(state, cleaned);
  if (existing && existing.id !== exceptId) throw new ClassError(`There is already a class named "${cleaned}".`);
  return cleaned;
}

function existing(state: ClassState, id: string): EditorClass {
  const item = state.classes[id];
  if (!item) throw new ClassError(`There is no class "${id}".`);
  return item;
}

/** A new class at the end, with a temporary id. */
export function createClass(state: ClassState, name: string): { state: ClassState; id: string } {
  const cleaned = checkedName(state, name);
  const id = createTempClassId(state);
  const order = Math.max(-1, ...Object.values(state.classes).map((item) => item.order)) + 1;
  return {
    id,
    state: { classes: { ...state.classes, [id]: { id, name: cleaned, order, styles: {} } }, order: [...state.order, id] },
  };
}

/** "card" → "card-copy", then "card-copy-2", … (kept within the length limit). */
export function copyName(state: ClassState, name: string): string {
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? '-copy' : `-copy-${n}`;
    const candidate = name.slice(0, CLASS_NAME_MAX_LENGTH - suffix.length) + suffix;
    if (!classByName(state, candidate)) return candidate;
  }
}

/** A copy of a class (name "<name>-copy", same styles), at the end, with a temporary id. */
export function duplicateClass(state: ClassState, id: string): { state: ClassState; id: string } {
  const item = existing(state, id);
  const created = createClass(state, copyName(state, item.name));
  return { id: created.id, state: withClassStyles(created.state, created.id, structuredClone(item.styles)) };
}

export function renameClass(state: ClassState, id: string, name: string): ClassState {
  const item = existing(state, id);
  const cleaned = checkedName(state, name, id);
  if (cleaned === item.name) return state;
  return { ...state, classes: { ...state.classes, [id]: { ...item, name: cleaned } } };
}

export function deleteClass(state: ClassState, id: string): ClassState {
  existing(state, id);
  const { [id]: _deleted, ...classes } = state.classes;
  return { classes, order: state.order.filter((classId) => classId !== id) };
}

/** Replaces a class's styles. Every property must be on the allowlist and every value safe. */
export function setClassStyles(state: ClassState, id: string, styles: Styles): ClassState {
  const item = existing(state, id);
  checkStyles(styles);
  if (sameStyles(item.styles, styles)) return state;
  return withClassStyles(state, id, styles);
}

export function withClassStyles(state: ClassState, id: string, styles: Styles): ClassState {
  const item = existing(state, id);
  return { ...state, classes: { ...state.classes, [id]: { ...item, styles } } };
}

function checkStyles(styles: Styles): void {
  const checkValues = (values: unknown) => {
    if (!values || typeof values !== 'object') throw new ClassError('Styles must be objects.');
    for (const [property, value] of Object.entries(values as StyleValues)) {
      if (!isAllowedStyleProperty(property)) throw new ClassError(`"${property}" is not an allowed style property.`);
      if (typeof value !== 'string' || !isSafeStyleValue(value)) throw new ClassError(`Unsafe value for "${property}".`);
    }
  };
  for (const [bucket, values] of Object.entries(styles)) {
    if (bucket !== 'states') {
      checkValues(values);
      continue;
    }
    for (const stateStyles of Object.values(values ?? {})) {
      for (const stateValues of Object.values(stateStyles ?? {})) checkValues(stateValues);
    }
  }
}

/**
 * Moves a class in the site-wide order (later wins in the CSS): just before `beforeId`, or last
 * when null. Positions are renumbered 0..n-1; classes whose position does not change are kept.
 */
export function moveClass(state: ClassState, id: string, beforeId: string | null): ClassState {
  existing(state, id);
  if (beforeId !== null) existing(state, beforeId);
  if (beforeId === id) return state;

  const order = state.order.filter((classId) => classId !== id);
  order.splice(beforeId === null ? order.length : order.indexOf(beforeId), 0, id);
  if (order.every((classId, index) => state.order[index] === classId) && order.every((classId, index) => state.classes[classId].order === index)) return state;

  const classes = { ...state.classes };
  order.forEach((classId, index) => {
    if (classes[classId].order !== index) classes[classId] = { ...classes[classId], order: index };
  });
  return { classes, order };
}

/** Ids replaced after a save (temporary → saved). Unchanged classes are kept as they are. */
export function replaceClassIdsInState(state: ClassState, idMap: Record<string, number>): ClassState {
  if (!state.order.some((id) => id in idMap)) return state;
  const classes: Record<string, EditorClass> = {};
  for (const [id, item] of Object.entries(state.classes)) {
    const saved = id in idMap ? String(idMap[id]) : id;
    classes[saved] = saved === id ? item : { ...item, id: saved };
  }
  return { classes, order: state.order.map((id) => (id in idMap ? String(idMap[id]) : id)) };
}

/** What a class save must send to make the server's classes (`saved`) match the editor's (`local`). */
export interface ClassChanges {
  created: Array<{ tempId: string; name: string; styles: Styles }>;
  updated: Array<{ id: number; name?: string; styles?: Styles; order?: number }>;
  deleted: number[];
}

/**
 * Created: in the editor only (a temporary id, or a deleted class brought back by undo, which is
 * stored again under a new id). Updated: name or styles differ. Deleted: on the server only.
 */
export function classChanges(local: ClassState, saved: ClassState): ClassChanges {
  const changes: ClassChanges = { created: [], updated: [], deleted: [] };
  if (local === saved) return changes;

  for (const id of local.order) {
    const item = local.classes[id];
    const before = saved.classes[id];
    if (!before) {
      changes.created.push({ tempId: id, name: item.name, styles: item.styles });
    } else if (item !== before) {
      const update: ClassChanges['updated'][number] = { id: Number(id) };
      if (item.name !== before.name) update.name = item.name;
      if (!sameStyles(item.styles, before.styles)) update.styles = item.styles;
      if (item.order !== before.order) update.order = item.order;
      if (update.name !== undefined || update.styles !== undefined || update.order !== undefined) changes.updated.push(update);
    }
  }
  for (const id of saved.order) {
    if (!local.classes[id]) changes.deleted.push(Number(id));
  }
  return changes;
}

export function hasClassChanges(changes: ClassChanges): boolean {
  return changes.created.length > 0 || changes.updated.length > 0 || changes.deleted.length > 0;
}

/** Deep equality of styles, ignoring key order and empty objects. */
export function sameStyles(a: Styles, b: Styles): boolean {
  return canonical(a) === canonical(b);
}

function canonical(value: unknown): string {
  if (!value || typeof value !== 'object') return JSON.stringify(value);
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, child]) => !(child && typeof child === 'object' && canonical(child) === '{}'))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`;
}

/** The server may send [] for an empty object (PHP); styles are objects throughout. */
function emptyObjectsOut(styles: Styles): Styles {
  return Array.isArray(styles) ? {} : styles;
}
