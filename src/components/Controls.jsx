import { useControls, useTransformComponent } from 'react-zoom-pan-pinch';

export default function Controls({ frames }) {
  const { zoomIn, zoomOut, fitToView, zoomToElement } = useControls();
  const scale = useTransformComponent(({ state }) => state.scale);

  return (
    <div className="cobalt-controls">
      <button type="button" onClick={() => zoomOut()}>−</button>
      <span className="cobalt-controls__zoom">{Math.round(scale * 100)}%</span>
      <button type="button" onClick={() => zoomIn()}>+</button>
      <button type="button" onClick={() => fitToView()}>Fit</button>
      {frames.map((bp) => (
        <button key={bp.id} type="button" onClick={() => zoomToElement(`cobalt-frame-${bp.id}`)}>
          {bp.label}
        </button>
      ))}
    </div>
  );
}
