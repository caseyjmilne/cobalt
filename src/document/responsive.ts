import type { BreakpointId, Document, FrameValues, LayoutMode, LayoutValues, Node, StyleValues, VisibilityValues } from './types';

/**
 * The desktop-first cascade (spec §3): a breakpoint inherits every value from the breakpoints
 * wider than it and overrides only the keys it sets. Breakpoints are ordered widest first and the
 * first one is stored as `base`.
 */

type Buckets<T> = Partial<Record<string, T>> | undefined;

/** The storage keys that apply at breakpoint `index`, widest first: base, then each narrower one up to it. */
export function bucketsAt(document: Document, index: number): string[] {
  return ['base', ...document.breakpoints.slice(1, index + 1).map((breakpoint) => breakpoint.id)];
}

export function breakpointIndex(document: Document, breakpointId: BreakpointId): number {
  return document.breakpoints.findIndex((breakpoint) => breakpoint.id === breakpointId);
}

function merge<T extends object>(record: Buckets<T>, keys: string[]): T {
  const merged = {} as T;
  for (const key of keys) {
    const values = record?.[key];
    if (values && typeof values === 'object') Object.assign(merged, values);
  }
  return merged;
}

export function layoutAt(document: Document, node: Node, index: number): LayoutValues {
  return merge(node.layout as Buckets<LayoutValues>, bucketsAt(document, index));
}

export function layoutModeAt(document: Document, node: Node, index: number): LayoutMode {
  return layoutAt(document, node, index).mode ?? 'flow';
}

/** Any responsive record (styles, a state's styles, …) resolved at breakpoint `index`. */
export function valuesAt<T extends object>(document: Document, record: Buckets<T> | undefined, index: number): T {
  return merge(record as Buckets<T>, bucketsAt(document, index));
}

export function stylesAtBreakpoint(document: Document, node: Node, index: number): StyleValues {
  return merge(node.styles as Buckets<StyleValues>, bucketsAt(document, index));
}

/** The node's frame at a breakpoint, or undefined when it has none at all. */
export function frameAt(document: Document, node: Node, index: number): FrameValues | undefined {
  if (!node.frame?.base && !bucketsAt(document, index).some((key) => node.frame?.[key])) return undefined;
  return merge(node.frame as Buckets<FrameValues>, bucketsAt(document, index));
}

/** Whether the node sets any style, layout or frame value of its own at this breakpoint. */
export function hasOverridesAt(node: Node, bucket: string): boolean {
  return [node.styles, node.layout, node.frame, node.visibility].some((record) => {
    const values = (record as Buckets<object>)?.[bucket];
    return values !== undefined && Object.keys(values).length > 0;
  });
}

/** Whether the node is hidden at breakpoint `index` (visibility cascade; default shown). */
export function hiddenAt(document: Document, node: Node, index: number): boolean {
  return merge(node.visibility as Buckets<VisibilityValues>, bucketsAt(document, index)).hidden === true;
}

/** The visibility at a breakpoint, and the breakpoint it is set on (undefined when never set: shown). */
export function resolveVisibility(document: Document, node: Node, breakpointId: BreakpointId): { hidden: boolean; sourceBreakpointId: BreakpointId | undefined } {
  const index = breakpointIndex(document, breakpointId);
  for (let i = index; i >= 0; i--) {
    const bucket = i === 0 ? 'base' : document.breakpoints[i].id;
    const values = (node.visibility as Buckets<VisibilityValues>)?.[bucket];
    if (values && typeof values.hidden === 'boolean') return { hidden: values.hidden, sourceBreakpointId: document.breakpoints[i].id };
  }
  return { hidden: false, sourceBreakpointId: undefined };
}
