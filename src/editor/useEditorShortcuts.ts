import { useEffect } from 'react';
import { useDocumentStore } from '../document/store';
import { useEditorStore } from './editorStore';
import { hasUnsavedChanges, useSyncStore } from './syncStore';

/** Whether keyboard focus is in something that has its own text undo. */
function isTextField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** After undo or redo, drop a selection that points at a node that no longer exists. */
function keepSelectionValid(): void {
  const { selectedId, hoveredId } = useEditorStore.getState();
  const { nodes } = useDocumentStore.getState().document;
  if (selectedId && !nodes[selectedId]) useEditorStore.getState().setSelected(null);
  if (hoveredId && !nodes[hoveredId]) useEditorStore.getState().setHovered(null);
}

export function undo(): boolean {
  const done = useDocumentStore.getState().undo();
  keepSelectionValid();
  return done;
}

export function redo(): boolean {
  const done = useDocumentStore.getState().redo();
  keepSelectionValid();
  return done;
}

export function restore(index: number): boolean {
  const done = useDocumentStore.getState().restore(index);
  keepSelectionValid();
  return done;
}

/**
 * Editor keyboard shortcuts:
 * - Ctrl/Cmd+Z undo; Ctrl/Cmd+Shift+Z and Ctrl+Y redo (not while typing in a field, which keeps
 *   its own text undo).
 * - Ctrl/Cmd+S saves now (autosave does it anyway after a pause).
 * - Leaving the page with unsaved changes asks first.
 */
export function useEditorShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      if (!mod || event.altKey) return;
      const key = event.key.toLowerCase();

      if (key === 's') {
        event.preventDefault();
        void useSyncStore.getState().save();
        return;
      }

      if (isTextField(event.target)) return;

      if (key === 'z' && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if ((key === 'z' && event.shiftKey) || (key === 'y' && event.ctrlKey && !event.shiftKey)) {
        event.preventDefault();
        redo();
      }
    };

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      const unsaved = hasUnsavedChanges() || useSyncStore.getState().saveStatus === 'saving';
      if (!unsaved) return;
      event.preventDefault();
      // Older browsers need returnValue set to show the prompt.
      event.returnValue = '';
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, []);
}
