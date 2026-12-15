import type { PointerEvent } from 'react';
import { useDocumentStore } from '../document/store';
import { useEditorStore } from '../editor/editorStore';
import { getElement } from '../elements/registry';
import type { ArtboardLayout } from './artboardLayout';
import { useCanvasToIframe } from './coordinates';
import { nodeIdAtPoint } from './hitTest';
import { useRectStore, type Rect } from './rectStore';

interface ArtboardOverlayProps {
  artboard: ArtboardLayout;
  frameDocument: Document | null;
}

/**
 * Sits on top of an artboard's iframe, inside the canvas's transformed content, so it pans and
 * zooms with the iframe. The iframe itself ignores pointer events (so the canvas can pan and zoom
 * over it); this layer hit-tests the iframe document instead and draws hover/selection outlines.
 */
export default function ArtboardOverlay({ artboard, frameDocument }: ArtboardOverlayProps) {
  const canvasToIframe = useCanvasToIframe();
  const rects = useRectStore((state) => state.rects[artboard.id]);
  const hoveredId = useEditorStore((state) => state.hoveredId);
  const selectedId = useEditorStore((state) => state.selectedId);
  const setHovered = useEditorStore((state) => state.setHovered);
  const setSelected = useEditorStore((state) => state.setSelected);

  const idAt = (event: PointerEvent | React.MouseEvent): string | null => {
    if (!frameDocument) return null;
    const point = canvasToIframe({ x: event.clientX, y: event.clientY }, artboard.id);
    return point ? nodeIdAtPoint(frameDocument, point) : null;
  };

  const hoveredRect = hoveredId && hoveredId !== selectedId ? rects?.[hoveredId] : undefined;
  const selectedRect = selectedId ? rects?.[selectedId] : undefined;

  return (
    <div
      className="cobalt-overlay"
      onPointerMove={(event) => {
        // Not while a button is down: that is a canvas pan.
        if (event.buttons === 0) setHovered(idAt(event));
      }}
      onPointerLeave={() => setHovered(null)}
      onClick={(event) => {
        event.stopPropagation();
        setSelected(idAt(event));
      }}
    >
      {hoveredRect && <Outline rect={hoveredRect} variant="hover" />}
      {selectedRect && selectedId && <Outline rect={selectedRect} variant="selected" label={<NodeLabel id={selectedId} />} />}
    </div>
  );
}

function Outline({ rect, variant, label }: { rect: Rect; variant: 'hover' | 'selected'; label?: React.ReactNode }) {
  return (
    <div
      className={`cobalt-outline cobalt-outline--${variant}`}
      style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
    >
      {label}
    </div>
  );
}

function NodeLabel({ id }: { id: string }) {
  const node = useDocumentStore((state) => state.document.nodes[id]);
  if (!node) return null;
  return <span className="cobalt-outline__label">{node.name ?? getElement(node.type)?.label ?? node.type}</span>;
}
