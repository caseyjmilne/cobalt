import type { Props, Styles } from '../document/types';
import { getElement } from './registry';

/** One element of a pattern: its props and styles go over the element's defaults. */
export interface PatternNode {
  type: string;
  /** The node's name in the layers panel. */
  name?: string;
  props?: Props;
  styles?: Styles;
  children?: PatternNode[];
}

/** A ready-made tree of elements (pattern.json), checked in PHP when it is registered. */
export interface Pattern {
  name: string;
  title: string;
  description?: string;
  icon?: string;
  category?: string;
  content: PatternNode;
}

const patterns = new Map<string, Pattern>();

export const patternRegistry: ReadonlyMap<string, Pattern> = patterns;

export function getPattern(name: string): Pattern | undefined {
  return patterns.get(name);
}

/** Types in the tree the editor does not know, e.g. an element whose plugin failed to register it. */
function unknownTypes(node: PatternNode): string[] {
  return [...(getElement(node.type) ? [] : [node.type]), ...(node.children ?? []).flatMap(unknownTypes)];
}

/**
 * Registers a pattern. PHP has checked it against the element types; this only refuses one whose
 * types the editor lacks. Returns false (with a warning) when refused or taken.
 */
export function registerPattern(pattern: Pattern): boolean {
  if (!pattern?.name || !pattern.title || !pattern.content?.type) {
    console.warn(`[cobalt] Pattern "${pattern?.name}" not registered: it needs a name, a title and content.`);
    return false;
  }
  const unknown = unknownTypes(pattern.content);
  if (unknown.length > 0 || pattern.content.type === 'root') {
    console.warn(`[cobalt] Pattern "${pattern.name}" not registered: unknown element types ${unknown.join(', ') || 'root'}.`);
    return false;
  }
  if (patterns.has(pattern.name)) {
    console.warn(`[cobalt] Pattern "${pattern.name}" is already registered.`);
    return false;
  }
  patterns.set(pattern.name, pattern);
  return true;
}

/** Registers the patterns from the editor config. */
export function registerPatterns(list: Pattern[] = []): void {
  for (const pattern of list) registerPattern(pattern);
}
