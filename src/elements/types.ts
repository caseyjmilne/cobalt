import type { ComponentType, ReactNode } from 'react';
import type { Node, Props, Styles } from '../document/types';

export interface NodeAttributes {
  className: string;
  'data-pb-id': string;
}

export interface ElementRenderProps<P extends Props = Props> {
  node: Node;
  /** The node's props merged over the element's default props. */
  props: P;
  /** Spread onto the element's root DOM node: the `pb-<id>` class the CSS targets and `data-pb-id` for measuring and hit-testing. */
  attributes: NodeAttributes;
  children?: ReactNode;
}

export interface ElementDefinition<P extends Props = Props> {
  type: string;
  label: string;
  /** Icon name shown in the layers panel. */
  icon: 'page' | 'box' | 'text';
  defaultProps: P;
  /** Styles a newly inserted node starts with. */
  defaultStyles?: Styles;
  /** Child types this element accepts: null for any type, an empty array for none. */
  allowedChildren: string[] | null;
  render: ComponentType<ElementRenderProps<P>>;
}
