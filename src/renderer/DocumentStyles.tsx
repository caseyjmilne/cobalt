import { useMemo } from 'react';
import { useDocumentStore } from '../document/store';
import { useDragStore } from '../editor/dragStore';
import { generateCss } from './generateCss';

const BASE_CSS = 'body { margin: 0; }';

export default function DocumentStyles() {
  const document = useDocumentStore((state) => state.document);
  const preview = useDragStore((state) => state.session?.preview ?? null);
  const css = useMemo(
    () => generateCss(document, preview ? { [preview.nodeId]: { x: preview.x, y: preview.y } } : {}),
    [document, preview],
  );

  return <style data-cobalt="document">{`${BASE_CSS}\n\n${css}`}</style>;
}
