import type { ComponentType, createElement, ReactNode } from 'react';
import type { Node, Props, Styles } from '../document/types';

export interface NodeAttributes {
  className: string;
  'data-co-id': string;
  /** Editor only, for editor CSS such as the empty text placeholder. */
  'data-co-type': string;
}

export interface ElementRenderProps<P extends Props = Props> {
  node: Node;
  /** The node's props merged over the element's default props. */
  props: P;
  /** Spread onto the element's root DOM node: the `co-<id>` class the CSS targets and `data-co-id` for measuring and hit-testing. */
  attributes: NodeAttributes;
  children?: ReactNode;
  /** React's createElement, so elements from plugins render without bundling React. */
  h: typeof createElement;
}

export type ControlType =
  | 'select'
  | 'text'
  | 'number+unit'
  | 'color'
  | 'segmented'
  /** Four number+unit inputs (top, right, bottom, left) with a "link all sides" toggle. */
  | 'sides'
  /** Inline HTML text, typed in the panel or directly in the element on the canvas. */
  | 'rich-text';

export interface ControlOption {
  value: string;
  label: string;
}

export interface ControlDef {
  /** A prop name (Content tab) or a camelCase CSS property (Style tab). */
  key: string;
  label: string;
  control: ControlType;
  options?: ControlOption[];
  default?: string;
  /** For number+unit and sides. An empty string means unitless. */
  units?: string[];
  /** For sides: the four longhand properties, top, right, bottom, left. */
  sides?: [string, string, string, string];
  /**
   * Whether the setting can differ per breakpoint (be overridden on tablet or mobile). Defaults to
   * true for style controls and false for content controls: there is one HTML structure, so a tag
   * or text is the same at every breakpoint. Off, the control is disabled except on the base
   * breakpoint (desktop).
   */
  responsive?: boolean;
  /** Content controls: the prop's value type (manifest prop type); edits are stored as that type. */
  valueType?: 'string' | 'number' | 'boolean';
}

/** Whether a control can be set at a breakpoint other than the base one. */
export function isResponsiveControl(def: ControlDef, tab: 'content' | 'style'): boolean {
  return def.responsive ?? tab === 'style';
}

export interface ControlGroup {
  id: string;
  label: string;
  controls: ControlDef[];
}

export interface ElementControls {
  content: ControlDef[];
  style: ControlGroup[];
}

/**
 * An element type as the editor uses it, built from its manifest (element.json, see manifest.ts)
 * and its behaviour (render).
 */
export interface ElementDefinition<P extends Props = Props> {
  type: string;
  label: string;
  /** A Cobalt icon name (page, box, text, …) or SVG markup, shown in the layers and settings panels. */
  icon: string;
  category: string;
  /** Offered in the Elements panel. */
  inserter: boolean;
  /** The style properties a node of this type may set on itself (its manifest's style features). */
  styleProperties: string[];
  defaultProps: P;
  /** Styles a newly inserted node starts with. */
  defaultStyles?: Styles;
  /** Child types this element accepts: null for any type, an empty array for none. */
  allowedChildren: string[] | null;
  render: ComponentType<ElementRenderProps<P>>;
  /** Settings panel controls. */
  controls: ElementControls;
}
