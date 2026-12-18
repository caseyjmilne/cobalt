import { create } from 'zustand';
import * as classesApi from '../api/classesApi';
import { DocumentValidationError, fetchDocument, saveDocument } from '../api/documentApi';
import { classChanges, classStateFrom, fromServer, type ClassState } from '../document/classes';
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
  /** GETs the document, its history and the global classes, loads them, then autosaves every change. Runs once. */
  load: () => Promise<void>;
  /**
   * Saves now (Ctrl/Cmd+S); autosave calls it too. In order:
   * 1. created and updated classes, in one class batch (drafts only); temporary ids are then
   *    replaced everywhere with the stored ones;
   * 2. the document and its history;
   * 3. deleted classes, in a second batch: the server refuses to delete a class the stored
   *    document still uses, so this waits for the document.
   */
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

function startEditing(document: Document, history: unknown, classes: ClassState): void {
  useEditorStore.setState({ selectedId: null, hoveredId: null, activeTarget: 'local' });
  useDocumentStore.getState().setDocument(document, classes);
  // Restore points from earlier sessions; without any, history starts at "Opened".
  useHistoryStore.getState().hydrate(history, document, classes);
  useLayersStore.getState().reinitialize(document);
}

/** Every class with its draft styles: the list, then their styles. */
async function fetchClasses(): Promise<ClassState> {
  const list = await classesApi.list();
  return classStateFrom(await classesApi.styles(list.map((item) => item.id)));
}

/** The saved classes after a batch: the stored items in, deleted ones out, ids replaced. */
function savedAfterBatch(saved: ClassState, result: classesApi.ClassBatchResult): ClassState {
  const classes = { ...saved.classes };
  const order = saved.order.filter((id) => !result.deleted.includes(Number(id)));
  for (const id of result.deleted) delete classes[String(id)];
  for (const item of result.classes) {
    const id = String(item.id);
    if (!classes[id]) order.push(id);
    classes[id] = fromServer(item);
  }
  order.sort((a, b) => classes[a].order - classes[b].order || Number(a) - Number(b));
  return { classes, order };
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
      const [{ document, history }, classes] = await Promise.all([fetchDocument(), fetchClasses()]);
      startEditing(document, history, classes);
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

    const store = useDocumentStore.getState();
    let document = store.document;
    const changes = classChanges(store.classes, store.savedClasses);
    set({ saveStatus: 'saving', saveErrors: [] });
    try {
      // 1. New and changed classes first: the document may use them.
      if (changes.created.length > 0 || changes.updated.length > 0) {
        const result = await classesApi.batch({ created: changes.created, updated: changes.updated });
        const { savedClasses } = useDocumentStore.getState();
        useDocumentStore.getState().markClassesSaved(savedAfterBatch(savedClasses, result));
        document = useDocumentStore.getState().applyClassIdMap(result.idMap, document);
      }

      // 2. The document. The history is saved with it, so restore points survive a reload.
      const history = useHistoryStore.getState().toStored();
      const sentHistoryKey = historyKey();
      await saveDocument(document, history);
      useDocumentStore.getState().markSaved(document);
      savedHistoryKey = sentHistoryKey;

      // 3. Deleted classes, once the stored document no longer uses them.
      if (changes.deleted.length > 0) {
        const result = await classesApi.batch({ deleted: changes.deleted });
        useDocumentStore.getState().markClassesSaved(savedAfterBatch(useDocumentStore.getState().savedClasses, result));
      }

      set({ saveStatus: 'idle' });
      if (hasUnsavedChanges()) scheduleAutosave();
    } catch (error) {
      // Not retried on a timer: the next change (or Ctrl/Cmd+S) tries again.
      const saveErrors =
        error instanceof DocumentValidationError || error instanceof classesApi.ClassValidationError
          ? error.errors
          : [{ path: '', message: error instanceof Error ? error.message : String(error) }];
      set({ saveStatus: 'error', saveErrors });
    }
  },

  resetToBlank: () => {
    useDocumentStore.getState().replaceDocument(emptyDocument(), 'Clear page');
    useEditorStore.setState({ selectedId: null, hoveredId: null, activeTarget: 'local' });
  },
}));

export type SaveLabel = 'Saved' | 'Unsaved' | 'Saving…' | 'Error';

export function saveLabel(saveStatus: SyncState['saveStatus'], isDirty: boolean): SaveLabel {
  if (saveStatus === 'saving') return 'Saving…';
  if (saveStatus === 'error') return 'Error';
  return isDirty ? 'Unsaved' : 'Saved';
}
