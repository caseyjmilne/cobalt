import type { ElementDefinition } from './types';

export const rootElement: ElementDefinition = {
  type: 'root',
  label: 'Page',
  icon: 'page',
  defaultProps: {},
  allowedChildren: null,
  controls: { content: [], style: [] },
  render: ({ attributes, children }) => <div {...attributes}>{children}</div>,
};
