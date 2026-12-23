import { frameAt, hiddenAt, layoutAt, layoutModeAt, valuesAt } from '../document/responsive';
import { bucketFor } from '../document/styles';
import { customDeclarations, isAllowedStyleProperty, isSafeStyleValue } from '../document/styleSafety';
import type { Breakpoint, BreakpointId, Document, FrameSize, FrameValues, LayoutValues, Node, NodeId, StyleState, Styles, StyleValues } from '../document/types';

/** The states that get rules, in this order: with equal specificity, a later one wins (active over hover). */
export const CSS_STATES: StyleState[] = ['hover', 'focus', 'active'];

/** A global class as the CSS needs it. */
export interface CssClass {
  id: string;
  /** The class name in the markup and the selector: the draft name in the editor and in preview mode, the published one live. */
  name: string;
  styles: Styles;
}

export interface CssOptions {
  /**
   * The global classes the document uses, in the site-wide class order (later wins): drafts in
   * the editor and in preview mode, published on the live site.
   */
  classes?: CssClass[];
  /** Editor only: nodes shown in a state without the pointer on them (the state being edited). */
  forcedStates?: Record<NodeId, StyleState>;
}

/**
 * A class name as a CSS selector part. Names are [a-z0-9_-]; one that starts with a digit (or a
 * hyphen and a digit), or is just "-", needs escaping, as CSS.escape() does.
 */
export function cssIdent(name: string): string {
  if (name === '-') return '\\-';
  return name.replace(/^(-?)([0-9])/, (_match, hyphen: string, digit: string) => `${hyphen}\\3${digit} `);
}

/** A drag in progress: frame values shown for one breakpoint without changing the document. */
export interface FrameOverride {
  breakpointId: BreakpointId;
  values: Partial<FrameValues>;
}

/**
 * Builds the CSS for a document: one `.co-<id>` rule per node, from its layout, styles and (inside
 * a freeform parent) its frame, resolved at every breakpoint through the desktop-first cascade,
 * and one rule per global class it uses, under the class's own name.
 *
 * A declaration that is the same at every breakpoint goes in the plain rule. One that differs is
 * emitted only for the widths where it applies, as a media query range per run of breakpoints
 * with the same value: e.g. `@media (max-width: 1024px) and (min-width: 768px)` for tablet. So no
 * rule ever has to undo another (a narrower breakpoint without a value just gets none, and theme
 * styles apply as usual).
 *
 * Priority, highest first (src/document/styles.ts resolveStyle() reports the same):
 * 1. the node's own state styles: `.co-<id>:hover`;
 * 2. the node's own styles: `.co-<id>.co-<id>`;
 * 3. its classes' state styles: `.card:hover`;
 * 4. its classes' styles: `.card`.
 * Sections come in reverse order (classes, then states of classes, then the nodes' own rules,
 * then their states); within the class sections, classes follow the site-wide class order, each
 * class with its media ranges together, so a later class wins at every width. The selectors'
 * specificity (0,1,0 / 0,2,0) keeps classes above theme element selectors and the node's own
 * styles above its classes' states.
 *
 * `frameOverrides` replaces frame values at a breakpoint without changing the document (drag preview).
 *
 * The PHP CssCompiler must produce identical CSS; tests/fixtures/render/*.css checks both.
 */
export function generateCss(document: Document, frameOverrides: Record<NodeId, FrameOverride> = {}, options: CssOptions = {}): string {
  const breakpoints = usableBreakpoints(document);
  const classes = options.classes ?? [];
  const sections: string[] = [];
  const forced = Object.entries(options.forcedStates ?? {});
  const nodes = Object.values(document.nodes)
    .filter((node) => !node.flags.hidden)
    .map((node) => withFrameOverride(document, node, frameOverrides[node.id]));

  // 1. Each class's styles, in the site-wide order.
  for (const item of classes) {
    sections.push(section(breakpoints, (emit) => emit(`.${cssIdent(item.name)}`, breakpoints.map((_, index) => declarationMap(styleDeclarations(valuesAt<StyleValues>(document, item.styles as never, index)))))));
  }

  // 2. Each state of each class. In the editor, the selected node shows the state being edited.
  for (const state of CSS_STATES) {
    for (const item of classes) {
      const extra = forced.filter(([id, forcedState]) => forcedState === state && document.nodes[id]?.classes?.includes(item.id)).map(([id]) => `.co-${id}.${cssIdent(item.name)}`);
      const selector = [`.${cssIdent(item.name)}:${state}`, ...extra].join(', ');
      sections.push(section(breakpoints, (emit) => emit(selector, breakpoints.map((_, index) => declarationMap(styleDeclarations(valuesAt<StyleValues>(document, item.styles.states?.[state] as never, index)))))));
    }
  }

  // 3. The nodes' own rules: layout, styles, frame, visibility.
  sections.push(
    section(breakpoints, (emit) => {
      for (const node of nodes) emit(`.co-${node.id}.co-${node.id}`, breakpoints.map((_, index) => nodeDeclarations(document, node, index, classes)));
    }),
  );

  // 4. The nodes' own state styles.
  for (const state of CSS_STATES) {
    sections.push(
      section(breakpoints, (emit) => {
        for (const node of nodes) {
          const selector = options.forcedStates?.[node.id] === state ? `.co-${node.id}:${state}, .co-${node.id}.co-${node.id}` : `.co-${node.id}:${state}`;
          emit(selector, breakpoints.map((_, index) => declarationMap(styleDeclarations(valuesAt<StyleValues>(document, node.styles.states?.[state] as never, index)))));
        }
      }),
    );
  }

  // 5. The nodes' parts: `.co-<id> .co-<id>__<part>`.
  sections.push(
    section(breakpoints, (emit) => {
      for (const node of nodes) {
        for (const [part, styles] of partsOf(node)) emit(`.co-${node.id} .co-${node.id}__${part}`, perBreakpoint(document, breakpoints, styles));
      }
    }),
  );

  // 6. The parts in the element's states. In the editor, the selected node's parts show the state being edited.
  for (const state of CSS_STATES) {
    sections.push(
      section(breakpoints, (emit) => {
        for (const node of nodes) {
          for (const [part, styles] of partsOf(node)) {
            const selector = `.co-${node.id}:${state} .co-${node.id}__${part}`;
            const forcedHere = options.forcedStates?.[node.id] === state ? `, .co-${node.id}.co-${node.id} .co-${node.id}__${part}` : '';
            emit(selector + forcedHere, perBreakpoint(document, breakpoints, styles.states?.[state] as Styles | undefined));
          }
        }
      }),
    );
  }

  return sections.filter((css) => css !== '').join('\n\n');
}

