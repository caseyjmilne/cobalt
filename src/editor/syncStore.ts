import { create } from 'zustand';
import minimal from '../../tests/fixtures/documents/minimal.json';
import { DocumentValidationError, fetchDocument, saveDocument } from '../api/documentApi';
import { useDocumentStore } from '../document/store';
import type { Document, ValidationError } from '../document/types';
import { useEditorStore } from './editorStore';
import { useLayersStore } from './layersStore';

interface SyncState {
  loadStatus: 'idle' | 'loading' | 'ready' | 'failed';
  loadError: string | null;
  saveStatus: 'idle' | 'saving' | 'error';
  /** Validator errors (or a single request error) from the last failed save. */
  saveErrors: ValidationError[];
  /** GETs the document and loads it into the store. Runs once. */
  load: () => Promise<void>;
  /** POSTs the current document. */
  save: () => Promise<void>;
  /** Dev only: loads minimal.json, marked unsaved. Does not save. */
  resetToFixture: () => void;
}

function replaceDocument(document: Document, dirty: boolean): void {
  useDocumentStore.getState().setDocument(document, { dirty });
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
      replaceDocument(await fetchDocument(), false);
      set({ loadStatus: 'ready' });
    } catch (error) {
      set({ loadStatus: 'failed', loadError: error instanceof Error ? error.message : String(error) });
    }
  },

  save: async () => {
    if (get().saveStatus === 'saving' || get().loadStatus !== 'ready') return;

    const document = useDocumentStore.getState().document;
    set({ saveStatus: 'saving', saveErrors: [] });
    try {
      await saveDocument(document);
      useDocumentStore.getState().markSaved(document);
      set({ saveStatus: 'idle' });
    } catch (error) {
      const saveErrors =
        error instanceof DocumentValidationError
          ? error.errors
          : [{ path: '', message: error instanceof Error ? error.message : String(error) }];
      set({ saveStatus: 'error', saveErrors });
    }
  },

  resetToFixture: () => replaceDocument(structuredClone(minimal) as Document, true),
}));

export type SaveLabel = 'Saved' | 'Unsaved' | 'Saving…' | 'Error';

export function saveLabel(saveStatus: SyncState['saveStatus'], isDirty: boolean): SaveLabel {
  if (saveStatus === 'saving') return 'Saving…';
  if (saveStatus === 'error') return 'Error';
  return isDirty ? 'Unsaved' : 'Saved';
}
