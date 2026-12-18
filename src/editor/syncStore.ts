import { create } from 'zustand';
import * as classesApi from '../api/classesApi';
import {
  DocumentValidationError,
  fetchDocument,
  fetchPublishImpact,
  publishDocument,
  revertDocument,
  saveDocument,
  type PublishImpact,
  type PublishStatus,
} from '../api/documentApi';
import { classChanges, classStateFrom, fromServer, type ClassState } from '../document/classes';
import { emptyDocument } from '../document/emptyDocument';
import { useHistoryStore } from '../document/history';
import { useDocumentStore } from '../document/store';
import type { Document, ValidationError } from '../document/types';
import { useEditorStore } from './editorStore';
import { useLayersStore } from './layersStore';

/** Autosave waits this long after the last change, so a burst of edits is one save. */
export const AUTOSAVE_DELAY = 800;
/** How long "Published ✓" shows. */
export const PUBLISHED_NOTICE = 2000;

export type PublishState = 'idle' | 'publishing' | 'published' | 'error';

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

  /** Whether there is anything to publish, and when it was last published. Refreshed by every save and publish. */
  status: PublishStatus | null;
  publishState: PublishState;
  /** Validator errors (or a single request error) from the last failed publish or revert. */
  publishErrors: ValidationError[];
  /** When the document was published (ms since epoch): the last publish before loading, and each one since. */
  publishEvents: number[];
  /** Saves now if anything is unsaved, waiting for a save in progress. Rejects when it could not save. */
  flush: () => Promise<void>;
  /**
   * Flushes, checks what publishing would change on other pages and, if any shared class changed,
   * asks `confirm`; then publishes. Resolves false when cancelled or failed.
   */
  publish: (confirm: (impact: PublishImpact[]) => Promise<boolean>) => Promise<boolean>;
  /** Flushes, then replaces the preview with the published document (a new, undoable history point). */
  revert: () => Promise<boolean>;
}

let autosaveTimer: ReturnType<typeof setTimeout> | undefined;
let publishedTimer: ReturnType<typeof setTimeout> | undefined;
/** The save in progress, so flush() can wait for it. */
let inflight: Promise<void> | null = null;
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
      const [{ document, history, status }, classes] = await Promise.all([fetchDocument(), fetchClasses()]);
      startEditing(document, history, classes);
      set({ loadStatus: 'ready', status, publishEvents: status?.publishedAt ? [status.publishedAt * 1000] : [] });
      startAutosave();
    } catch (error) {
      set({ loadStatus: 'failed', loadError: error instanceof Error ? error.message : String(error) });
    }
  },

  save: () => saveNow(),

  resetToBlank: () => {
    useDocumentStore.getState().replaceDocument(emptyDocument(), 'Clear page');
    useEditorStore.setState({ selectedId: null, hoveredId: null, activeTarget: 'local' });
  },

  status: null,
  publishState: 'idle',
  publishErrors: [],
  publishEvents: [],

  flush: async () => {
    clearTimeout(autosaveTimer);
    while (inflight) await inflight;
    if (hasUnsavedChanges() || get().saveStatus === 'error') await get().save();
    while (inflight) await inflight;
    if (get().saveStatus === 'error') throw new Error('The latest changes could not be saved.');
  },

  publish: async (confirm) => {
    clearTimeout(publishedTimer);
    set({ publishState: 'publishing', publishErrors: [] });
    try {
      await get().flush();
      const impact = await fetchPublishImpact();
      if (impact.length > 0 && !(await confirm(impact))) {
        set({ publishState: 'idle' });
        return false;
      }
      const result = await publishDocument();
      set((state) => ({
        publishState: 'published',
        status: result.status ?? state.status,
        publishEvents: [...state.publishEvents, result.publishedAt * 1000],
      }));
      publishedTimer = setTimeout(() => set({ publishState: 'idle' }), PUBLISHED_NOTICE);
      return true;
    } catch (error) {
      set({ publishState: 'error', publishErrors: errorsOf(error) });
      return false;
    }
  },

  revert: async () => {
    set({ publishErrors: [] });
    try {
      await get().flush();
      const { document, history, status } = await revertDocument();
      // Classes too: the live page's classes come back if they were deleted in the editor.
      const classes = await fetchClasses();
      // As loaded: the reverted document is the saved one, with its history (undo returns to the draft).
      useDocumentStore.getState().setDocument(document, classes);
      useHistoryStore.getState().hydrate(history, document, classes);
      useLayersStore.getState().reinitialize(document);
      savedHistoryKey = historyKey();
      set({ status: status ?? get().status, publishState: 'idle' });
      return true;
    } catch (error) {
      set({ publishState: 'error', publishErrors: errorsOf(error) });
      return false;
    }
  },
}));

function errorsOf(error: unknown): ValidationError[] {
  return error instanceof DocumentValidationError || error instanceof classesApi.ClassValidationError
    ? error.errors
    : [{ path: '', message: error instanceof Error ? error.message : String(error) }];
}

/** One save; flush() waits on it through `inflight`. */
function saveNow(): Promise<void> {
  if (inflight) return inflight;
  inflight = saveOnce().finally(() => {
    inflight = null;
  });
  return inflight;
}

async function saveOnce(): Promise<void> {
  const set = useSyncStore.setState;
  const get = useSyncStore.getState;
  {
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
      const status = await saveDocument(document, history);
      useDocumentStore.getState().markSaved(document);
      if (status) set({ status });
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
      set({ saveStatus: 'error', saveErrors: errorsOf(error) });
    }
  }
}

export type SaveLabel = 'Saved' | 'Unsaved' | 'Saving…' | 'Error';

export function saveLabel(saveStatus: SyncState['saveStatus'], isDirty: boolean): SaveLabel {
  if (saveStatus === 'saving') return 'Saving…';
  if (saveStatus === 'error') return 'Error';
  return isDirty ? 'Unsaved' : 'Saved';
}
