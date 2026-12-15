import { STYLE_PROPERTIES } from '../document/styleProperties.js';
import type { Document, FrameSize, FrameValues, LayoutMode, Node, StyleValues } from '../document/types';

const ALLOWED = new Set<string>(STYLE_PROPERTIES);
const UNSAFE_VALUE = /[;{}<]|expression\(/i;

/**
 * Builds one `.pb-<id>` rule per node from its base styles and, inside freeform parents, its base frame.
 * Breakpoints and states are not handled yet.
 */
export function generateCss(document: Document): string {
  const rules: string[] = [];

  for (const node of Object.values(document.nodes)) {
    if (node.flags.hidden) {
      continue;
    }

    const frame = frameDeclarations(node, document);

    // Framed nodes sit exactly at x/y: reset browser default margins, before the node's own styles.
    const declarations = [...(frame.length > 0 ? ['margin: 0'] : []), ...styleDeclarations(node.styles.base), ...frame];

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

function frameDeclarations(node: Node, document: Document): string[] {
  const parent = node.parent ? document.nodes[node.parent] : undefined;
  const frame: FrameValues | undefined = node.frame?.base;

  // frame is ignored unless the parent is freeform (spec §6).
  if (!parent || !frame || layoutMode(parent) !== 'freeform') {
    return [];
  }

  const declarations = ['position: absolute', `left: ${px(frame.x)}`, `top: ${px(frame.y)}`];

  const width = size(frame.w);
  const height = size(frame.h);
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

function size(value: FrameSize | undefined): string | null {
  if (value === 'fill') return '100%';
  if (value === 'auto') return 'auto';
  if (typeof value === 'number' && Number.isFinite(value)) return `${value}px`;
  return null;
}

function toKebabCase(property: string): string {
  return property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}
