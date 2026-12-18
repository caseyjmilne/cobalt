import { memo, useState } from 'react';
import { isContainer } from '../../document/mutations';
import { breakpointIndex, hiddenAt } from '../../document/responsive';
import { useDocumentStore } from '../../document/store';
import type { NodeId } from '../../document/types';
import { useEditorStore } from '../../editor/editorStore';
import { useLayersStore } from '../../editor/layersStore';
import { getElement } from '../../elements/registry';
import Icon, { ElementIcon } from '../icons';
import RenameInput from '../RenameInput';

export const ROW_HEIGHT = 28;
const INDENT = 14;

interface LayerRowProps {
  id: NodeId;
  depth: number;
  /** Absolute position when the list is virtualized. */
  top?: number;
}

/** One layer. Subscribes to its own node only, so edits elsewhere do not re-render it. */
const LayerRow = memo(function LayerRow({ id, depth, top }: LayerRowProps) {
  const node = useDocumentStore((state) => state.document.nodes[id]);
  const isRoot = useDocumentStore((state) => state.document.rootId === id);
  const selected = useEditorStore((state) => state.selectedId === id);
  const hovered = useEditorStore((state) => state.hoveredId === id);
  const expanded = useLayersStore((state) => state.expandedIds.has(id));
  const activeBreakpointId = useEditorStore((state) => state.activeBreakpointId);
  const hiddenHere = useDocumentStore((state) => {
    const current = state.document.nodes[id];
    return current !== undefined && hiddenAt(state.document, current, Math.max(0, breakpointIndex(state.document, activeBreakpointId)));
  });
  const dropZone = useLayersStore((state) => (state.drag?.started && state.drag.target?.id === id ? state.drag.target.zone : null));
  const dragging = useLayersStore((state) => state.drag?.started === true && state.drag.draggedId === id);
  const [renaming, setRenaming] = useState(false);

  if (!node) return null;

  const element = getElement(node.type);
  const label = isRoot ? 'Page' : (node.name ?? element?.label ?? node.type);
  const container = isContainer(node);
  const bound = Object.keys(node.bindings).length > 0;
  const { hidden, locked } = node.flags;

  const classes = [
    'cobalt-layer',
    selected && 'cobalt-layer--selected',
    hovered && 'cobalt-layer--hovered',
    hidden && 'cobalt-layer--hidden',
    hiddenHere && !hidden && 'cobalt-layer--hidden-here',
    isRoot && 'cobalt-layer--root',
    dragging && 'cobalt-layer--dragging',
    dropZone && `cobalt-layer--drop-${dropZone}`,
  ].filter(Boolean);

  return (
    <div
      className={classes.join(' ')}
      data-layer-id={id}
      data-depth={depth}
      role="treeitem"
      aria-selected={selected}
      aria-expanded={container && !isRoot ? expanded : undefined}
      aria-level={depth + 1}
      title={hiddenHere && !hidden ? 'Hidden at this breakpoint (Advanced > Visibility)' : undefined}
      style={{
        paddingLeft: 6 + depth * INDENT,
        height: ROW_HEIGHT,
        ['--cobalt-layer-indent' as string]: `${6 + depth * INDENT}px`,
        ...(top !== undefined && { position: 'absolute', top, left: 0, right: 0 }),
      }}
      onPointerDown={(event) => {
        // The root is not draggable; buttons and the rename input keep their own behaviour.
        if (event.button !== 0 || isRoot || renaming || (event.target as Element).closest('button, input')) return;
        useLayersStore.getState().startDrag(id, { x: event.clientX, y: event.clientY });
      }}
      onClick={() => {
        if (!useLayersStore.getState().suppressClick) useEditorStore.getState().setSelected(id);
      }}
      onMouseEnter={() => useEditorStore.getState().setHovered(id)}
      onMouseLeave={() => useEditorStore.getState().setHovered(null)}
    >
      {container && !isRoot ? (
        <button
          type="button"
          className={`cobalt-layer__chevron${expanded ? ' cobalt-layer__chevron--open' : ''}`}
          aria-label={expanded ? 'Collapse' : 'Expand'}
          onClick={(event) => {
            event.stopPropagation();
            useLayersStore.getState().toggle(id);
          }}
        >
          <Icon name="chevron" />
        </button>
      ) : (
        <span className="cobalt-layer__chevron-space" />
      )}

      <span className="cobalt-layer__type">
        <ElementIcon icon={element?.icon ?? 'box'} />
      </span>

      {renaming ? (
        <RenameInput id={id} initial={node.name ?? ''} onDone={() => setRenaming(false)} />
      ) : (
        <span
          className="cobalt-layer__name"
          onDoubleClick={(event) => {
            event.stopPropagation();
            if (!isRoot) setRenaming(true);
          }}
        >
          {label}
        </span>
      )}

      {bound && (
        <span className="cobalt-layer__badge" title="Bound to dynamic data">
          <Icon name="data" />
        </span>
      )}

      {!isRoot && (
        <span className="cobalt-layer__actions">
          <button
            type="button"
            className={`cobalt-layer__action${hidden ? ' cobalt-layer__action--on' : ''}`}
            aria-label={hidden ? 'Show' : 'Hide'}
            aria-pressed={hidden}
            onClick={(event) => {
              event.stopPropagation();
              useDocumentStore.getState().setNodeFlags(id, { hidden: !hidden });
            }}
          >
            <Icon name={hidden ? 'eyeOff' : 'eye'} />
          </button>
          <button
            type="button"
            className={`cobalt-layer__action${locked ? ' cobalt-layer__action--on' : ''}`}
            aria-label={locked ? 'Unlock' : 'Lock'}
            aria-pressed={locked}
            onClick={(event) => {
              event.stopPropagation();
              useDocumentStore.getState().setNodeFlags(id, { locked: !locked });
            }}
          >
            <Icon name={locked ? 'lock' : 'unlock'} />
          </button>
        </span>
      )}
    </div>
  );
});

export default LayerRow;
