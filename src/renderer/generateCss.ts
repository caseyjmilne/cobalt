import { STYLE_PROPERTIES } from '../document/styleProperties.js';
import type { Document, FrameSize, FrameValues, LayoutMode, LayoutValues, Node, NodeId, StyleValues } from '../document/types';

const ALLOWED = new Set<string>(STYLE_PROPERTIES);
const UNSAFE_VALUE = /[;{}<]|expression\(/i;

/**
 * Builds one `.pb-<id>` rule per node from its base layout, base styles and, inside freeform
 * parents, its base frame. Breakpoints and states are not handled yet.
 *
 * `frameOverrides` replaces frame values without changing the document, e.g. while dragging.
 */
export function generateCss(document: Document, frameOverrides: Record<NodeId, Partial<FrameValues>> = {}): string {
  const rules: string[] = [];

  for (const node of Object.values(document.nodes)) {
    if (node.flags.hidden) {
      continue;
    }

    const frame = frameDeclarations(node, document, frameOverrides[node.id]);

    // Framed nodes sit exactly at x/y: reset browser default margins, before the node's own styles.
    const declarations = [
      ...(frame.length > 0 ? ['margin: 0'] : []),
      ...layoutDeclarations(node.layout?.base),
      ...styleDeclarations(node.styles.base),
      ...frame,
    ];

    // A freeform container is the positioning context for its framed children.
    if (layoutMode(node) === 'freeform') {
      declarations.unshift('position: relative');
    }

    if (declarations.length > 0) {
      rules.push(`.pb-${node.id} {\n  ${declarations.join(';\n  ')};\n}`);
    }
  }

  return rules.join('\n\n');
}

function styleDeclarations(values: StyleValues | undefined): string[] {
  if (!values) {
    return [];
  }

  return Object.entries(values)
    .filter(([property, value]) => ALLOWED.has(property) && typeof value === 'string' && !UNSAFE_VALUE.test(value))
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
  const safe = (value: string | undefined) => (value !== undefined && !UNSAFE_VALUE.test(value) ? value : undefined);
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

function frameDeclarations(node: Node, document: Document, override?: Partial<FrameValues>): string[] {
  const parent = node.parent ? document.nodes[node.parent] : undefined;
  const frame: FrameValues | undefined = node.frame?.base && { ...node.frame.base, ...override };

  // frame is ignored unless the parent is freeform (spec §6).
  if (!parent || !frame || layoutMode(parent) !== 'freeform') {
    return [];
  }

  // x/y are relative to the parent's content box (spec §6), but an absolutely positioned box is
  // placed from the parent's padding edge, so add the parent's padding.
  const padding = paddingOf(parent.styles.base);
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

function layoutMode(node: Node): LayoutMode {
  return node.layout?.base?.mode ?? 'flow';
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
    typeof value === 'string' && value.trim() !== '' && !UNSAFE_VALUE.test(value) ? value.trim() : undefined;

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
