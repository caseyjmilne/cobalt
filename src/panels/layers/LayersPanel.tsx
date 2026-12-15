import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useDocumentStore } from '../../document/store';
import { useEditorStore } from '../../editor/editorStore';
import { ancestorsOf, useLayersStore } from '../../editor/layersStore';
import { flattenTree } from './flattenTree';
import LayerRow, { ROW_HEIGHT } from './LayerRow';

/** Above this many visible rows, only the rows in view are rendered. */
export const VIRTUALIZE_AFTER = 200;
const OVERSCAN = 10;

export default function LayersPanel() {
  const document = useDocumentStore((state) => state.document);
  const expandedIds = useLayersStore((state) => state.expandedIds);
  const selectedId = useEditorStore((state) => state.selectedId);
  const listRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);

  // Default expansion, once.
  if (!useLayersStore.getState().initialized) {
    useLayersStore.getState().initialize(document);
  }

  const rows = useMemo(() => flattenTree(document, expandedIds), [document, expandedIds]);
  const virtual = rows.length > VIRTUALIZE_AFTER;

  // Canvas (or any) selection: reveal the row by expanding its ancestors.
  useEffect(() => {
    if (selectedId) useLayersStore.getState().expand(ancestorsOf(useDocumentStore.getState().document, selectedId));
  }, [selectedId]);

  // Then scroll it into view once it is in the list.
  const scrolledFor = useRef<string | null>(null);
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!selectedId) {
      scrolledFor.current = null;
      return;
    }
    if (!list || scrolledFor.current === selectedId) return;

    const index = rows.findIndex((row) => row.id === selectedId);
    if (index < 0) return;

    const rowTop = index * ROW_HEIGHT;
    if (rowTop < list.scrollTop) list.scrollTop = rowTop;
    else if (rowTop + ROW_HEIGHT > list.scrollTop + list.clientHeight) list.scrollTop = rowTop + ROW_HEIGHT - list.clientHeight;
    scrolledFor.current = selectedId;
  }, [rows, selectedId]);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const observer = new ResizeObserver(() => setViewportHeight(list.clientHeight));
    observer.observe(list);
    setViewportHeight(list.clientHeight);
    return () => observer.disconnect();
  }, []);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Delete' && event.key !== 'Backspace') return;
    const { selectedId: id, setSelected } = useEditorStore.getState();
    const store = useDocumentStore.getState();
    const node = id ? store.document.nodes[id] : undefined;
    if (!node || node.id === store.document.rootId || node.flags.locked) return;

    event.preventDefault();
    if (store.removeNode(node.id)) setSelected(node.parent);
  };

  const start = virtual ? Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN) : 0;
  const end = virtual ? Math.min(rows.length, Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + OVERSCAN) : rows.length;

  return (
    <section className="cobalt-layers">
      <h2 className="cobalt-panel__title">Layers</h2>
      <div
        ref={listRef}
        className="cobalt-layers__list"
        role="tree"
        aria-label="Layers"
        tabIndex={0}
        onKeyDown={onKeyDown}
        onScroll={(event) => virtual && setScrollTop(event.currentTarget.scrollTop)}
      >
        <div style={virtual ? { position: 'relative', height: rows.length * ROW_HEIGHT } : undefined}>
          {rows.slice(start, end).map((row, offset) => (
            <LayerRow key={row.id} id={row.id} depth={row.depth} top={virtual ? (start + offset) * ROW_HEIGHT : undefined} />
          ))}
        </div>
      </div>
    </section>
  );
}
