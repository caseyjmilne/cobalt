import type { ElementBehaviour } from './manifest';

export const rootBehaviour: ElementBehaviour = {
  render: ({ attributes, children }) => <div {...attributes}>{children}</div>,
};
