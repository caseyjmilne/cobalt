import { createElement } from 'react';
import type { ElementBehaviour } from './manifest';

/** The tags elements/box/element.json allows. */
const BOX_TAGS = ['div', 'section', 'header', 'footer', 'main', 'article', 'aside', 'nav'];

export const boxBehaviour: ElementBehaviour = {
  render: ({ props, attributes, children }) => createElement(BOX_TAGS.includes(String(props.tag)) ? String(props.tag) : 'div', attributes, children),
};
