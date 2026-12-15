import { createElement } from 'react';
import type { ElementDefinition } from './types';

const BOX_TAGS = ['div', 'section', 'header', 'footer', 'main', 'article', 'aside', 'nav'];

type BoxProps = { tag: string };

export const boxElement: ElementDefinition<BoxProps> = {
  type: 'box',
  label: 'Box',
  icon: 'box',
  defaultProps: { tag: 'div' },
  // An empty box needs a size to be seen, selected and dropped into.
  defaultStyles: { base: { minHeight: '120px' } },
  allowedChildren: null,
  render: ({ props, attributes, children }) =>
    createElement(BOX_TAGS.includes(props.tag) ? props.tag : 'div', attributes, children),
};
