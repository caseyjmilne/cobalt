import { describe, expect, it } from 'vitest';
import { getElement, registerElement } from '../elements/registry';
import { templateHtmlProps } from '../elements/template';
import { editableElement, inlineEditProp } from './useInlineEdit';

describe('inline editing from templates', () => {
  it('types into the template\'s inline HTML prop, for Cobalt\'s Text as for any element', () => {
    expect(inlineEditProp('text')).toBe('content');
    expect(inlineEditProp('box')).toBeUndefined();
    registerElement({
      name: 'acme/quote',
      title: 'Quote',
      props: { body: { type: 'rich-text', default: 'Quote' }, cite: { type: 'rich-text', default: '' } },
      template: { tag: 'figure', children: [{ tag: 'blockquote', children: [{ html: 'body' }] }, { tag: 'figcaption', children: [{ html: 'cite' }] }] },
    });
    expect(templateHtmlProps({ tag: 'figure', children: [{ tag: 'p', children: [{ html: 'body' }] }, { html: 'cite' }] })).toEqual(['body', 'cite']);
    expect(getElement('acme/quote')).toBeDefined();
    expect(inlineEditProp('acme/quote')).toBe('body');
  });

  it('finds the node\'s own marked tag, not a child node\'s, else the root', () => {
    document.body.innerHTML = `
      <figure data-co-id="n_quote001"><blockquote data-co-edit="body">Hi</blockquote>
        <div data-co-id="n_child001"><p data-co-edit="body">Child</p></div></figure>
      <p data-co-id="n_text0001" data-co-edit="content">Text</p>
      <div data-co-id="n_code0001">Code</div>`;
    const node = (id: string) => document.querySelector<HTMLElement>(`[data-co-id="${id}"]`)!;
    expect(editableElement(node('n_quote001'), 'body').tagName).toBe('BLOCKQUOTE');
    expect(editableElement(node('n_text0001'), 'content')).toBe(node('n_text0001'));
    expect(editableElement(node('n_code0001'), 'content')).toBe(node('n_code0001'));
  });
});
