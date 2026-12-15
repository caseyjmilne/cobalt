import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { ArtboardLayout } from '../canvas/artboardLayout';
import ArtboardOverlay from '../canvas/ArtboardOverlay';
import { useNodeRects } from '../canvas/useNodeRects';

const SRC_DOC = '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body></body></html>';

interface ArtboardProps {
  artboard: ArtboardLayout;
  /** Rendered into the iframe's <head>. */
  head?: ReactNode;
  /** Rendered into the iframe's <body>. */
  children?: ReactNode;
}

export default function Artboard({ artboard, head, children }: ArtboardProps) {
  const [frameDocument, setFrameDocument] = useState<globalThis.Document | null>(null);
  useNodeRects(frameDocument, artboard.id);

  return (
    <div
      className="cobalt-artboard"
      id={`cobalt-artboard-${artboard.id}`}
      style={{ left: artboard.x, top: artboard.y, width: artboard.width, height: artboard.height }}
    >
      <div className="cobalt-artboard__label">
        {artboard.label} <span>{artboard.width}px</span>
      </div>
      <iframe
        title={artboard.label}
        srcDoc={SRC_DOC}
        width={artboard.width}
        height={artboard.height}
        onLoad={(event) => setFrameDocument(event.currentTarget.contentDocument)}
      />
      <ArtboardOverlay artboard={artboard} frameDocument={frameDocument} />
      {frameDocument && head && createPortal(head, frameDocument.head)}
      {frameDocument && createPortal(children, frameDocument.body)}
    </div>
  );
}
