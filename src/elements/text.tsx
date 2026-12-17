import { createElement, useRef } from 'react';
import { useEditorStore } from '../editor/editorStore';
import { backgroundGroup, spacingGroup, typographyGroup } from './controlGroups';
import { sanitizeInlineHtml } from './sanitizeInlineHtml';
import type { ElementDefinition, ElementRenderProps } from './types';

const TEXT_TAGS = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'span', 'div'];

type TextProps = { tag: string; content: string };

function TextRender({ node, props, attributes }: ElementRenderProps<TextProps>) {
  const html = sanitizeInlineHtml(props.content);

  // While the text is typed in on the canvas, its live updates to the store must not reset the
  // element's HTML (and the caret): keep rendering what it had when editing started.
  const editing = useEditorStore((state) => state.editing?.id === node.id);
  const frozen = useRef(html);
  if (!editing) frozen.current = html;

  return createElement(TEXT_TAGS.includes(props.tag) ? props.tag : 'p', {
    ...attributes,
    dangerouslySetInnerHTML: { __html: editing ? frozen.current : html },
  });
}

export const textElement: ElementDefinition<TextProps> = {
  type: 'text',
  label: 'Text',
  icon: 'text',
  defaultProps: { tag: 'p', content: 'Text' },
  allowedChildren: [],
  controls: {
    content: [
      { key: 'tag', label: 'HTML tag', control: 'select', default: 'p', options: TEXT_TAGS.map((tag) => ({ value: tag, label: tag })) },
      { key: 'content', label: 'Text', control: 'rich-text' },
    ],
    style: [typographyGroup, spacingGroup, backgroundGroup],
  },
  render: TextRender,
};
