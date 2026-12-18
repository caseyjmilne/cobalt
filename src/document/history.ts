import { create } from 'zustand';
import type { ClassState } from './classes';
import type { Document } from './types';

/**
 * Undo/redo storage: a list of restore points, each holding the whole document as it was after
 * that step, plus the index of the current point.
 *
 * Documents are immutable and a change copies only the nodes it touches, so consecutive points
 * share every unchanged node: storing the full tree per step is cheap.
 */
export interface HistoryEntry {
  id: number;
  /** What the step did, e.g. "Add Text" or "Set font size on Title". */
  label: string;
  /** When the step was recorded (ms since epoch); updated when later edits merge into it. */
  at: number;
  /** The document after this step. */
  document: Document;
  /**
   * The global classes after this step. Kept in this session only: points restored from the
   * server have none, and jumping to them leaves the classes as they are.
   */
  classes?: ClassState;
  /** Steps with the same key in quick succession merge into one (typing, dragging, nudging). */
  mergeKey?: string;
}

/** The history as stored on the server (see includes/Document/DocumentHistory.php). */
export interface StoredHistory {
  entries: Array<Pick<HistoryEntry, 'id' | 'label' | 'at' | 'document'>>;
  index: number;
}

/** Edits with the same merge key within this time become one step. */
export const MERGE_WINDOW = 2000;
/** The oldest points are dropped beyond this many. */
export const MAX_ENTRIES = 10;

interface HistoryState {
  entries: HistoryEntry[];
  /** The current point. Entries after it can be redone. */
  index: number;
  /** Starts a new history with one point, e.g. when a document is loaded. */
  reset: (document: Document, label?: string, classes?: ClassState) => void;
  /** Adds a point after the current one, dropping any redo points. */
  record: (document: Document, label: string, mergeKey?: string, now?: number, classes?: ClassState) => void;
  /** Moves to a point and returns it, or null if there is no such point. */
  jumpTo: (index: number) => HistoryEntry | null;
  /** Rewrites every point's document and classes, e.g. to replace temporary class ids after a save. */
  rewrite: (document: (document: Document) => Document, classes: (classes: ClassState) => ClassState, mergeKey?: (key: string) => string) => void;
  /** The history to store: without merge keys, which only matter within a session. */
  toStored: () => StoredHistory;
  /**
   * Restores a stored history for `document` (the loaded page). The current point becomes that
   * document exactly. Returns false, leaving the history as is, when the stored one is unusable.
   */
  hydrate: (stored: unknown, document: Document, classes?: ClassState) => boolean;
}

let nextId = 1;

export const useHistoryStore = create<HistoryState>()((set, get) => ({
  entries: [],
  index: -1,

  reset: (document, label = 'Opened', classes) =>
    set({ entries: [{ id: nextId++, label, at: Date.now(), document, classes }], index: 0 }),

  record: (document, label, mergeKey, now = Date.now(), classes) => {
    const { entries, index } = get();
    const kept = entries.slice(0, index + 1);
    const last = kept[kept.length - 1];

    // Merge into the current point: same target, still going (and never into the first point).
    if (mergeKey && last && kept.length > 1 && last.mergeKey === mergeKey && now - last.at < MERGE_WINDOW) {
      kept[kept.length - 1] = { ...last, document, classes, at: now };
      set({ entries: kept, index: kept.length - 1 });
      return;
    }

    kept.push({ id: nextId++, label, at: now, document, classes, mergeKey });
    const trimmed = kept.length > MAX_ENTRIES ? kept.slice(kept.length - MAX_ENTRIES) : kept;
    set({ entries: trimmed, index: trimmed.length - 1 });
  },

  toStored: () => ({
    entries: get().entries.map(({ id, label, at, document }) => ({ id, label, at, document })),
    index: get().index,
  }),

  rewrite: (rewriteDocument, rewriteClasses, rewriteMergeKey) =>
    set({
      entries: get().entries.map((entry) => ({
        ...entry,
        document: rewriteDocument(entry.document),
        classes: entry.classes && rewriteClasses(entry.classes),
        mergeKey: entry.mergeKey && rewriteMergeKey ? rewriteMergeKey(entry.mergeKey) : entry.mergeKey,
      })),
    }),

  hydrate: (stored, document, classes) => {
    if (!isStoredHistory(stored)) return false;

    const entries: HistoryEntry[] = stored.entries.slice(-MAX_ENTRIES).map((entry) => ({ ...entry }));
    const index = Math.min(entries.length - 1, Math.max(0, stored.index - (stored.entries.length - entries.length)));
    entries[index] = { ...entries[index], document, classes };
    nextId = Math.max(nextId, ...entries.map((entry) => entry.id + 1));

    set({ entries, index });
    return true;
  },

  jumpTo: (target) => {
    const { entries } = get();
    if (target < 0 || target >= entries.length) return null;
    set({ index: target });
    return entries[target];
  },
}));

export const selectCanUndo = (state: HistoryState): boolean => state.index > 0;
export const selectCanRedo = (state: HistoryState): boolean => state.index < state.entries.length - 1;

function isStoredHistory(value: unknown): value is StoredHistory {
  if (!value || typeof value !== 'object') return false;
  const { entries, index } = value as Partial<StoredHistory>;
  return (
    Array.isArray(entries) &&
    entries.length > 0 &&
    typeof index === 'number' &&
    Number.isInteger(index) &&
    index >= 0 &&
    index < entries.length &&
    entries.every(
      (entry) =>
        entry !== null &&
        typeof entry === 'object' &&
        typeof entry.id === 'number' &&
        typeof entry.label === 'string' &&
        typeof entry.at === 'number' &&
        entry.document !== null &&
        typeof entry.document === 'object' &&
        typeof entry.document.nodes === 'object',
    )
  );
}
