import type { ComponentType, ReactNode } from 'react';
import type { Node, Props } from '../document/types';

export interface ElementRenderProps<P extends Props = Props> {
  node: Node;
  /** The node's props merged over the element's default props. */
  props: P;
  /** `pb-<id>`, the class the generated CSS targets. */
  className: string;
  children?: ReactNode;
}

export interface ElementDefinition<P extends Props = Props> {
  type: string;
  label: string;
  defaultProps: P;
  /** Child types this element accepts: null for any type, an empty array for none. */
  allowedChildren: string[] | null;
  render: ComponentType<ElementRenderProps<P>>;
}
