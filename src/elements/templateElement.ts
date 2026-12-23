import { useRef } from 'react';
import { useEditorStore } from '../editor/editorStore';
import type { ElementManifest } from './manifest';
import { renderTemplate, templateHtmlProps } from './template';
import type { ElementDefinition, ElementRenderProps } from './types';

/**
 * The canvas renderer of a template element. Its rich text is typed in place (canvas/useInlineEdit):
 * while that goes on, the live updates to the store must not reset the HTML (and the caret), so
 * the inline HTML props keep what they had when editing started.
 */
export function templateRender(manifest: ElementManifest): ElementDefinition['render'] {
  const template = manifest.template!;
  const htmlProps = templateHtmlProps(template);
  return function TemplateElement({ node, props, attributes, children, h }: ElementRenderProps) {
    const editing = useEditorStore((state) => state.editing?.id === node.id);
    const frozen = useRef(props);
    if (!editing) frozen.current = props;
    const shown = editing ? { ...props, ...Object.fromEntries(htmlProps.map((prop) => [prop, frozen.current[prop]])) } : props;
    return renderTemplate(template, shown, manifest.props, attributes, children, h, true, node.link, manifest.link) as ReturnType<typeof h>;
  };
}
