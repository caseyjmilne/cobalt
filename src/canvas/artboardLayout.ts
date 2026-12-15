import type { Breakpoint, BreakpointId } from '../document/types';

/** Space around the artboards inside the canvas content (content px). */
export const CANVAS_PADDING = 80;
/** Horizontal gap between artboards (content px). */
export const ARTBOARD_GAP = 80;
/** Space above each artboard for its label (content px). */
export const LABEL_SPACE = 32;
/** Artboard height until artboards size themselves to their content. */
export const ARTBOARD_HEIGHT = 900;

export interface ArtboardLayout {
  id: BreakpointId;
  label: string;
  /** Top-left of the iframe in canvas content coordinates (unscaled). */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CanvasLayout {
  artboards: ArtboardLayout[];
  /** Size of the canvas content that holds every artboard. */
  width: number;
  height: number;
}

/** Places artboards left to right, in breakpoint order. */
export function layoutArtboards(breakpoints: Breakpoint[]): CanvasLayout {
  const artboards: ArtboardLayout[] = [];
  let x = CANVAS_PADDING;
  const y = CANVAS_PADDING + LABEL_SPACE;

  for (const breakpoint of breakpoints) {
    artboards.push({ id: breakpoint.id, label: breakpoint.label, x, y, width: breakpoint.width, height: ARTBOARD_HEIGHT });
    x += breakpoint.width + ARTBOARD_GAP;
  }

  const width = artboards.length > 0 ? x - ARTBOARD_GAP + CANVAS_PADDING : CANVAS_PADDING * 2;
  const height = y + ARTBOARD_HEIGHT + CANVAS_PADDING;

  return { artboards, width, height };
}
