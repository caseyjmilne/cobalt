import { beforeAll, describe, expect, it, vi } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import { insertTree } from '../document/mutations';
import { useDocumentStore } from '../document/store';
import type { Document } from '../document/types';
import { validateDocument } from '../document/validate';
import { getPattern, registerPattern, registerPatterns, type Pattern } from './patterns';
import { registerElement } from './registry';

const card: Pattern = {
  name: 'acme/card',
  title: 'Card',
  content: {
    type: 'box',
    name: 'Card',
    props: { tag: 'article' },
    styles: { base: { paddingTop: '24px' }, states: { hover: { base: { opacity: '0.9' } } } },
    children: [{ type: 'text', props: { tag: 'h3', content: 'Title' } }, { type: 'text' }],
  },
};

beforeAll(() => {
  registerElement({ name: 'acme/tab', title: 'Tab', props: {}, children: { allowed: null, parent: ['acme/tabs'] } }, {});
});

describe('patterns', () => {
  it('register from the config, refusing ones with unknown types or taken names', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    registerPatterns([card, { ...card, name: 'acme/broken', content: { type: 'box', children: [{ type: 'acme/nope' }] } }, card]);
    expect(getPattern('acme/card')?.title).toBe('Card');
    expect(getPattern('acme/broken')).toBeUndefined();
    expect(warn.mock.calls.map((call) => call[0])).toEqual([
      expect.stringContaining('unknown element types acme/nope'),
      expect.stringContaining('already registered'),
    ]);
    expect(registerPattern({ ...card, name: 'acme/root', content: { type: 'root' } })).toBe(false);
    warn.mockRestore();
  });

  it('insert as ordinary nodes, over the elements\' defaults', () => {
    const { document, id } = insertTree(structuredClone(minimal) as Document, { tree: card.content, parentId: 'n_hero01' });
    const root = document.nodes[id];
    expect(root).toMatchObject({ type: 'box', name: 'Card', parent: 'n_hero01', props: { tag: 'article' } });
    // Box's default minHeight stays under the pattern's padding.
    expect(root.styles).toEqual({ base: { minHeight: '120px', paddingTop: '24px' }, states: { hover: { base: { opacity: '0.9' } } } });
    const [title, body] = root.children.map((childId) => document.nodes[childId]);
    expect(title.props).toEqual({ tag: 'h3', content: 'Title' });
    expect(body.props).toEqual({ tag: 'p', content: 'Text' });
    expect(document.nodes.n_hero01.children.at(-1)).toBe(id);
    expect(validateDocument(document)).toEqual([]);
  });

  it('are refused where the children rules do not allow them', () => {
    expect(() => insertTree(structuredClone(minimal) as Document, { tree: { type: 'acme/tab' }, parentId: 'n_hero01' })).toThrow('not allowed');
  });

  it('are one change in the history', () => {
    useDocumentStore.getState().setDocument(structuredClone(minimal) as Document);
    const id = useDocumentStore.getState().insertTree({ tree: card.content, parentId: 'root' }, 'Card');
    expect(id).not.toBeNull();
    expect(Object.keys(useDocumentStore.getState().document.nodes)).toHaveLength(Object.keys(minimal.nodes).length + 3);
    useDocumentStore.getState().undo();
    expect(Object.keys(useDocumentStore.getState().document.nodes)).toHaveLength(Object.keys(minimal.nodes).length);
  });
});
