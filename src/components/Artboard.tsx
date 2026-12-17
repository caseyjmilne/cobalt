import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { ArtboardLayout } from '../canvas/artboardLayout';
import ArtboardOverlay from '../canvas/ArtboardOverlay';
import { registerFrameDocument } from '../canvas/frameRegistry';
import { useInlineEdit } from '../canvas/useInlineEdit';
import { useNodeRects } from '../canvas/useNodeRects';
import { useThemeStyles } from '../canvas/themeStyles';
import ThemeStyles from '../renderer/ThemeStyles';
import { useEditorStore } from '../editor/editorStore';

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
  useInlineEdit(frameDocument, artboard.id);
  const theme = useThemeStyles();

  // The front end's body classes, for theme rules scoped to them.
  useEffect(() => {
    if (frameDocument && theme) frameDocument.body.className = theme.bodyClass;
  }, [frameDocument, theme]);
  // While text is edited inline, the iframe takes the pointer (caret, selection) instead of the overlay.
  const editingHere = useEditorStore((state) => state.editing?.breakpointId === artboard.id);
  const active = useEditorStore((state) => state.activeBreakpointId === artboard.id);

  useEffect(() => {
    registerFrameDocument(artboard.id, frameDocument);
    return () => registerFrameDocument(artboard.id, null);
  }, [artboard.id, frameDocument]);

  return (
    <div
      className={`cobalt-artboard${editingHere ? ' cobalt-artboard--editing' : ''}${active ? ' cobalt-artboard--active' : ''}`}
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
      {/* One portal keeps the order when the theme styles arrive later: theme first, so the
          document's own CSS wins the cascade. */}
      {frameDocument &&
        createPortal(
          <>
            <ThemeStyles theme={theme} />
            {head}
          </>,
          frameDocument.head,
        )}
      {frameDocument && createPortal(children, frameDocument.body)}
    </div>
  );
}
