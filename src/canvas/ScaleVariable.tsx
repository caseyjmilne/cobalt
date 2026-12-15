import { useTransformEffect } from 'react-zoom-pan-pinch';

/** Mirrors the canvas zoom into a --cobalt-scale CSS variable so overlays can keep constant screen-size lines. */
export default function ScaleVariable() {
  useTransformEffect(({ state, instance }) => {
    instance.contentComponent?.style.setProperty('--cobalt-scale', String(state.scale));
  });
  return null;
}
