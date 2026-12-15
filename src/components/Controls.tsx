import { useControls, useTransformComponent } from 'react-zoom-pan-pinch';
import type { ArtboardLayout } from '../canvas/artboardLayout';

export default function Controls({ artboards }: { artboards: ArtboardLayout[] }) {
  const { zoomIn, zoomOut, fitToView, zoomToElement } = useControls();
  const scale = useTransformComponent(({ state }) => state.scale);

  return (
    <div className="cobalt-controls">
      <button type="button" onClick={() => zoomOut()}>−</button>
      <span className="cobalt-controls__zoom">{Math.round(scale * 100)}%</span>
      <button type="button" onClick={() => zoomIn()}>+</button>
      <button type="button" onClick={() => fitToView()}>Fit</button>
      {artboards.map((artboard) => (
        <button key={artboard.id} type="button" onClick={() => zoomToElement(`cobalt-artboard-${artboard.id}`)}>
          {artboard.label}
        </button>
      ))}
    </div>
  );
}
