import { useMemo } from 'react';
import { useDocumentStore } from '../document/store';
import type { Styles } from '../document/types';
import { useDragStore } from '../editor/dragStore';
import { useEditorStore } from '../editor/editorStore';
import { generateCss } from './generateCss';

const BASE_CSS = [
  'body { margin: 0; }',
  // Editor only: an emptied text keeps a clickable size and shows a placeholder.
  '[data-co-type="text"]:empty { min-height: 1em; }',
  '[data-co-type="text"]:empty::before { content: "Type something…"; opacity: 0.4; }',
  '[contenteditable="true"] { outline: none; cursor: text; }',
].join('\n');

/**
 * The canvas CSS: the document with its classes' draft styles, as preview mode shows it. The
 * canvas overlay keeps the pointer off the page, so the selected element is shown in the state
 * being edited (hover, focus, active) instead.
 */
export default function DocumentStyles() {
  const document = useDocumentStore((state) => state.document);
  const classes = useDocumentStore((state) => state.classes);
  const selectedId = useEditorStore((state) => state.selectedId);
  const activeState = useEditorStore((state) => state.activeState);
  const preview = useDragStore((state) => state.session?.preview ?? null);

  const classStyles = useMemo(() => {
    const styles: Record<string, Styles> = {};
    for (const [id, item] of Object.entries(classes.classes)) styles[id] = item.styles;
    return styles;
  }, [classes]);

  const css = useMemo(
    () =>
      generateCss(document, preview ? { [preview.nodeId]: { breakpointId: preview.breakpointId, values: { x: preview.x, y: preview.y } } } : {}, {
        classes: classStyles,
        forcedStates: selectedId && activeState !== 'normal' ? { [selectedId]: activeState } : {},
      }),
    [document, preview, classStyles, selectedId, activeState],
  );

  return <style data-cobalt="document">{`${BASE_CSS}\n\n${css}`}</style>;
}
