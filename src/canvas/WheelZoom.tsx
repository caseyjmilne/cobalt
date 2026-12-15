import { useTransformInit } from 'react-zoom-pan-pinch';
import { wheelZoom } from './zoom';

/**
 * Replaces the canvas library's wheel zoom, which adds a fixed amount per event and so jumps
 * (one mouse notch went from under 100% to the 300% limit). This one multiplies the scale and
 * keeps the point under the cursor in place via the library's zoomToPoint.
 */
export default function WheelZoom() {
  useTransformInit(({ instance }) => {
    const wrapper = instance.wrapperComponent;
    if (!wrapper) return;

    const onWheel = (event: WheelEvent) => {
      // A purely horizontal swipe carries no zoom intent.
      if (event.deltaY === 0) return;
      event.preventDefault();

      const { scale } = instance.state;
      const { minScale, maxScale } = instance.setup;
      const next = wheelZoom(scale, event, minScale, maxScale);
      if (next !== scale) instance.getContext().zoomToPoint(next, event.clientX, event.clientY, 0);
    };

    wrapper.addEventListener('wheel', onWheel, { passive: false });
    return () => wrapper.removeEventListener('wheel', onWheel);
  });

  return null;
}
