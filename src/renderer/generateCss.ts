import { frameAt, hiddenAt, layoutAt, layoutModeAt, valuesAt } from '../document/responsive';
import { bucketFor } from '../document/styles';
import { isAllowedStyleProperty, isSafeStyleValue } from '../document/styleSafety';
import type { Breakpoint, BreakpointId, Document, FrameSize, FrameValues, LayoutValues, Node, NodeId, StyleState, Styles, StyleValues } from '../document/types';

/** The states that get rules, in this order: with equal specificity, a later one wins (active over hover). */
export const CSS_STATES: StyleState[] = ['hover', 'focus', 'active'];

export interface CssOptions {
  /** Global class styles by class id: drafts in the editor and in preview mode, published on the live site. */
  classes?: Record<string, Styles>;
  /** Editor only: nodes shown in a state without the pointer on them (the state being edited). */
  forcedStates?: Record<NodeId, StyleState>;
}


/** A drag in progress: frame values shown for one breakpoint without changing the document. */
export interface FrameOverride {
  breakpointId: BreakpointId;
  values: Partial<FrameValues>;
}

/**
 * Builds the CSS for a document: one `.co-<id>` rule per node, from its layout, styles and (inside
 * a freeform parent) its frame, resolved at every breakpoint through the desktop-first cascade.
 *
 * A declaration that is the same at every breakpoint goes in the plain rule. One that differs is
 * emitted only for the widths where it applies, as a media query range per run of breakpoints
 * with the same value: e.g. `@media (max-width: 1024px) and (min-width: 768px)` for tablet. So no
 * rule ever has to undo another (a narrower breakpoint without a value just gets none, and theme
 * styles apply as usual).
 *
 * Styles are resolved as the style panel resolves them: the node's classes in order, then its own
 * styles (later wins), each with its own breakpoint cascade. So a node's rule holds its classes'
 * values merged in: one exact rule per node, whatever order each node lists its classes in.
 * Each state (hover, focus, active) gets a `.co-<id>:<state>` rule with the values that differ
 * from the normal ones there (within a target, the state wins over normal).
 *
 * `frameOverrides` replaces frame values at a breakpoint without changing the document (drag preview).
 *
 * The PHP CssCompiler must produce identical CSS; tests/fixtures/render/*.css checks both.
 */
export function generateCss(document: Document, frameOverrides: Record<NodeId, FrameOverride> = {}, options: CssOptions = {}): string {
  const breakpoints = usableBreakpoints(document);
  const base: string[] = [];
  const ranged = new Map<string, { start: number; end: number; rules: string[] }>();
  const classes = options.classes ?? {};

  /** Adds a selector's rules: one plain rule for what is the same everywhere, media ranges for the rest. */
  const emit = (selector: string, perBreakpoint: Array<Map<string, string>>) => {
    const properties = [...new Set(perBreakpoint.flatMap((declarations) => [...declarations.keys()]))];

    const shared: string[] = [];
    const runs = new Map<string, { start: number; end: number; declarations: string[] }>();

    for (const property of properties) {
      const values = perBreakpoint.map((declarations) => declarations.get(property));
      if (values.every((value) => value !== undefined && value === values[0])) {
        shared.push(`${property}: ${values[0]}`);
        continue;
      }

      // Runs of neighbouring breakpoints with the same value.
      for (let start = 0; start < values.length; ) {
        let end = start;
        while (end + 1 < values.length && values[end + 1] === values[start]) end++;
        if (values[start] !== undefined) {
          const key = `${start}-${end}`;
          if (!runs.has(key)) runs.set(key, { start, end, declarations: [] });
          runs.get(key)!.declarations.push(`${property}: ${values[start]}`);
        }
        start = end + 1;
      }
    }

    if (shared.length > 0) base.push(rule(selector, shared, ''));
    for (const [key, run] of runs) {
      if (!ranged.has(key)) ranged.set(key, { start: run.start, end: run.end, rules: [] });
      ranged.get(key)!.rules.push(rule(selector, run.declarations, '  '));
    }
  };

  for (const original of Object.values(document.nodes)) {
    if (original.flags.hidden) continue;
    const node = withFrameOverride(document, original, frameOverrides[original.id]);
    const targets = targetsOf(node, classes);

    const normal = breakpoints.map((_, index) => mergedStyles(document, targets, index));
    emit(`.co-${node.id}`, breakpoints.map((_, index) => nodeDeclarations(document, node, index, normal[index], classes)));

    for (const state of CSS_STATES) {
      const forced = options.forcedStates?.[node.id] === state;
      // Forced (editor): also without the pointer, with the specificity of the pseudo-class.
      const selector = forced ? `.co-${node.id}:${state}, .co-${node.id}.co-${node.id}` : `.co-${node.id}:${state}`;
      emit(selector, breakpoints.map((_, index) => declarationMap(styleDeclarations(stateStyles(document, targets, index, state, normal[index])))));
    }
  }

  // Wider ranges first, so the stylesheet reads from desktop down.
  const media = [...ranged.values()]
    .sort((a, b) => a.start - b.start || a.end - b.end)
    .map(({ start, end, rules }) => `@media ${mediaQuery(breakpoints, start, end)} {\n${rules.join('\n\n')}\n}`);

  return [...base, ...media].join('\n\n');
}

