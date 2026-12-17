import { useMemo } from 'react';
import { useDocumentStore } from '../document/store';
import { useDragStore } from '../editor/dragStore';
import { generateCss } from './generateCss';

const BASE_CSS = [
  'body { margin: 0; }',
  // Editor only: an emptied text keeps a clickable size and shows a placeholder.
  '[data-pb-type="text"]:empty { min-height: 1em; }',
  '[data-pb-type="text"]:empty::before { content: "Type something…"; opacity: 0.4; }',
  '[contenteditable="true"] { outline: none; cursor: text; }',
].join('\n');

export default function DocumentStyles() {
  const document = useDocumentStore((state) => state.document);
  const preview = useDragStore((state) => state.session?.preview ?? null);
  const css = useMemo(
    () => generateCss(document, preview ? { [preview.nodeId]: { breakpointId: preview.breakpointId, values: { x: preview.x, y: preview.y } } } : {}),
    [document, preview],
  );

  return <style data-cobalt="document">{`${BASE_CSS}\n\n${css}`}</style>;
}
