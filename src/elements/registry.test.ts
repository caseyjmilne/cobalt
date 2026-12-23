import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { definitionFromManifest, type ElementManifest } from './manifest';
import { getElement, registerElement, registerPluginElements, registry } from './registry';

const button: ElementManifest = {
  name: 'acme/button',
  title: 'Button',
  icon: '<svg viewBox="0 0 16 16"></svg>',
  props: {
    text: { type: 'string', label: 'Text', default: 'Click me' },
    url: { type: 'url', label: 'Link', default: '' },
    size: { type: 'enum', enum: ['sm', 'lg'], default: 'sm' },
    count: { type: 'number', default: 1 },
    secret: { type: 'string', control: 'none' },
  },
  children: { allowed: [] },
  styles: { spacing: ['padding'], typography: true },
};

describe('built-in elements', () => {
  it('come from their element.json manifests', () => {
    expect([...registry.keys()].slice(0, 4)).toEqual(['root', 'box', 'flex', 'text']);
    const text = getElement('text')!;
    expect(text.label).toBe('Text');
    expect(text.defaultProps).toEqual({ tag: 'p', content: 'Text' });
    expect(text.allowedChildren).toEqual([]);
    expect(text.controls.content.map((control) => [control.key, control.control])).toEqual([
      ['tag', 'select'],
      ['content', 'rich-text'],
    ]);
    expect(text.controls.style.map((group) => group.id)).toEqual(['spacing', 'position', 'typography', 'background', 'border', 'effects', 'flexChild', 'customCss']);
    expect(text.styleProperties).toContain('fontSize');
    expect(text.styleProperties).not.toContain('width');
    expect(getElement('box')!.defaultStyles).toEqual({ base: { minHeight: '120px' } });
    expect(getElement('root')!.inserter).toBe(false);
  });
});

describe('definitionFromManifest', () => {
  const render = () => null;

  it('derives defaults and content controls from the props, in order', () => {
    const definition = definitionFromManifest(button, { render });

    expect(definition.defaultProps).toEqual({ text: 'Click me', url: '', size: 'sm', count: 1 });
    expect(definition.controls.content).toEqual([
      { key: 'text', label: 'Text', control: 'text', default: 'Click me' },
      { key: 'url', label: 'Link', control: 'text', default: '' },
      { key: 'size', label: 'size', control: 'select', options: [{ value: 'sm', label: 'sm' }, { value: 'lg', label: 'lg' }], default: 'sm' },
      { key: 'count', label: 'count', control: 'text', default: '1', valueType: 'number' },
    ]);
  });

  it('shows the style groups the manifest turns on, in the panel order, with only the supported controls', () => {
    const definition = definitionFromManifest(button, { render });
    expect(definition.controls.style.map((group) => group.id)).toEqual(['spacing', 'typography', 'flexChild', 'customCss']);
    expect(definition.controls.style[0].controls.map((control) => control.key)).toEqual(['padding']);
    expect(definition.styleProperties).toEqual(expect.arrayContaining(['padding', 'paddingTop', 'fontSize']));
    expect(definition.styleProperties).not.toContain('margin');
  });

  it('resolves presets, removals and lists', () => {
    const groups = (styles: ElementManifest['styles']) => definitionFromManifest({ name: 'acme/x', title: 'X', props: {}, styles }, { render }).controls.style.map((group) => group.id);
    expect(groups('container')).toEqual(['spacing', 'size', 'position', 'background', 'border', 'effects', 'flexChild', 'customCss']);
    expect(groups({ preset: 'container', border: false, typography: true })).toEqual(['spacing', 'size', 'position', 'typography', 'background', 'effects', 'flexChild', 'customCss']);
    expect(groups('media')).toEqual(['spacing', 'size', 'position', 'border', 'effects', 'flexChild', 'customCss']);
    // Every element can sit in a flex container (shown there only), unless it opts out.
    expect(groups(undefined)).toEqual(['flexChild', 'customCss']);
    expect(groups({ preset: 'text', flexChild: false })).toEqual(['spacing', 'position', 'typography', 'background', 'border', 'effects', 'customCss']);
  });

  it('defaults to no children, the box icon and the inserter', () => {
    const plain = definitionFromManifest({ name: 'acme/plain', title: 'Plain', props: {} }, { render });
    expect(plain.allowedChildren).toEqual([]);
    expect(plain.icon).toBe('box');
    expect(plain.inserter).toBe(true);
  });
});

describe('plugin elements', () => {
  afterEach(() => {
    delete window.cobaltElements;
  });

  it('registers manifests with the renderers their editor scripts queued', () => {
    window.cobaltElements = [
      { name: 'acme/button', render: ({ props, attributes, h }) => h('a', { ...attributes, href: String(props.url) }, String(props.text)) },
    ];

    registerPluginElements([button]);

    const element = getElement('acme/button')!;
    const html = renderToStaticMarkup(createElement(element.render, { node: {} as never, props: { ...element.defaultProps, url: '/x' }, attributes: { className: 'co-n_aaaaaa', 'data-co-id': 'n_aaaaaa', 'data-co-type': 'acme/button' }, h: createElement }));
    expect(html).toBe('<a class="co-n_aaaaaa" data-co-id="n_aaaaaa" data-co-type="acme/button" href="/x">Click me</a>');
  });

  it('shows a placeholder for an element without a renderer, and attaches one pushed later', () => {
    registerPluginElements([{ ...button, name: 'acme/late', title: 'Late' }]);
    const props = { node: {} as never, props: {}, attributes: { className: 'co-n_bbbbbb', 'data-co-id': 'n_bbbbbb', 'data-co-type': 'acme/late' }, h: createElement };

    expect(renderToStaticMarkup(createElement(getElement('acme/late')!.render, props))).toContain('Late (no editor preview)');

    (window.cobaltElements as { push: (...items: unknown[]) => number }).push({ name: 'acme/late', render: ({ h }: { h: typeof createElement }) => h('hr') });
    expect(renderToStaticMarkup(createElement(getElement('acme/late')!.render, props))).toBe('<hr/>');
  });

  it('refuses invalid manifests and taken names', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(registerElement({ name: 'Bad Name', title: 'x', props: {} })).toBe(false);
    expect(registerElement({ name: 'acme/odd', title: 'Odd', props: {}, styles: { shadow: true } as never })).toBe(false);
    expect(registerElement({ name: 'acme/odd', title: 'Odd', props: {}, styles: { spacing: ['color'] } })).toBe(false);
    expect(registerElement({ name: 'acme/odd', title: 'Odd', props: {}, styles: 'fancy' as never })).toBe(false);
    expect(registerElement({ name: 'text', title: 'Again', props: {} })).toBe(false);
    warn.mockRestore();
  });
});
