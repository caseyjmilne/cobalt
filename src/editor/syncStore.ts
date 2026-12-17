import { create } from 'zustand';
import { DocumentValidationError, fetchDocument, saveDocument } from '../api/documentApi';
import { emptyDocument } from '../document/emptyDocument';
import { useHistoryStore } from '../document/history';
import { useDocumentStore } from '../document/store';
import type { Document, ValidationError } from '../document/types';
import { useEditorStore } from './editorStore';
import { useLayersStore } from './layersStore';

/** Autosave waits this long after the last change, so a burst of edits is one save. */
export const AUTOSAVE_DELAY = 800;

interface SyncState {
  loadStatus: 'idle' | 'loading' | 'ready' | 'failed';
  loadError: string | null;
  saveStatus: 'idle' | 'saving' | 'error';
  /** Validator errors (or a single request error) from the last failed save. */
  saveErrors: ValidationError[];
  /** GETs the document and its history, loads them, then autosaves every change. Runs once. */
  load: () => Promise<void>;
  /** POSTs the current document now (Ctrl/Cmd+S); autosave calls it too. */
  save: () => Promise<void>;
  /** Dev only: replaces the page with a blank one, as an undoable step (autosaved like any change). */
  resetToBlank: () => void;
}

let autosaveTimer: ReturnType<typeof setTimeout> | undefined;
let stopAutosave: (() => void) | undefined;
/** Which points, and which current point, the server last got. */
let savedHistoryKey = '';

function historyKey(): string {
  const { entries, index } = useHistoryStore.getState();
  return `${entries.map((entry) => entry.id).join(',')}@${index}`;
}

/** Whether there is anything the server does not have: the document or the history. */
export function hasUnsavedChanges(): boolean {
  return useDocumentStore.getState().isDirty || historyKey() !== savedHistoryKey;
}

function scheduleAutosave(): void {
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => void useSyncStore.getState().save(), AUTOSAVE_DELAY);
}

/**
 * Saves after every change (edits, undo, redo), once the user pauses. The history counts too: an
 * undo back to the saved page changes no document, but the redo points it leaves must be saved.
 */
function startAutosave(): void {
  stopAutosave?.();
  savedHistoryKey = historyKey();
  const unsubscribeDocument = useDocumentStore.subscribe((state, previous) => {
    if (state.document !== previous.document && hasUnsavedChanges()) scheduleAutosave();
  });
  const unsubscribeHistory = useHistoryStore.subscribe(() => {
    if (hasUnsavedChanges()) scheduleAutosave();
  });
  stopAutosave = () => {
    unsubscribeDocument();
    unsubscribeHistory();
  };
}

/** Test helper: stops autosaving and forgets a pending save. */
export function resetAutosave(): void {
  clearTimeout(autosaveTimer);
  stopAutosave?.();
  stopAutosave = undefined;
}

function startEditing(document: Document, history: unknown): void {
  useDocumentStore.getState().setDocument(document);
  // Restore points from earlier sessions; without any, history starts at "Opened".
  useHistoryStore.getState().hydrate(history, document);
  useEditorStore.setState({ selectedId: null, hoveredId: null });
  useLayersStore.getState().reinitialize(document);
}

export const useSyncStore = create<SyncState>()((set, get) => ({
  loadStatus: 'idle',
  loadError: null,
  saveStatus: 'idle',
  saveErrors: [],

  load: async () => {
    if (get().loadStatus !== 'idle') return;
    set({ loadStatus: 'loading', loadError: null });
    try {
      const { document, history } = await fetchDocument();
      startEditing(document, history);
      set({ loadStatus: 'ready' });
      startAutosave();
    } catch (error) {
      set({ loadStatus: 'failed', loadError: error instanceof Error ? error.message : String(error) });
    }
  },

  save: async () => {
    if (get().loadStatus !== 'ready') return;
    clearTimeout(autosaveTimer);
    // One save at a time; a change made meanwhile is saved when this one finishes.
    if (get().saveStatus === 'saving') return;
    if (!hasUnsavedChanges() && get().saveStatus !== 'error') return;

    const document = useDocumentStore.getState().document;
    // The history is saved with the document, so restore points survive a reload.
    const history = useHistoryStore.getState().toStored();
    const sentHistoryKey = historyKey();
    set({ saveStatus: 'saving', saveErrors: [] });
    try {
      await saveDocument(document, history);
      useDocumentStore.getState().markSaved(document);
      savedHistoryKey = sentHistoryKey;
      set({ saveStatus: 'idle' });
      if (hasUnsavedChanges()) scheduleAutosave();
    } catch (error) {
      // Not retried on a timer: the next change (or Ctrl/Cmd+S) tries again.
      const saveErrors =
        error instanceof DocumentValidationError
          ? error.errors
          : [{ path: '', message: error instanceof Error ? error.message : String(error) }];
      set({ saveStatus: 'error', saveErrors });
    }
  },

  resetToBlank: () => {
    useDocumentStore.getState().replaceDocument(emptyDocument(), 'Clear page');
    useEditorStore.setState({ selectedId: null, hoveredId: null });
  },
}));

export type SaveLabel = 'Saved' | 'Unsaved' | 'Saving…' | 'Error';

export function saveLabel(saveStatus: SyncState['saveStatus'], isDirty: boolean): SaveLabel {
  if (saveStatus === 'saving') return 'Saving…';
  if (saveStatus === 'error') return 'Error';
  return isDirty ? 'Unsaved' : 'Saved';
}
