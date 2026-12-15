import { useControls, useTransformComponent } from 'react-zoom-pan-pinch';
import type { ArtboardLayout } from '../canvas/artboardLayout';
import { nextZoomStep } from '../canvas/zoom';

export default function Controls({ artboards }: { artboards: ArtboardLayout[] }) {
  const { instance, zoomToPoint, fitToView, zoomToElement } = useControls();
  const scale = useTransformComponent(({ state }) => state.scale);

  /** Steps to the next zoom level, keeping the middle of the canvas in place. */
  const step = (direction: 1 | -1) => {
    const wrapper = instance.wrapperComponent;
    if (!wrapper) return;
    const rect = wrapper.getBoundingClientRect();
    zoomToPoint(nextZoomStep(instance.state.scale, direction), rect.left + rect.width / 2, rect.top + rect.height / 2, 150);
  };

  return (
    <div className="cobalt-controls">
      <button type="button" aria-label="Zoom out" onClick={() => step(-1)}>−</button>
      <span className="cobalt-controls__zoom">{Math.round(scale * 100)}%</span>
      <button type="button" aria-label="Zoom in" onClick={() => step(1)}>+</button>
      <button type="button" onClick={() => fitToView()}>Fit</button>
      {artboards.map((artboard) => (
        <button key={artboard.id} type="button" onClick={() => zoomToElement(`cobalt-artboard-${artboard.id}`)}>
          {artboard.label}
        </button>
      ))}
    </div>
  );
}
