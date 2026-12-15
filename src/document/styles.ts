import type { BreakpointId, Document, NodeId, Styles, StyleValues } from './types';

/** Where a style value comes from: `base` (the first, widest breakpoint) or a breakpoint id. */
export type StyleBucket = 'base' | BreakpointId;

export interface ResolvedStyle {
  value: string | undefined;
  /** The breakpoint the value is set on; undefined when it is not set anywhere in the cascade. */
  sourceBreakpointId: BreakpointId | undefined;
}

/** The styles key for a breakpoint: the base breakpoint (desktop) is stored under `base`. */
export function bucketFor(document: Document, breakpointId: BreakpointId): StyleBucket {
  return document.breakpoints[0]?.id === breakpointId ? 'base' : breakpointId;
}

/**
 * The value that applies at `breakpointId`: desktop-first, so the breakpoint's own value, else the
 * nearest wider breakpoint's, else base.
 */
export function resolveStyle(document: Document, id: NodeId, breakpointId: BreakpointId, property: string): ResolvedStyle {
  const node = document.nodes[id];
  const index = document.breakpoints.findIndex((breakpoint) => breakpoint.id === breakpointId);
  if (!node || index < 0) return { value: undefined, sourceBreakpointId: undefined };

  for (let i = index; i >= 0; i--) {
    const breakpoint = document.breakpoints[i];
    const values = stylesAt(node.styles, bucketFor(document, breakpoint.id));
    if (values && typeof values[property] === 'string') {
      return { value: values[property], sourceBreakpointId: breakpoint.id };
    }
  }

  return { value: undefined, sourceBreakpointId: undefined };
}

export function stylesAt(styles: Styles, bucket: StyleBucket): StyleValues | undefined {
  const values = styles[bucket];
  return values && bucket !== 'states' ? (values as StyleValues) : undefined;
}
