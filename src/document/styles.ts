import type { ClassState } from './classes';
import type { BreakpointId, Document, NodeId, StyleState, Styles, StyleValues } from './types';

/** Where a style value comes from: `base` (the first, widest breakpoint) or a breakpoint id. */
export type StyleBucket = 'base' | BreakpointId;

/** The state style edits apply to: the normal state, or a pseudo-class (states.<state>). */
export type EditState = 'normal' | StyleState;

/** What styles are written to: the node's own styles, or one of its global classes (by id). */
export type StyleTargetId = 'local' | string;

/**
 * Where a resolved value is set, as the style panel reports it:
 * - 'local' / 'class:<id>': on that target, at exactly this breakpoint and state;
 * - 'inherited': from a wider breakpoint, or from the normal state while editing a state;
 * - null: not set anywhere.
 */
export type StyleSource = 'local' | `class:${string}` | 'inherited' | null;

export interface ResolvedStyle {
  value: string | undefined;
  source: StyleSource;
  /** The target the value is set on. */
  sourceTarget: StyleTargetId | undefined;
  /** The breakpoint the value is set on; undefined when it is not set anywhere. */
  sourceBreakpointId: BreakpointId | undefined;
  /** The state the value is set on. */
  sourceState: EditState | undefined;
}

export interface ResolveOptions {
  /** The classes the node's class ids refer to. Without them, only the node's own styles count. */
  classes?: ClassState;
  /** The state being edited. Default: normal. */
  state?: EditState;
  /** A part of the node (element.json parts): only the node's own part styles apply to it. */
  part?: string;
  /** Leave out one cell, e.g. to find what resetting it would fall back to. */
  skip?: { target: StyleTargetId; breakpointId: BreakpointId; state: EditState };
}

const UNSET: ResolvedStyle = { value: undefined, source: null, sourceTarget: undefined, sourceBreakpointId: undefined, sourceState: undefined };

/** The styles key for a breakpoint: the base breakpoint (desktop) is stored under `base`. */
export function bucketFor(document: Document, breakpointId: BreakpointId): StyleBucket {
  return document.breakpoints[0]?.id === breakpointId ? 'base' : breakpointId;
}

export function stylesAt(styles: Styles, bucket: StyleBucket): StyleValues | undefined {
  const values = styles[bucket];
  return values && bucket !== 'states' ? (values as StyleValues) : undefined;
}

/** The values at a bucket in a state: `styles[bucket]`, or `styles.states[state][bucket]`. */
export function valuesAt(styles: Styles, bucket: StyleBucket, state: EditState = 'normal'): StyleValues | undefined {
  if (state === 'normal') return stylesAt(styles, bucket);
  return styles.states?.[state]?.[bucket];
}

/**
 * Styles with one property set (or removed, for null or '') at a bucket in a state. Emptied
 * buckets, states and `states` are removed, so nothing stores "" or {}.
 */
export function writeStyleValue(styles: Styles, bucket: StyleBucket, state: EditState, property: string, value: string | null): Styles {
  const write = (values: StyleValues | undefined): StyleValues | undefined => {
    const next: StyleValues = { ...values };
    if (value === null || value === '') delete next[property];
    else next[property] = value;
    return Object.keys(next).length > 0 ? next : undefined;
  };

  if (state === 'normal') {
    const next: Styles = { ...styles };
    const values = write(stylesAt(styles, bucket));
    if (values) next[bucket] = values;
    else delete next[bucket];
    return next;
  }

  const stateStyles = { ...styles.states?.[state] };
  const values = write(stateStyles[bucket]);
  if (values) stateStyles[bucket] = values;
  else delete stateStyles[bucket];

  const states = { ...styles.states };
  if (Object.keys(stateStyles).length > 0) states[state] = stateStyles;
  else delete states[state];

  const next: Styles = { ...styles };
  if (Object.keys(states).length > 0) next.states = states;
  else delete next.states;
  return next;
}

/** The styles of a target: the node's own, or a class's (undefined if the class is not loaded). */
function targetStyles(document: Document, id: NodeId, target: StyleTargetId, classes: ClassState | undefined): Styles | undefined {
  if (target === 'local') return document.nodes[id]?.styles;
  return classes?.classes[target]?.styles;
}

/**
 * The node's classes in the site-wide class order (the order of `classes.order`; later wins).
 * Classes not loaded keep their place after the known ones.
 */
export function classesInGlobalOrder(classIds: string[], classes: ClassState | undefined): string[] {
  const position = (id: string) => {
    const index = classes?.order.indexOf(id) ?? -1;
    return index < 0 ? Number.MAX_SAFE_INTEGER : index;
  };
  return [...classIds].sort((a, b) => position(a) - position(b));
}

/**
 * Where a value can come from, highest priority first, as the generated CSS applies them:
 * the node's own styles in the state, its own normal styles, then its classes' state styles and
 * their normal styles, each from the last class in the site-wide order to the first.
 */
function priorityOrder(classIds: string[], classes: ClassState | undefined, state: EditState): Array<[StyleTargetId, EditState]> {
  const ordered = classesInGlobalOrder(classIds, classes).reverse();
  const order: Array<[StyleTargetId, EditState]> = [];
  if (state !== 'normal') order.push(['local', state]);
  order.push(['local', 'normal']);
  if (state !== 'normal') order.push(...ordered.map((id): [StyleTargetId, EditState] => [id, state]));
  order.push(...ordered.map((id): [StyleTargetId, EditState] => [id, 'normal']));
  return order;
}

/**
 * The value that applies to a node at `breakpointId` (and `state`), and where it comes from.
 *
 * As the generated CSS applies them, highest priority first: the node's own styles (the state,
 * then normal), then its classes' state styles, then their normal styles; among classes, the
 * later in the site-wide class order wins. Within each, desktop-first: the breakpoint's own
 * value, else the nearest wider breakpoint's, else base.
 */
export function resolveStyle(document: Document, id: NodeId, breakpointId: BreakpointId, property: string, options: ResolveOptions = {}): ResolvedStyle {
  const node = document.nodes[id];
  const index = document.breakpoints.findIndex((breakpoint) => breakpoint.id === breakpointId);
  if (!node || index < 0) return UNSET;

  const state = options.state ?? 'normal';
  const { skip } = options;

  // A part: its own state styles, then its normal ones (classes do not style parts).
  const candidates = options.part ? priorityOrder([], undefined, state) : priorityOrder(node.classes ?? [], options.classes, state);
  for (const [target, candidateState] of candidates) {
    const styles = options.part ? node.styles.parts?.[options.part] : targetStyles(document, id, target, options.classes);
    if (!styles) continue;

    {
      for (let i = index; i >= 0; i--) {
        const breakpoint = document.breakpoints[i];
        if (skip && skip.target === target && skip.breakpointId === breakpoint.id && skip.state === candidateState) continue;

        const value = valuesAt(styles, bucketFor(document, breakpoint.id), candidateState)?.[property];
        if (typeof value !== 'string') continue;

        const exact = breakpoint.id === breakpointId && candidateState === state;
        return {
          value,
          source: exact ? (target === 'local' ? 'local' : `class:${target}`) : 'inherited',
          sourceTarget: target,
          sourceBreakpointId: breakpoint.id,
          sourceState: candidateState,
        };
      }
    }
  }

  return UNSET;
}
