import { useEffect } from 'react';
import { useDocumentStore } from '../document/store';
import type { BreakpointId } from '../document/types';
import { useEditorStore } from '../editor/editorStore';
import { getElement } from '../elements/registry';
import { sanitizeInlineHtml } from '../elements/sanitizeInlineHtml';

/** The prop an element edits inline on the canvas (its `canvas-text` control), if any. */
export function inlineEditProp(type: string): string | undefined {
  return getElement(type)?.controls.content.find((control) => control.control === 'canvas-text')?.key;
}

/**
 * Inline text editing for one artboard: while the editor store's `editing` points at a node in
 * this artboard, that element is contenteditable. Blur or Escape commits the sanitized HTML as a
 * single props update; Enter inserts a line break.
 */
export function useInlineEdit(frameDocument: Document | null, breakpointId: BreakpointId): void {
  const editing = useEditorStore((state) => (state.editing?.breakpointId === breakpointId ? state.editing : null));
  const id = editing?.id;

  useEffect(() => {
    if (!frameDocument || !id) return;

    const node = useDocumentStore.getState().document.nodes[id];
    const prop = node && inlineEditProp(node.type);
    const element = frameDocument.querySelector<HTMLElement>(`[data-pb-id="${id}"]`);
    if (!node || !prop || !element) {
      useEditorStore.getState().setEditing(null);
      return;
    }

    let done = false;
    const commit = () => {
      if (done) return;
      done = true;
      element.removeAttribute('contenteditable');

      const html = sanitizeInlineHtml(element.innerHTML);
      // Show exactly what is stored, even when sanitizing changed nothing in the props.
      element.innerHTML = html;
      if (useDocumentStore.getState().document.nodes[id]?.props[prop] !== html) {
        useDocumentStore.getState().updateProps(id, { [prop]: html });
      }
      if (useEditorStore.getState().editing?.id === id) useEditorStore.getState().setEditing(null);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        element.blur();
      } else if (event.key === 'Enter') {
        // A <br>, not the <div> browsers insert by default.
        event.preventDefault();
        frameDocument.execCommand('insertLineBreak');
      }
    };

    element.setAttribute('contenteditable', 'true');
    element.addEventListener('blur', commit);
    element.addEventListener('keydown', onKeyDown);
    element.focus();
    placeCaret(frameDocument, element, editing?.point);

    return () => {
      element.removeEventListener('blur', commit);
      element.removeEventListener('keydown', onKeyDown);
      commit();
    };
    // `editing.point` only matters when editing starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameDocument, id]);
}

/** Puts the caret at the double-clicked point, or at the end of the text. */
function placeCaret(frameDocument: Document, element: HTMLElement, point?: { x: number; y: number }): void {
  const selection = frameDocument.getSelection();
  if (!selection) return;

  const doc = frameDocument as Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null };
  let range = point && doc.caretRangeFromPoint ? doc.caretRangeFromPoint(point.x, point.y) : null;
  if (!range || !element.contains(range.startContainer)) {
    range = frameDocument.createRange();
    range.selectNodeContents(element);
    range.collapse(false);
  }

  selection.removeAllRanges();
  selection.addRange(range);
}