/** A node's part styles, by part name (names that are safe in a selector only). */
function partsOf(node: Node): Array<[string, Styles]> {
  return Object.entries(node.styles.parts ?? {}).filter(([part, styles]) => styles && typeof styles === 'object' && /^[a-z][a-z0-9-]*$/.test(part));
}

function perBreakpoint(document: Document, breakpoints: Breakpoint[], styles: Styles | undefined): Array<Map<string, string>> {
  return breakpoints.map((_, index) => declarationMap(styleDeclarations(valuesAt<StyleValues>(document, styles as never, index))));
}

type Emit = (selector: string, perBreakpoint: Array<Map<string, string>>) => void;

/**
 * A part of the stylesheet: plain rules, then media ranges (widest first, so it reads from
 * desktop down). `fill` adds each selector's declarations per breakpoint: what is the same
 * everywhere goes in the plain rule, the rest in a range per run of breakpoints with one value.
 */
function section(breakpoints: Breakpoint[], fill: (emit: Emit) => void): string {
  const base: string[] = [];
  const ranged = new Map<string, { start: number; end: number; rules: string[] }>();

  fill((selector, perBreakpoint) => {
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
  });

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

/**
 * The normal values that apply to a node at a breakpoint, its classes included (the node's own
 * styles first, then its classes from the last in the site-wide order): for the parent padding a
 * framed child is offset by.
 */
function appliedStyles(document: Document, node: Node, index: number, classes: CssClass[]): StyleValues {
  const own = node.classes ?? [];
  const targets = [node.styles, ...classes.filter((item) => own.includes(item.id)).reverse().map((item) => item.styles)];
  const merged: StyleValues = {};
  for (const styles of targets) {
    for (const [property, value] of Object.entries(valuesAt<StyleValues>(document, styles as never, index))) {
      if (!(property in merged)) merged[property] = value;
    }
  }
  return merged;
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
function nodeDeclarations(document: Document, node: Node, index: number, classes: CssClass[]): Map<string, string> {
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
  const layout = layoutAt(document, node, index);
  // A linked container renders as an <a>, inline by default: keep it a block (flex and grid set their own display).
  if (node.link && node.layout && layout.mode !== 'flex' && layout.mode !== 'grid') add('display: block');
  layoutDeclarations(layout).forEach(add);
  styleDeclarations(valuesAt<StyleValues>(document, node.styles as never, index)).forEach(add);
  frame.forEach(add);
  // Hidden at this breakpoint (Advanced > Visibility): replaces any layout display.
  if (hiddenAt(document, node, index)) add('display: none');

  return declarations;
}

function styleDeclarations(values: StyleValues | undefined): string[] {
  if (!values) {
    return [];
  }

  return [
    ...Object.entries(values)
      .filter(([property, value]) => property !== 'customCss' && isAllowedStyleProperty(property) && isSafeStyleValue(value))
      .map(([property, value]) => `${toKebabCase(property)}: ${value}`),
    // Custom CSS last: its declarations win over the panel's.
    ...customDeclarations(values.customCss),
  ];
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
    add('flex-wrap', layout.wrap === true ? 'wrap' : typeof layout.wrap === 'string' && ['nowrap', 'wrap', 'wrap-reverse'].includes(layout.wrap) ? layout.wrap : undefined);
    add('gap', safe(layout.gap));
    // Separate column and row gaps, after gap so they win over it.
    add('column-gap', safe(layout.columnGap));
    add('row-gap', safe(layout.rowGap));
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

function frameDeclarations(node: Node, document: Document, index: number, classes: CssClass[]): string[] {
  const parent = node.parent ? document.nodes[node.parent] : undefined;
  const frame = frameAt(document, node, index);

  // frame is ignored unless the parent is freeform at this breakpoint (spec §6).
  if (!parent || !frame || layoutModeAt(document, parent, index) !== 'freeform') {
    return [];
  }

  // x/y are relative to the parent's content box (spec §6), but an absolutely positioned box is
  // placed from the parent's padding edge, so add the parent's padding.
  // The parent's padding as it applies: its classes' and its own.
  const padding = paddingOf(appliedStyles(document, parent, index, classes));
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
