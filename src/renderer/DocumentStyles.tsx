import { useMemo } from 'react';
import { useDocumentStore } from '../document/store';
import { generateCss } from './generateCss';

const BASE_CSS = 'body { margin: 0; }';

export default function DocumentStyles() {
  const document = useDocumentStore((state) => state.document);
  const css = useMemo(() => generateCss(document), [document]);

  return <style data-cobalt="document">{`${BASE_CSS}\n\n${css}`}</style>;
}
