import { createElement } from 'react';
import { sanitizeInlineHtml } from './sanitizeInlineHtml';
import { backgroundGroup, spacingGroup, typographyGroup } from './controlGroups';
import type { ElementDefinition } from './types';

const TEXT_TAGS = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'span', 'div'];

type TextProps = { tag: string; content: string };

export const textElement: ElementDefinition<TextProps> = {
  type: 'text',
  label: 'Text',
  icon: 'text',
  defaultProps: { tag: 'p', content: 'Text' },
  allowedChildren: [],
  controls: {
    content: [
      { key: 'tag', label: 'HTML tag', control: 'select', default: 'p', options: TEXT_TAGS.map((tag) => ({ value: tag, label: tag })) },
      { key: 'content', label: 'Text', control: 'canvas-text' },
    ],
    style: [typographyGroup, spacingGroup, backgroundGroup],
  },
  render: ({ props, attributes }) =>
    createElement(TEXT_TAGS.includes(props.tag) ? props.tag : 'p', {
      ...attributes,
      dangerouslySetInnerHTML: { __html: sanitizeInlineHtml(props.content) },
    }),
};
