import { useCallback } from 'react';
import { useControls } from 'react-zoom-pan-pinch';
import type { BreakpointId } from '../document/types';
import type { ArtboardLayout } from './artboardLayout';
import { useArtboards } from './ArtboardsContext';

export interface Point {
  x: number;
  y: number;
}

/** The part of the canvas library's API the conversions need. */
export interface CanvasTransformApi {
  clientToContent: (clientX: number, clientY: number) => Point;
  contentToClient: (x: number, y: number) => Point;
}

/**
 * Converts a point in the editor window's client coordinates (e.g. a pointer event's clientX/Y)
 * into the coordinates of the artboard's iframe document, i.e. unscaled CSS px from the
 * iframe's top-left. Returns null for an unknown breakpoint.
 */
export function canvasToIframe(
  point: Point,
  breakpointId: BreakpointId,
  api: Pick<CanvasTransformApi, 'clientToContent'>,
  artboards: ArtboardLayout[],
): Point | null {
  const artboard = artboards.find((candidate) => candidate.id === breakpointId);
  if (!artboard) {
    return null;
  }

  const content = api.clientToContent(point.x, point.y);
  return { x: content.x - artboard.x, y: content.y - artboard.y };
}

/** Inverse of canvasToIframe: iframe document px to editor client coordinates. */
export function iframeToCanvas(
  point: Point,
  breakpointId: BreakpointId,
  api: Pick<CanvasTransformApi, 'contentToClient'>,
  artboards: ArtboardLayout[],
): Point | null {
  const artboard = artboards.find((candidate) => candidate.id === breakpointId);
  if (!artboard) {
    return null;
  }

  return api.contentToClient(artboard.x + point.x, artboard.y + point.y);
}

/**
 * canvasToIframe(point, breakpointId) bound to the surrounding TransformWrapper and artboards.
 * Must be used inside TransformWrapper and ArtboardsContext.
 */
export function useCanvasToIframe(): (point: Point, breakpointId: BreakpointId) => Point | null {
  const { clientToContent } = useControls();
  const artboards = useArtboards();

  return useCallback(
    (point, breakpointId) => canvasToIframe(point, breakpointId, { clientToContent }, artboards),
    [clientToContent, artboards],
  );
}

/** iframeToCanvas(point, breakpointId) bound to the surrounding TransformWrapper and artboards. */
export function useIframeToCanvas(): (point: Point, breakpointId: BreakpointId) => Point | null {
  const { contentToClient } = useControls();
  const artboards = useArtboards();

  return useCallback(
    (point, breakpointId) => iframeToCanvas(point, breakpointId, { contentToClient }, artboards),
    [contentToClient, artboards],
  );
}
