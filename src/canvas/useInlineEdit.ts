import { useEffect } from 'react';
import { useDocumentStore } from '../document/store';
import type { BreakpointId, NodeId } from '../document/types';
import { useEditorStore } from '../editor/editorStore';
import { handleRichTextKeyDown, handleRichTextPaste } from '../editor/richText';
import { getElement } from '../elements/registry';
import { sanitizeInlineHtml } from '../elements/sanitizeInlineHtml';
import { COMMIT_DELAY } from '../panels/settings/useDraft';

/** The prop an element edits inline on the canvas (its template's inline HTML, or its rich-text prop), if any. */
export function inlineEditProp(type: string): string | undefined {
  return getElement(type)?.inlineEdit;
}

/**
 * Where typing goes: the node's own tag marked data-co-edit for the prop (its template's inline
 * HTML, maybe nested), not one of a child node's; else the node's root (code-rendered elements).
 */
export function editableElement(root: HTMLElement, prop: string): HTMLElement {
  if (root.dataset.coEdit === prop) return root;
  const own = [...root.querySelectorAll<HTMLElement>(`[data-co-edit="${prop}"]`)].find((candidate) => candidate.closest('[data-co-id]') === root);
  return own ?? root;
}

/**
 * Whether a click on this node in the `breakpointId` artboard should start typing into it. Text is
 * the same at every breakpoint, so it is typed in on the base (desktop) artboard only; elsewhere a
 * click just selects.
 */
export function canEditInline(id: NodeId, breakpointId: BreakpointId): boolean {
  const { document } = useDocumentStore.getState();
  const node = document.nodes[id];
  if (document.breakpoints[0]?.id !== breakpointId) return false;
  return node !== undefined && id !== document.rootId && !node.flags.locked && inlineEditProp(node.type) !== undefined;
}

/**
 * Inline text editing for one artboard: while the editor store's `editing` points at a node in
 * this artboard, that element is contenteditable.
 *
 * - Typing updates the document after a pause (so the settings panel follows along); the element
 *   itself is not re-rendered meanwhile (see templateRender), so the caret stays put.
 * - Blur, Escape, a press anywhere in the editor outside the iframe, or the iframe losing focus
 *   ends editing with a final sanitized update. (Focus moving to the parent page does not blur
 *   the element inside the iframe.) Enter inserts a line break, and paste inserts plain text.
 * - Pressing on another node in the iframe ends editing and selects it, starting to edit it if it
 *   is text: one click is enough, as when not editing.
 */
export function useInlineEdit(frameDocument: Document | null, breakpointId: BreakpointId): void {
  const editing = useEditorStore((state) => (state.editing?.breakpointId === breakpointId ? state.editing : null));
  const id = editing?.id;

  useEffect(() => {
    if (!frameDocument || !id) return;

    const node = useDocumentStore.getState().document.nodes[id];
    const prop = node && inlineEditProp(node.type);
    const root = frameDocument.querySelector<HTMLElement>(`[data-co-id="${id}"]`);
    const element = root && prop ? editableElement(root, prop) : null;
    if (!node || !prop || !element) {
      useEditorStore.getState().setEditing(null);
      return;
    }

    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const sync = () => {
      clearTimeout(timer);
      const html = sanitizeInlineHtml(element.innerHTML);
      if (useDocumentStore.getState().document.nodes[id]?.props[prop] !== html) {
        useDocumentStore.getState().updateProps(id, { [prop]: html });
      }
      return html;
    };

    const finish = () => {
      if (done) return;
      done = true;
      element.removeAttribute('contenteditable');
      // Show exactly what is stored, even when sanitizing changed nothing in the props.
      element.innerHTML = sync();
      if (useEditorStore.getState().editing?.id === id) useEditorStore.getState().setEditing(null);
    };

    const onInput = () => {
      clearTimeout(timer);
      timer = setTimeout(sync, COMMIT_DELAY);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        element.blur();
        return;
      }
      handleRichTextKeyDown(event, frameDocument);
    };

    const onPaste = (event: ClipboardEvent) => handleRichTextPaste(event, frameDocument);

    // A press elsewhere in the iframe (it takes the pointer while editing): finish, then select
    // what was pressed, and start editing it right away if it is text.
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (target && element.contains(target)) return;

      const nextId = target?.closest?.<HTMLElement>('[data-co-id]')?.dataset.coId ?? null;
      finish();
      if (!nextId) return;

      useEditorStore.getState().setSelected(nextId);
      if (nextId !== id && canEditInline(nextId, breakpointId)) {
        // Keep focus from moving to the body, which would end the new edit straight away.
        event.preventDefault();
        useEditorStore.getState().setEditing({ id: nextId, breakpointId, point: { x: event.clientX, y: event.clientY } });
      }
    };

    // Presses in the editor page (panels, canvas background) and the iframe losing focus.
    const frameElement = frameDocument.defaultView?.frameElement ?? null;
    const onParentPointerDown = (event: PointerEvent) => {
      if (event.target !== frameElement) finish();
    };
    const frameWindow = frameDocument.defaultView;

    element.setAttribute('contenteditable', 'true');
    window.addEventListener('pointerdown', onParentPointerDown, true);
    frameWindow?.addEventListener('blur', finish);
    element.addEventListener('blur', finish);
    element.addEventListener('input', onInput);
    element.addEventListener('keydown', onKeyDown);
    element.addEventListener('paste', onPaste);
    frameDocument.addEventListener('pointerdown', onPointerDown, true);
    element.focus();
    placeCaret(frameDocument, element, editing?.point);

    return () => {
      element.removeEventListener('blur', finish);
      element.removeEventListener('input', onInput);
      element.removeEventListener('keydown', onKeyDown);
      element.removeEventListener('paste', onPaste);
      frameDocument.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointerdown', onParentPointerDown, true);
      frameWindow?.removeEventListener('blur', finish);
      finish();
    };
    // `editing.point` only matters when editing starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameDocument, id]);
}

/** Puts the caret at the clicked point, or at the end of the text. */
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
