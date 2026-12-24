import type { ComponentType, createElement, ReactNode } from 'react';
import type { Node, Props, Styles } from '../document/types';

export interface NodeAttributes {
  className: string;
  'data-co-id': string;
  /** Editor only, for editor CSS such as the empty text placeholder. */
  'data-co-type': string;
  /** The element's ID (General > ID), when it has one. */
  id?: string;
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

/**
 * A control type: one of the registered controls (src/panels/settings/controls.tsx), Cobalt's
 * (bare names) or a plugin's (vendor/name). 'sides' is the Style tab's four-sided margin or padding.
 */
export type ControlType =
  | 'select'
  | 'text'
  | 'number+unit'
  | 'color'
  | 'segmented'
  /** Four number+unit inputs (top, right, bottom, left) with a "link all sides" toggle. */
  | 'sides'
  /** Inline HTML text, typed in the panel or directly in the element on the canvas. */
  | 'rich-text'
  /** A searchable list of Google fonts, previewed in their own font. */
  | 'font'
  /** A small CSS code editor (custom CSS). */
  | 'code'
  | (string & {});

/** Show a control only while another prop has one of these values. */
export interface ControlCondition {
  prop: string;
  is: string | number | boolean | Array<string | number | boolean>;
}

export interface ControlOption {
  value: string;
  label: string;
  /** A tooltip, e.g. when the label is a symbol. */
  title?: string;
  /** Shown instead of the label (which stays the option's accessible name), e.g. an arrow. */
  icon?: ReactNode;
}

export interface ControlDef {
  /** A prop name (General tab) or a camelCase CSS property (Style tab). */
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
   * or text is the same at every breakpoint. Off, the control still edits from any breakpoint, and
   * the change shows at all of them.
   */
  responsive?: boolean;
  /** Content controls: the prop's value type (manifest prop type); edits are stored as that type. */
  valueType?: 'string' | 'number' | 'boolean';
  /** Shown while the value is empty. */
  placeholder?: string;
  /** Quick values offered under the control. */
  presets?: ControlOption[] | Array<{ value: string; label?: string }>;
  /** Content controls: shown only while another prop has a given value. */
  when?: ControlCondition;
  /** Takes half the row: two such controls in a row sit side by side. */
  half?: boolean;
  /** Shown inside the input, before the value, in place of a label above (e.g. an offset's side: Top). */
  prefix?: string;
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
/** An element's fixed layout: its mode, the settings users edit, and new nodes' values. */
export interface ElementLayout {
  mode: 'flex';
  settings: Array<'direction' | 'justify' | 'align' | 'gap' | 'columnGap' | 'rowGap' | 'wrap'>;
  default: Partial<Record<'direction' | 'justify' | 'align' | 'gap' | 'columnGap' | 'rowGap' | 'wrap', string>>;
}

/** A part of an element: its style properties and Style tab groups. */
export interface ElementPart {
  name: string;
  title: string;
  styleProperties: string[];
  style: ControlGroup[];
}

export interface ElementDefinition<P extends Props = Props> {
  type: string;
  label: string;
  /** A Cobalt icon name (page, box, text, …) or SVG markup, shown in the layers and settings panels. */
  icon: string;
  category: string;
  /** Offered in the Elements panel. */
  inserter: boolean;
  /** The place in the Elements panel: lower first; null after those with one. */
  position: number | null;
  /** The style properties a node of this type may set on itself (its manifest's style features). */
  styleProperties: string[];
  defaultProps: P;
  /** Styles a newly inserted node starts with. */
  defaultStyles?: Styles;
  /** Child types this element accepts: null for any type, an empty array for none. */
  allowedChildren: string[] | null;
  /** The types a node of this type may be placed inside: null for anywhere. */
  allowedParents: string[] | null;
  /** The most children a node of this type may have: null for no limit. */
  maxChildren: number | null;
  render: ComponentType<ElementRenderProps<P>>;
  /** Settings panel controls. */
  controls: ElementControls;
  /** Inner pieces styled on their own (element.json parts), in manifest order. */
  parts: ElementPart[];
  /** The rich-text prop typed in place on the canvas, if any. */
  inlineEdit?: string;
  /** Where a node's link goes (element.json link), or null: no Link setting. */
  link: 'self' | 'content' | null;
  /** A container always laid out in one mode (element.json layout), or null: plain flow. */
  layout: ElementLayout | null;
}
