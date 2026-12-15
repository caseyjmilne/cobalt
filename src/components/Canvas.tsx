import { useMemo } from 'react';
import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch';
import { layoutArtboards } from '../canvas/artboardLayout';
import { ArtboardsContext } from '../canvas/ArtboardsContext';
import { useDocumentStore } from '../document/store';
import DocumentRenderer from '../renderer/DocumentRenderer';
import DocumentStyles from '../renderer/DocumentStyles';
import Artboard from './Artboard';
import Controls from './Controls';

export default function Canvas() {
  const breakpoints = useDocumentStore((state) => state.document.breakpoints);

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
        panning={{ velocityDisabled: true }}
        wheel={{ step: 0.1 }}
      >
        <TransformComponent
          infinite
          wrapperStyle={{ width: '100%', height: '100%' }}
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
      </ArtboardsContext.Provider>
    </div>
  );
}
