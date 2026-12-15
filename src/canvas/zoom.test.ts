import { describe, expect, it } from 'vitest';
import { MAX_ZOOM, MIN_ZOOM, nextZoomStep, wheelZoom } from './zoom';

const notch = (deltaY: number) => ({ deltaY, deltaMode: 0, ctrlKey: false });

describe('nextZoomStep', () => {
  it.each([
    [0.33, 1, 0.5],
    [0.33, -1, 0.25],
    [0.5, 1, 0.67],
    [0.95, 1, 1],
    [0.95, -1, 0.8],
    [1, 1, 1.25],
    [1, -1, 0.8],
    [2, 1, 3],
    [3, 1, 3],
    [0.1, -1, 0.1],
    [0.3300001, 1, 0.5],
  ] as const)('from %s in direction %s goes to %s', (scale, direction, expected) => {
    expect(nextZoomStep(scale, direction)).toBe(expected);
  });

  it('takes several clicks to go from 33% to 80%', () => {
    let scale = 0.33;
    let clicks = 0;
    while (scale < 0.8) {
      scale = nextZoomStep(scale, 1);
      clicks++;
    }
    expect(clicks).toBe(3);
  });
});

describe('wheelZoom', () => {
  it('changes about 16% per mouse notch, in or out, at any zoom', () => {
    for (const scale of [0.25, 1, 2]) {
      expect(wheelZoom(scale, notch(-100)) / scale).toBeCloseTo(1.162, 2);
      expect(wheelZoom(scale, notch(100)) / scale).toBeCloseTo(1 / 1.162, 2);
    }
  });

  it('needs many notches, not one, to go from 90% to 300%', () => {
    let scale = 0.9;
    let notches = 0;
    while (scale < MAX_ZOOM) {
      scale = wheelZoom(scale, notch(-100));
      notches++;
    }
    expect(notches).toBeGreaterThanOrEqual(8);
  });

  it('caps a single large delta', () => {
    expect(wheelZoom(1, notch(-1000))).toBeCloseTo(wheelZoom(1, notch(-100)), 6);
  });

  it('zooms smoothly for small trackpad deltas', () => {
    expect(wheelZoom(1, notch(-4))).toBeCloseTo(1.006, 3);
  });

  it('handles line and page delta modes', () => {
    expect(wheelZoom(1, { deltaY: -3, deltaMode: 1, ctrlKey: false })).toBeCloseTo(wheelZoom(1, notch(-48)), 6);
    expect(wheelZoom(1, { deltaY: 1, deltaMode: 2, ctrlKey: false })).toBeCloseTo(wheelZoom(1, notch(100)), 6);
  });

  it('gives pinch (ctrl+wheel) more zoom per pixel', () => {
    expect(wheelZoom(1, { deltaY: -10, deltaMode: 0, ctrlKey: true })).toBeCloseTo(Math.exp(0.1), 6);
  });

  it('stays within the limits', () => {
    expect(wheelZoom(MAX_ZOOM, notch(-100))).toBe(MAX_ZOOM);
    expect(wheelZoom(MIN_ZOOM, notch(100))).toBe(MIN_ZOOM);
  });
});
