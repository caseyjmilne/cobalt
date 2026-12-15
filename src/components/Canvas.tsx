import { useMemo } from 'react';
import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch';
import { layoutArtboards } from '../canvas/artboardLayout';
import { ArtboardsContext } from '../canvas/ArtboardsContext';
import DragController from '../canvas/DragController';
import DragGhost from '../canvas/DragGhost';
import ScaleVariable from '../canvas/ScaleVariable';
import { useDocumentStore } from '../document/store';
import { useEditorStore } from '../editor/editorStore';
import DocumentRenderer from '../renderer/DocumentRenderer';
import DocumentStyles from '../renderer/DocumentStyles';
import Artboard from './Artboard';
import Controls from './Controls';

export default function Canvas() {
  const breakpoints = useDocumentStore((state) => state.document.breakpoints);
  const setSelected = useEditorStore((state) => state.setSelected);

  // Desktop only for now: the base breakpoint is always first.
  const layout = useMemo(() => layoutArtboards(breakpoints.slice(0, 1)), [breakpoints]);

  return (
    <div className="cobalt-canvas">
      <ArtboardsContext.Provider value={layout.artboards}>
        <TransformWrapper
          minScale={0.1}
          maxScale={3}
          limitToBounds={false}
          fitOnInit
          doubleClick={{ disabled: true }}
          panning={{ velocityDisabled: true, allowMiddleClickPan: true }}
          wheel={{ step: 0.1 }}
        >
          <ScaleVariable />
          <DragController />
          <TransformComponent
            infinite
            wrapperStyle={{ width: '100%', height: '100%' }}
            wrapperProps={{ onClick: () => setSelected(null) }}
            contentClass="cobalt-canvas__content"
            contentStyle={{ width: layout.width, height: layout.height }}
          >
            {layout.artboards.map((artboard) => (
              <Artboard key={artboard.id} artboard={artboard} head={<DocumentStyles />}>
                <DocumentRenderer />
              </Artboard>
            ))}
          </TransformComponent>
          <Controls artboards={layout.artboards} />
        </TransformWrapper>
        <DragGhost />
      </ArtboardsContext.Provider>
    </div>
  );
}
