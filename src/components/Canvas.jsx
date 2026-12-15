import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch';
import { breakpoints } from '../breakpoints.js';
import Frame from './Frame.jsx';
import Controls from './Controls.jsx';
import Page from './Page.jsx';

export default function Canvas() {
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
          {breakpoints.map((bp) => (
            <Frame key={bp.id} breakpoint={bp}>
              <Page breakpoint={bp} />
            </Frame>
          ))}
        </TransformComponent>
        <Controls />
      </TransformWrapper>
    </div>
  );
}
