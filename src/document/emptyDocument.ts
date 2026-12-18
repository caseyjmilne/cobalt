import type { Document } from './types';

/** A blank page: the root only. Mirrors Document::emptyDocument() in PHP. */
export function emptyDocument(): Document {
  return {
    schemaVersion: 1,
    rootId: 'root',
    breakpoints: [
      { id: 'desktop', label: 'Desktop', width: 1440, maxWidth: null },
      { id: 'tablet', label: 'Tablet', width: 834, maxWidth: 1024 },
      { id: 'mobile', label: 'Mobile', width: 390, maxWidth: 767 },
    ],
    nodes: {
      root: {
        id: 'root',
        type: 'root',
        parent: null,
        children: [],
        classes: [],
        props: {},
        layout: { base: { mode: 'flow' } },
        styles: {},
        bindings: {},
        flags: { hidden: false, locked: false },
      },
    },
  };
}
