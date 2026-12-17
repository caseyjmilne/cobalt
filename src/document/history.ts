import { create } from 'zustand';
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
  /** Steps with the same key in quick succession merge into one (typing, dragging, nudging). */
  mergeKey?: string;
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
  reset: (document: Document, label?: string) => void;
  /** Adds a point after the current one, dropping any redo points. */
  record: (document: Document, label: string, mergeKey?: string, now?: number) => void;
  /** Moves to a point and returns its document, or null if there is no such point. */
  jumpTo: (index: number) => Document | null;
}

let nextId = 1;

export const useHistoryStore = create<HistoryState>()((set, get) => ({
  entries: [],
  index: -1,

  reset: (document, label = 'Opened') =>
    set({ entries: [{ id: nextId++, label, at: Date.now(), document }], index: 0 }),

  record: (document, label, mergeKey, now = Date.now()) => {
    const { entries, index } = get();
    const kept = entries.slice(0, index + 1);
    const last = kept[kept.length - 1];

    // Merge into the current point: same target, still going (and never into the first point).
    if (mergeKey && last && kept.length > 1 && last.mergeKey === mergeKey && now - last.at < MERGE_WINDOW) {
      kept[kept.length - 1] = { ...last, document, at: now };
      set({ entries: kept, index: kept.length - 1 });
      return;
    }

    kept.push({ id: nextId++, label, at: now, document, mergeKey });
    const trimmed = kept.length > MAX_ENTRIES ? kept.slice(kept.length - MAX_ENTRIES) : kept;
    set({ entries: trimmed, index: trimmed.length - 1 });
  },

  jumpTo: (target) => {
    const { entries } = get();
    if (target < 0 || target >= entries.length) return null;
    set({ index: target });
    return entries[target].document;
  },
}));

export const selectCanUndo = (state: HistoryState): boolean => state.index > 0;
export const selectCanRedo = (state: HistoryState): boolean => state.index < state.entries.length - 1;
