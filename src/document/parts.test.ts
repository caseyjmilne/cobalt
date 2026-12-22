import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import { useEditorStore } from '../editor/editorStore';
import { getElement, registerElement } from '../elements/registry';
import { insertNode } from './mutations';
import { useDocumentStore } from './store';
import type { Document } from './types';
import { validateDocument } from './validate';

beforeAll(() => {
  registerElement({
    name: 'acme/button',
    title: 'Button',
    props: { text: { type: 'string', default: 'Go' } },
    styles: 'text',
    parts: { icon: { title: 'Icon', styles: { typography: ['color'], spacing: ['margin'] } } },
    template: { tag: 'a', children: [{ tag: 'span', part: 'icon', children: ['→'] }, '{{text}}'] },
  });
});

const store = () => useDocumentStore.getState();
const editor = () => useEditorStore.getState();

beforeEach(() => {
  const document = insertNode(structuredClone(minimal) as Document, { type: 'acme/button', parentId: 'n_hero01', id: 'n_button1' }).document;
  store().setDocument(document);
  useEditorStore.setState({ selectedId: 'n_button1', activeTarget: 'local', activeState: 'normal', activePart: null, activeBreakpointId: 'desktop' });
});

describe('parts', () => {
  it('come from the manifest with their own style controls', () => {
    const [icon] = getElement('acme/button')!.parts;
    expect(icon.name).toBe('icon');
    expect(icon.styleProperties).toContain('color');
    expect(icon.styleProperties).not.toContain('fontSize');
    expect(icon.style.map((group) => group.id)).toEqual(['spacing', 'typography']);
  });

  it('are refused in manifests when malformed, and templates may only name declared ones', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(registerElement({ name: 'acme/bad', title: 'Bad', props: {}, parts: { Icon: { title: '', styles: 'nope' as never } }, template: { tag: 'a', children: [{ tag: 'i', part: 'badge' }] } })).toBe(false);
    expect(warn.mock.calls[0][0]).toMatch(/parts\.Icon: a part name[\s\S]*parts\.Icon\.title[\s\S]*parts\.Icon\.styles[\s\S]*template\.children\[0\]\.part/);
    warn.mockRestore();
  });

  it('are styled through the active part, in states too, as the node\'s own styles', () => {
    expect(editor().setActivePart('icon')).toBe(true);
    expect(store().setStyle('n_button1', 'desktop', 'color', '#f00')).toBe(true);
    editor().setActiveState('hover');
    expect(store().setStyle('n_button1', 'desktop', 'color', '#00f')).toBe(true);
    expect(store().setStyle('n_button1', 'desktop', 'fontSize', '20px')).toBe(false);

    expect(store().document.nodes.n_button1.styles.parts).toEqual({ icon: { base: { color: '#f00' }, states: { hover: { base: { color: '#00f' } } } } });
    expect(store().resolveStyle('n_button1', 'tablet', 'color')).toMatchObject({ value: '#00f', source: 'inherited', sourceState: 'hover' });
    expect(validateDocument(store().document)).toEqual([]);

    store().setStyle('n_button1', 'desktop', 'color', null);
    editor().setActiveState('normal');
    store().setStyle('n_button1', 'desktop', 'color', null);
    expect(store().document.nodes.n_button1.styles.parts).toBeUndefined();
  });

  it('only exist on elements that declare them; classes style the whole element', () => {
    expect(editor().setActivePart('badge')).toBe(false);
    editor().setActivePart('icon');
    editor().setSelected('n_title1');
    expect(editor().activePart).toBeNull();

    const document = structuredClone(store().document);
    document.nodes.n_title1.styles.parts = { icon: { base: { color: 'red' } } };
    expect(validateDocument(document).map((error) => error.path)).toEqual(['nodes.n_title1.styles.parts.icon']);
  });
});
