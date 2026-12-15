/** Canvas zoom limits. */
export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 3;

/** The levels the zoom buttons step through. */
export const ZOOM_STEPS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.8, 1, 1.25, 1.5, 2, 3];

/**
 * Wheel zoom is multiplicative: each pixel of wheel delta scales by the same ratio, so one mouse
 * notch (about 100px) is about 16% at any zoom level, and small trackpad deltas zoom smoothly.
 */
const WHEEL_SENSITIVITY = 0.0015;
/** Pinch-zoom on a trackpad arrives as ctrl+wheel with small deltas, so it gets more per pixel. */
const PINCH_SENSITIVITY = 0.01;
/** Caps a single event, so a large delta from a fast flick cannot jump straight to a limit. */
const MAX_WHEEL_DELTA = 100;

const LINE_HEIGHT = 16;
const PAGE_HEIGHT = 800;

export function clampZoom(scale: number, min = MIN_ZOOM, max = MAX_ZOOM): number {
  return Math.min(max, Math.max(min, scale));
}

/** The next zoom level in `direction` (1 in, -1 out) from `scale`, from ZOOM_STEPS. */
export function nextZoomStep(scale: number, direction: 1 | -1, steps: number[] = ZOOM_STEPS): number {
  // A small tolerance so 0.3300001 counts as being on the 33% step.
  const epsilon = 0.001;
  if (direction === 1) {
    return steps.find((step) => step > scale + epsilon) ?? steps[steps.length - 1];
  }
  return [...steps].reverse().find((step) => step < scale - epsilon) ?? steps[0];
}

export interface WheelInput {
  deltaY: number;
  /** WheelEvent.deltaMode: 0 pixels, 1 lines, 2 pages. */
  deltaMode: number;
  ctrlKey: boolean;
}

/** The new scale for one wheel event: scrolling up (negative deltaY) zooms in. */
export function wheelZoom(scale: number, input: WheelInput, min = MIN_ZOOM, max = MAX_ZOOM): number {
  const pixels = input.deltaMode === 1 ? input.deltaY * LINE_HEIGHT : input.deltaMode === 2 ? input.deltaY * PAGE_HEIGHT : input.deltaY;
  const delta = Math.max(-MAX_WHEEL_DELTA, Math.min(MAX_WHEEL_DELTA, pixels));
  const sensitivity = input.ctrlKey ? PINCH_SENSITIVITY : WHEEL_SENSITIVITY;

  return clampZoom(scale * Math.exp(-delta * sensitivity), min, max);
}
