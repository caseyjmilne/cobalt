import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { TransformComponent, TransformWrapper, type ReactZoomPanPinchContentRef } from 'react-zoom-pan-pinch';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ArtboardLayout } from './artboardLayout';
import { ArtboardsContext } from './ArtboardsContext';
import { useCanvasToIframe, useIframeToCanvas, type Point } from './coordinates';
import type { BreakpointId } from '../document/types';

const artboards: ArtboardLayout[] = [
  { id: 'desktop', label: 'Desktop', x: 80, y: 112, width: 1440, height: 900 },
  { id: 'mobile', label: 'Mobile', x: 1600, y: 112, width: 390, height: 900 },
];

type Convert = (point: Point, breakpointId: BreakpointId) => Point | null;

describe('canvasToIframe', () => {
  let container: HTMLDivElement;
  let root: Root;
  let controls: ReactZoomPanPinchContentRef | null;
  let toIframe: Convert;
  let toCanvas: Convert;

  function Probe() {
    toIframe = useCanvasToIframe();
    toCanvas = useIframeToCanvas();
    return null;
  }

  beforeEach(async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root.render(
        <ArtboardsContext.Provider value={artboards}>
          <TransformWrapper ref={(ref) => { controls = ref; }} minScale={0.05} maxScale={8} limitToBounds={false}>
            <TransformComponent>
              <div style={{ width: 2100, height: 1100 }} />
            </TransformComponent>
            <Probe />
          </TransformWrapper>
        </ArtboardsContext.Provider>,
      );
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  async function setTransform(x: number, y: number, scale: number) {
    await act(async () => {
      await controls!.setTransform(x, y, scale, 0);
    });
    expect(controls!.instance.state).toMatchObject({ positionX: x, positionY: y, scale });
  }

  it.each([
    { scale: 1, x: 0, y: 0 },
    { scale: 0.25, x: 40, y: -30 },
    { scale: 0.5, x: 120, y: 60 },
    { scale: 2, x: -500, y: -200 },
    { scale: 3.5, x: -2000, y: 15 },
  ])('maps client points into the iframe at zoom $scale', async ({ scale, x, y }) => {
    await setTransform(x, y, scale);

    // The client point that shows the iframe's (100, 50) under this transform (wrapper at 0,0 in jsdom).
    const client = { x: x + (80 + 100) * scale, y: y + (112 + 50) * scale };

    const inIframe = toIframe(client, 'desktop')!;
    expect(inIframe.x).toBeCloseTo(100, 6);
    expect(inIframe.y).toBeCloseTo(50, 6);

    const back = toCanvas(inIframe, 'desktop')!;
    expect(back.x).toBeCloseTo(client.x, 6);
    expect(back.y).toBeCloseTo(client.y, 6);
  });

  it('uses the requested artboard origin', async () => {
    await setTransform(0, 0, 0.5);

    expect(toIframe({ x: 800, y: 56 }, 'mobile')).toEqual({ x: 0, y: 0 });
    expect(toIframe({ x: 40, y: 56 }, 'desktop')).toEqual({ x: 0, y: 0 });
  });

  it('accounts for where the canvas sits in the page', async () => {
    const wrapper = controls!.instance.wrapperComponent!;
    wrapper.getBoundingClientRect = () => ({ left: 260, top: 48, right: 1100, bottom: 728, width: 840, height: 680, x: 260, y: 48, toJSON: () => ({}) });

    await setTransform(30, 20, 0.5);

    expect(toIframe({ x: 260 + 30 + (80 + 200) * 0.5, y: 48 + 20 + (112 + 10) * 0.5 }, 'desktop')).toEqual({ x: 200, y: 10 });
  });

  it('returns null for an unknown breakpoint', () => {
    expect(toIframe({ x: 0, y: 0 }, 'tablet')).toBeNull();
  });
});
