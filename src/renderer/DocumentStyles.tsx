import { useEffect, useMemo, useState } from 'react';
import { fontList, loadFontList, stylesheetUrl } from '../fonts/googleFonts';
import { useDocumentStore } from '../document/store';
import { useDragStore } from '../editor/dragStore';
import { useEditorStore } from '../editor/editorStore';
import { cssClassesFor } from './classCss';
import { generateCss } from './generateCss';

const BASE_CSS = [
  'body { margin: 0; }',
  // Editor only: an emptied text keeps a clickable size and shows a placeholder.
  '[data-co-edit]:empty { min-height: 1em; }',
  '[data-co-edit]:empty::before { content: "Type something…"; opacity: 0.4; }',
  '[contenteditable="true"] { outline: none; cursor: text; }',
].join('\n');

/**
 * The canvas CSS: the document with its classes' drafts (names and styles), as preview mode shows it. The
 * canvas overlay keeps the pointer off the page, so the selected element is shown in the state
 * being edited (hover, focus, active) instead.
 */
export default function DocumentStyles() {
  const document = useDocumentStore((state) => state.document);
  const classes = useDocumentStore((state) => state.classes);
  const selectedId = useEditorStore((state) => state.selectedId);
  const activeState = useEditorStore((state) => state.activeState);
  const preview = useDragStore((state) => state.session?.preview ?? null);

  const classStyles = useMemo(() => cssClassesFor(document, classes), [document, classes]);

  const css = useMemo(
    () =>
      generateCss(document, preview ? { [preview.nodeId]: { breakpointId: preview.breakpointId, values: { x: preview.x, y: preview.y } } } : {}, {
        classes: classStyles,
        forcedStates: selectedId && activeState !== 'normal' ? { [selectedId]: activeState } : {},
      }),
    [document, preview, classStyles, selectedId, activeState],
  );

  // The Google fonts the page uses, as the live page loads them: gone as soon as nothing uses one.
  const [fonts, setFonts] = useState(fontList);
  useEffect(() => {
    if (!fonts) void loadFontList().then(setFonts);
  }, [fonts]);
  const fontsUrl = useMemo(() => (fonts ? stylesheetUrl(document, classStyles, fonts) : ''), [document, classStyles, fonts]);

  return (
    <>
      {fontsUrl && <link rel="stylesheet" data-cobalt="fonts" href={fontsUrl} />}
      <style data-cobalt="document">{`${BASE_CSS}\n\n${css}`}</style>
    </>
  );
}
