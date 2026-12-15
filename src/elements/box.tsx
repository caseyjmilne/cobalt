import { createElement } from 'react';
import type { ElementDefinition } from './types';

const BOX_TAGS = ['div', 'section', 'header', 'footer', 'main', 'article', 'aside', 'nav'];

type BoxProps = { tag: string };

export const boxElement: ElementDefinition<BoxProps> = {
  type: 'box',
  label: 'Box',
  defaultProps: { tag: 'div' },
  allowedChildren: null,
  render: ({ props, className, children }) =>
    createElement(BOX_TAGS.includes(props.tag) ? props.tag : 'div', { className }, children),
};
