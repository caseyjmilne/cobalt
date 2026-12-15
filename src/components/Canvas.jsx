import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch';
import { useDocumentStore } from '../document/store';
import DocumentRenderer from '../renderer/DocumentRenderer';
import DocumentStyles from '../renderer/DocumentStyles';
import Frame from './Frame.jsx';
import Controls from './Controls.jsx';

export default function Canvas() {
  // Desktop only for now: the base breakpoint is always first.
  const desktop = useDocumentStore((state) => state.document.breakpoints[0]);
  const frames = [desktop];

  return (
    <div className="cobalt-canvas">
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
          wrapperStyle={{ width: '100%', height: '100%' }}
          contentClass="cobalt-canvas__content"
        >
          {frames.map((bp) => (
            <Frame key={bp.id} breakpoint={bp} head={<DocumentStyles />}>
              <DocumentRenderer />
            </Frame>
          ))}
        </TransformComponent>
        <Controls frames={frames} />
      </TransformWrapper>
    </div>
  );
}
