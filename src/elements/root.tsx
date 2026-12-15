import type { ElementDefinition } from './types';

export const rootElement: ElementDefinition = {
  type: 'root',
  label: 'Page',
  defaultProps: {},
  allowedChildren: null,
  render: ({ className, children }) => <div className={className}>{children}</div>,
};
