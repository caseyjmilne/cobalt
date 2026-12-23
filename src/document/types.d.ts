// Types for the page builder document format, spec v1.
// Mirrors schema/document.schema.json.

export type NodeId = string;
export type BreakpointId = string;

/** Responsive values: `base` holds desktop values, each breakpoint id holds only its overrides. */
export type Responsive<T> = { base?: T } & { [breakpoint: BreakpointId]: T | undefined };

export interface Breakpoint {
  id: BreakpointId;
  label: string;
  /** Artboard width in the editor (px). */
  width: number;
  /** Media query max-width. `null` for the base breakpoint. */
  maxWidth: number | null;
}

export type PlainValue = string | number | boolean | null | PlainValue[] | { [key: string]: PlainValue };

export type Props = Record<string, PlainValue>;

export type LayoutMode = 'freeform' | 'flex' | 'grid' | 'flow';

export interface LayoutValues {
  mode?: LayoutMode;
  direction?: 'row' | 'column' | 'row-reverse' | 'column-reverse';
  gap?: string;
  align?: 'start' | 'center' | 'end' | 'stretch' | 'baseline';
  justify?: 'start' | 'center' | 'end' | 'between' | 'around' | 'evenly';
  /** flex-wrap. `true` (older documents) means wrap. */
  wrap?: 'nowrap' | 'wrap' | 'wrap-reverse' | boolean;
  /** Grid only, e.g. "repeat(3, 1fr)". */
  columns?: string;
  rows?: string;
  columnGap?: string;
  rowGap?: string;
}

export type Layout = Responsive<LayoutValues>;

/** px number, `auto`, or `fill` (100% of the parent). */
export type FrameSize = number | 'auto' | 'fill';

export interface FrameValues {
  x?: number;
  y?: number;
  w?: FrameSize;
  h?: FrameSize;
  /** Degrees. */
  rotate?: number;
  /** Stacking order within the parent. */
  z?: number;
}

/** Position inside a freeform parent. Stored unscaled. */
export type Frame = Responsive<FrameValues>;

export interface VisibilityValues {
  /** Hidden at this breakpoint (and, unless overridden, narrower ones). */
  hidden?: boolean;
}

/** Per-breakpoint visibility: `base` is desktop, each breakpoint holds only its override. */
export type Visibility = Responsive<VisibilityValues>;

/** camelCase CSS property names (see schema/style-properties.json) mapped to CSS strings. */
export type StyleValues = Record<string, string>;

export type StyleState = 'hover' | 'focus' | 'active';

export type Styles = { base?: StyleValues; states?: Partial<Record<StyleState, Responsive<StyleValues>>>; /** An element's parts (element.json parts), by name. */ parts?: Record<string, Styles> } & {
  [breakpoint: BreakpointId]: StyleValues | Partial<Record<StyleState, Responsive<StyleValues>>> | Record<string, Styles> | undefined;
};

export type BindingSource = 'post' | 'meta' | 'acf' | 'term' | 'user' | 'option' | 'woo' | (string & {});

export interface Binding {
  source: BindingSource;
  /** Field or meta key, or a post property such as post_title. */
  key: string;
  /** `current` or `post:<id>`. */
  context: 'current' | `post:${number}`;
  fallback?: string | number | boolean | null;
  /** Formatter id, e.g. "date:F j, Y", "currency", "excerpt:20". */
  format?: string | null;
}

/** Keyed by the bound prop name. */
export type Bindings = Record<string, Binding>;

export interface NodeFlags {
  hidden: boolean;
  locked: boolean;
}

export interface Node {
  id: NodeId;
  type: string;
  name?: string;
  parent: NodeId | null;
  children: NodeId[];
  /**
   * Global classes: cobalt_class post ids as strings ("12"), in CSS application order (later
   * wins). Always [] on the root.
   */
  classes: string[];
  props: Props;
  /** Containers only. */
  layout?: Layout;
  /** Only when the parent is freeform. */
  frame?: Frame;
  styles: Styles;
  /** Hidden at some breakpoints (display: none there). Not the same as flags.hidden, which hides everywhere. */
  visibility?: Visibility;
  /** The element's HTML id (General > ID): unique in the document, for #anchors and scripts. */
  htmlId?: string;
  /** The element's link (General > Link), where its element.json "link" puts it. */
  link?: NodeLink;
  bindings: Bindings;
  flags: NodeFlags;
}

export interface NodeLink {
  url: string;
  /** Opens in a new tab (target="_blank" rel="noopener"). */
  newTab?: boolean;
}

export interface Document {
  schemaVersion: number;
  rootId: NodeId;
  /** Ordered widest to narrowest; desktop first. */
  breakpoints: Breakpoint[];
  nodes: Record<NodeId, Node>;
}

export interface ValidationError {
  path: string;
  message: string;
}
