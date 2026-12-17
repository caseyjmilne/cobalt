import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { isContainer } from '../../document/mutations';
import { useDocumentStore } from '../../document/store';
import { useEditorStore } from '../../editor/editorStore';
import { ancestorsOf, useLayersStore } from '../../editor/layersStore';
import { flattenTree } from './flattenTree';
import { resolveLayerDrop, zoneAt } from './layerDrop';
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
  const dropAtEnd = useLayersStore((state) => state.drag?.started === true && state.drag.target?.id === document.rootId);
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

  useLayerDrag(listRef);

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
    <section className="cobalt-layers" aria-label="Layers">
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
        <div style={{ position: 'relative', height: virtual ? rows.length * ROW_HEIGHT : undefined }}>
          {rows.slice(start, end).map((row, offset) => (
            <LayerRow key={row.id} id={row.id} depth={row.depth} top={virtual ? (start + offset) * ROW_HEIGHT : undefined} />
          ))}
          {dropAtEnd && <div className="cobalt-layers__drop-end" style={{ top: rows.length * ROW_HEIGHT }} />}
        </div>
        {rows.length === 0 && <p className="cobalt-layers__empty">Drag elements onto the page to add them.</p>}
      </div>
    </section>
  );
}

/** Pointer travel (px) before a press on a row becomes a drag. */
const DRAG_THRESHOLD = 4;

/** Runs a row drag started by LayerRow: tracks the row under the pointer and moves the node on drop. */
function useLayerDrag(listRef: React.RefObject<HTMLDivElement | null>) {
  const active = useLayersStore((state) => state.drag !== null);

  useEffect(() => {
    if (!active) return;

    const onMove = (event: PointerEvent) => {
      const { drag, updateDrag } = useLayersStore.getState();
      if (!drag) return;
      if (!drag.started && Math.hypot(event.clientX - drag.start.x, event.clientY - drag.start.y) < DRAG_THRESHOLD) return;

      const document = useDocumentStore.getState().document;
      const row = window.document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-layer-id]');
      const targetId = row && listRef.current?.contains(row) ? row.dataset.layerId! : null;
      const target = targetId ? document.nodes[targetId] : undefined;

      let next: { id: string; zone: 'above' | 'below' | 'inside' } | null = null;
      const overEmptyList =
        !row && listRef.current !== null && listRef.current.contains(window.document.elementFromPoint(event.clientX, event.clientY));

      if (overEmptyList) {
        // The empty space below the rows: the end of the page.
        if (resolveLayerDrop(document, drag.draggedId, document.rootId, 'inside')) next = { id: document.rootId, zone: 'inside' };
      } else if (row && target) {
        const rect = row.getBoundingClientRect();
        const fraction = rect.height > 0 ? (event.clientY - rect.top) / rect.height : 0.5;
        const zone = target.id === document.rootId ? 'inside' : zoneAt(fraction, isContainer(target));
        // Invalid drop: no indicator.
        if (resolveLayerDrop(document, drag.draggedId, target.id, zone)) next = { id: target.id, zone };
      }

      updateDrag({ started: true, target: next });
    };

    const onUp = () => {
      const { drag, endDrag, expand } = useLayersStore.getState();
      if (drag?.started && drag.target) {
        const store = useDocumentStore.getState();
        const drop = resolveLayerDrop(store.document, drag.draggedId, drag.target.id, drag.target.zone);
        if (drop && store.moveNode(drag.draggedId, drop.parentId, drop.index)) {
          if (drag.target.zone === 'inside') expand([drag.target.id]);
          useEditorStore.getState().setSelected(drag.draggedId);
        }
      }
      endDrag();
    };

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') useLayersStore.getState().endDrag();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [active, listRef]);
}