function rule(selector: string, declarations: string[], indent: string): string {
  return `${indent}${selector} {\n${declarations.map((declaration) => `${indent}  ${declaration};`).join('\n')}\n${indent}}`;
}

function declarationMap(declarations: string[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const declaration of declarations) {
    const at = declaration.indexOf(': ');
    map.set(declaration.slice(0, at), declaration.slice(at + 2));
  }
  return map;
}

/** The node's style sources, highest priority first: its own styles, then its classes from last to first. */
function targetsOf(node: Node, classes: Record<string, Styles>): Styles[] {
  return [node.styles, ...[...(node.classes ?? [])].reverse().flatMap((id) => (classes[id] ? [classes[id]] : []))];
}

/** The normal values at a breakpoint: for each property, the first target (by priority) that sets it. */
function mergedStyles(document: Document, targets: Styles[], index: number): StyleValues {
  const merged: StyleValues = {};
  for (const styles of targets) {
    for (const [property, value] of Object.entries(valuesAt<StyleValues>(document, styles as never, index))) {
      if (!(property in merged)) merged[property] = value;
    }
  }
  return merged;
}

/**
 * A state's values at a breakpoint that differ from the normal ones. For each property some target
 * sets in that state: the first target (by priority) that sets it at all decides, with its state
 * value over its normal one.
 */
function stateStyles(document: Document, targets: Styles[], index: number, state: StyleState, normal: StyleValues): StyleValues {
  const resolved = targets.map((styles) => ({
    state: valuesAt<StyleValues>(document, styles.states?.[state] as never, index),
    normal: valuesAt<StyleValues>(document, styles as never, index),
  }));
  const values: StyleValues = {};
  for (const { state: stateValues } of resolved) {
    for (const property of Object.keys(stateValues)) {
      if (property in values) continue;
      const decider = resolved.find((target) => property in target.state || property in target.normal)!;
      const value = decider.state[property] ?? decider.normal[property];
      if (value !== normal[property]) values[property] = value;
    }
  }
  return values;
}

/** Breakpoints that can be targeted: the base, then each with a max width. */
function usableBreakpoints(document: Document): Breakpoint[] {
  return document.breakpoints.filter((breakpoint, index) => index === 0 || (Number.isInteger(breakpoint.maxWidth) && breakpoint.maxWidth! > 0));
}

/** The widths covered by breakpoints start..end (widest first). */
function mediaQuery(breakpoints: Breakpoint[], start: number, end: number): string {
  const parts: string[] = [];
  if (start > 0) parts.push(`(max-width: ${breakpoints[start].maxWidth}px)`);
  if (end < breakpoints.length - 1) parts.push(`(min-width: ${breakpoints[end + 1].maxWidth! + 1}px)`);
  return parts.join(' and ');
}

function withFrameOverride(document: Document, node: Node, override: FrameOverride | undefined): Node {
  if (!override) return node;
  const bucket = bucketFor(document, override.breakpointId);
  return { ...node, frame: { ...node.frame, [bucket]: { ...node.frame?.[bucket], ...override.values } } };
}

/** Everything a node's rule holds at one breakpoint, property → value, in rule order. */
function nodeDeclarations(document: Document, node: Node, index: number, styles: StyleValues, classes: Record<string, Styles>): Map<string, string> {
  const declarations = new Map<string, string>();
  const add = (declaration: string) => {
    const at = declaration.indexOf(': ');
    declarations.set(declaration.slice(0, at), declaration.slice(at + 2));
  };

  const frame = frameDeclarations(node, document, index, classes);

  // A freeform container is the positioning context for its framed children.
  if (layoutModeAt(document, node, index) === 'freeform') add('position: relative');
  // Framed nodes sit exactly at x/y: reset browser default margins, before the node's own styles.
  if (frame.length > 0) add('margin: 0');
  layoutDeclarations(layoutAt(document, node, index)).forEach(add);
  styleDeclarations(styles).forEach(add);
  frame.forEach(add);
  // Hidden at this breakpoint (Advanced > Visibility): replaces any layout display.
  if (hiddenAt(document, node, index)) add('display: none');

  return declarations;
}

function styleDeclarations(values: StyleValues | undefined): string[] {
  if (!values) {
    return [];
  }

  return Object.entries(values)
    .filter(([property, value]) => isAllowedStyleProperty(property) && isSafeStyleValue(value))
    .map(([property, value]) => `${toKebabCase(property)}: ${value}`);
}

const ALIGN: Record<string, string> = { start: 'flex-start', end: 'flex-end', center: 'center', stretch: 'stretch', baseline: 'baseline' };
const JUSTIFY: Record<string, string> = {
  start: 'flex-start',
  end: 'flex-end',
  center: 'center',
  between: 'space-between',
  around: 'space-around',
  evenly: 'space-evenly',
};

