import type { MouseEvent, PointerEvent, ReactNode } from 'react';
import { useDocumentStore } from '../document/store';
import { useDragStore } from '../editor/dragStore';
import { useEditorStore } from '../editor/editorStore';
import { getElement } from '../elements/registry';
import type { ArtboardLayout } from './artboardLayout';
import { useCanvasToIframe } from './coordinates';
import type { DropLine } from './dropGeometry';
import { nodeIdAtPoint } from './hitTest';
import { canEditInline } from './useInlineEdit';
import { useRectStore, type Rect } from './rectStore';

interface ArtboardOverlayProps {
  artboard: ArtboardLayout;
  frameDocument: Document | null;
}

/**
 * Sits on top of an artboard's iframe, inside the canvas's transformed content, so it pans and
 * zooms with the iframe. The iframe itself ignores pointer events (so the canvas can pan and zoom
 * over it); this layer hit-tests the iframe document instead, starts node drags and draws hover,
 * selection and drop outlines.
 */
export default function ArtboardOverlay({ artboard, frameDocument }: ArtboardOverlayProps) {
  const canvasToIframe = useCanvasToIframe();
  const rects = useRectStore((state) => state.rects[artboard.id]);
  const hoveredId = useEditorStore((state) => state.hoveredId);
  const selectedId = useEditorStore((state) => state.selectedId);
  const setHovered = useEditorStore((state) => state.setHovered);
  const setSelected = useEditorStore((state) => state.setSelected);
  const dragging = useDragStore((state) => state.session?.started ?? false);
  const dropTarget = useDragStore((state) => (state.session?.target?.breakpointId === artboard.id ? state.session.target : null));

  const pointAt = (event: PointerEvent | MouseEvent) => canvasToIframe({ x: event.clientX, y: event.clientY }, artboard.id);

  const idAt = (event: PointerEvent | MouseEvent): string | null => {
    const point = pointAt(event);
    return frameDocument && point ? nodeIdAtPoint(frameDocument, point) : null;
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || !frameDocument) return;

    const point = pointAt(event);
    const id = point && nodeIdAtPoint(frameDocument, point);
    const { document } = useDocumentStore.getState();
    const rect = id ? rects?.[id] : undefined;

    // The page background (root) keeps panning the canvas, as do locked nodes.
    if (!point || !id || !rect || id === document.rootId || document.nodes[id]?.flags.locked) return;

    // Handled here: no compatibility mousedown, so the canvas library does not start a pan.
    event.preventDefault();
    useEditorStore.getState().setActiveBreakpoint(artboard.id);
    setSelected(id);
    useDragStore.getState().start(
      { kind: 'move', nodeId: id, breakpointId: artboard.id, grabOffset: { x: point.x - rect.x, y: point.y - rect.y } },
      { x: event.clientX, y: event.clientY },
    );
  };

  // A node hidden at this breakpoint measures 0×0: no outline for it here.
  const visible = (rect: Rect | undefined) => (rect && (rect.width > 0 || rect.height > 0) ? rect : undefined);
  const hoveredRect = !dragging && hoveredId && hoveredId !== selectedId ? visible(rects?.[hoveredId]) : undefined;
  const selectedRect = selectedId ? visible(rects?.[selectedId]) : undefined;

  return (
    <div
      className="cobalt-overlay"
      onPointerDown={onPointerDown}
      onPointerMove={(event) => {
        // Not while a button is down: that is a pan or a drag.
        if (event.buttons === 0) setHovered(idAt(event));
      }}
      onPointerLeave={() => setHovered(null)}
      onClick={(event) => {
        event.stopPropagation();
        // The click that ends a drag does not select or edit.
        if (useDragStore.getState().suppressClick) return;

        const point = pointAt(event);
        const id = frameDocument && point ? nodeIdAtPoint(frameDocument, point) : null;
        // Working in an artboard means editing its breakpoint.
        useEditorStore.getState().setActiveBreakpoint(artboard.id);
        setSelected(id);
        // One click into text starts typing at that point.
        if (id && point && canEditInline(id, artboard.id)) {
          useEditorStore.getState().setEditing({ id, breakpointId: artboard.id, point });
        }
      }}
    >
      {hoveredRect && <Outline rect={hoveredRect} variant="hover" />}
      {selectedRect && selectedId && <Outline rect={selectedRect} variant="selected" label={<NodeLabel id={selectedId} />} />}
      {dropTarget?.indicator && <Outline rect={dropTarget.indicator.container} variant="drop" />}
      {dropTarget?.indicator?.line && <Line line={dropTarget.indicator.line} />}
    </div>
  );
}

function Outline({ rect, variant, label }: { rect: Rect; variant: 'hover' | 'selected' | 'drop'; label?: ReactNode }) {
  return (
    <div
      className={`cobalt-outline cobalt-outline--${variant}`}
      style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
    >
      {label}
    </div>
  );
}

function Line({ line }: { line: DropLine }) {
  const style =
    line.axis === 'vertical'
      ? { left: line.x, top: line.y, width: line.length }
      : { left: line.x, top: line.y, height: line.length };
  return <div className={`cobalt-drop-line cobalt-drop-line--${line.axis}`} style={style} />;
}

function NodeLabel({ id }: { id: string }) {
  const node = useDocumentStore((state) => state.document.nodes[id]);
  if (!node) return null;
  return <span className="cobalt-outline__label">{node.name ?? getElement(node.type)?.label ?? node.type}</span>;
}