function layoutDeclarations(layout: LayoutValues | undefined): string[] {
  const safe = (value: string | undefined) => (isSafeStyleValue(value) ? value : undefined);
  const declarations: string[] = [];
  const add = (property: string, value: string | undefined) => {
    if (value !== undefined) declarations.push(`${property}: ${value}`);
  };

  if (layout?.mode === 'flex') {
    add('display', 'flex');
    add('flex-direction', layout.direction);
    add('flex-wrap', layout.wrap ? 'wrap' : undefined);
    add('gap', safe(layout.gap));
    add('align-items', layout.align && ALIGN[layout.align]);
    add('justify-content', layout.justify && JUSTIFY[layout.justify]);
  } else if (layout?.mode === 'grid') {
    add('display', 'grid');
    add('grid-template-columns', safe(layout.columns));
    add('grid-template-rows', safe(layout.rows));
    add('gap', safe(layout.gap));
    add('column-gap', safe(layout.columnGap));
    add('row-gap', safe(layout.rowGap));
    add('align-items', layout.align && ALIGN[layout.align]);
    add('justify-content', layout.justify && JUSTIFY[layout.justify]);
  }

  return declarations;
}

function frameDeclarations(node: Node, document: Document, index: number, classes: Record<string, Styles>): string[] {
  const parent = node.parent ? document.nodes[node.parent] : undefined;
  const frame = frameAt(document, node, index);

  // frame is ignored unless the parent is freeform at this breakpoint (spec §6).
  if (!parent || !frame || layoutModeAt(document, parent, index) !== 'freeform') {
    return [];
  }

  // x/y are relative to the parent's content box (spec §6), but an absolutely positioned box is
  // placed from the parent's padding edge, so add the parent's padding.
  // The parent's padding as it applies: its classes' and its own.
  const padding = paddingOf(mergedStyles(document, targetsOf(parent, classes), index));
  const declarations = [
    'position: absolute',
    `left: ${offset(padding.left, frame.x)}`,
    `top: ${offset(padding.top, frame.y)}`,
  ];

  const width = size(frame.w, padding.left, padding.right);
  const height = size(frame.h, padding.top, padding.bottom);
  if (width) declarations.push(`width: ${width}`);
  if (height) declarations.push(`height: ${height}`);

  if (frame.rotate) {
    declarations.push(`transform: rotate(${frame.rotate}deg)`);
  }

  const z = Number.isInteger(frame.z) ? frame.z : parent.children.indexOf(node.id);
  declarations.push(`z-index: ${z}`);

  return declarations;
}

function px(value: number | undefined): string {
  return `${Number.isFinite(value) ? value : 0}px`;
}

interface Padding {
  top?: string;
  right?: string;
  bottom?: string;
  left?: string;
}

/** The four padding sides from a node's styles: the `padding` shorthand, then any longhands. */
export function paddingOf(styles: StyleValues | undefined): Padding {
  const safe = (value: string | undefined) =>
    isSafeStyleValue(value) && value.trim() !== '' ? value.trim() : undefined;

  const padding: Padding = {};
  const shorthand = safe(styles?.padding);
  if (shorthand) {
    const parts = splitCssValue(shorthand);
    if (parts.length >= 1 && parts.length <= 4) {
      const [top, right = top, bottom = top, left = right] = parts;
      Object.assign(padding, { top, right, bottom, left });
    }
  }

  padding.top = safe(styles?.paddingTop) ?? padding.top;
  padding.right = safe(styles?.paddingRight) ?? padding.right;
  padding.bottom = safe(styles?.paddingBottom) ?? padding.bottom;
  padding.left = safe(styles?.paddingLeft) ?? padding.left;

  return padding;
}

/** Splits a CSS value on top-level whitespace, keeping calc(), var() etc. whole. */
export function splitCssValue(value: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';

  for (const char of value.trim()) {
    if (char === '(') depth++;
    if (char === ')') depth = Math.max(0, depth - 1);
    if (/\s/.test(char) && depth === 0) {
      if (current) parts.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  if (current) parts.push(current);

  return parts;
}

function isZero(value: string | undefined): boolean {
  return value === undefined || /^0(px|%|r?em|vw|vh)?$/.test(value);
}

function offset(padding: string | undefined, value: number | undefined): string {
  return isZero(padding) ? px(value) : `calc(${padding} + ${px(value)})`;
}

function size(value: FrameSize | undefined, paddingStart?: string, paddingEnd?: string): string | null {
  if (value === 'fill') {
    const paddings = [paddingStart, paddingEnd].filter((padding) => !isZero(padding));
    return paddings.length > 0 ? `calc(100% - ${paddings.join(' - ')})` : '100%';
  }
  if (value === 'auto') return 'auto';
  if (typeof value === 'number' && Number.isFinite(value)) return `${value}px`;
  return null;
}

function toKebabCase(property: string): string {
  return property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}
