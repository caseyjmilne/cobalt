import { beforeAll, describe, expect, it, vi } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import { registerElement } from '../elements/registry';
import { canContain, insertNode, moveNode } from './mutations';
import type { Document } from './types';
import { validateDocument } from './validate';

/** acme/tab may only go inside acme/tabs, which holds at most two of them. */
beforeAll(() => {
  registerElement({ name: 'acme/tabs', title: 'Tabs', props: {}, children: { allowed: ['acme/tab'], max: 2 } }, {});
  registerElement({ name: 'acme/tab', title: 'Tab', props: {}, children: { allowed: null, parent: ['acme/tabs'] } }, {});
});

function withTabs(): Document {
  let document = insertNode(structuredClone(minimal) as Document, { type: 'acme/tabs', parentId: 'root', id: 'n_tabs0001' }).document;
  document = insertNode(document, { type: 'acme/tab', parentId: 'n_tabs0001', id: 'n_tab00001' }).document;
  return insertNode(document, { type: 'acme/tab', parentId: 'n_tabs0001', id: 'n_tab00002' }).document;
}

describe('children rules', () => {
  it('places a type only inside its allowed parents', () => {
    const document = withTabs();
    expect(canContain(document, 'n_hero01', 'acme/tab')).toBe(false);
    expect(() => moveNode(document, 'n_tab00001', 'n_hero01')).toThrow('not allowed');
  });

  it('refuses a child beyond the parent\'s max, but allows reordering inside it', () => {
    const document = withTabs();
    expect(canContain(document, 'n_tabs0001', 'acme/tab')).toBe(false);
    expect(() => insertNode(document, { type: 'acme/tab', parentId: 'n_tabs0001' })).toThrow('not allowed');
    expect(moveNode(document, 'n_tab00002', 'n_tabs0001', 0).nodes.n_tabs0001.children).toEqual(['n_tab00002', 'n_tab00001']);
  });

  it('are checked by the validator', () => {
    const document = withTabs();
    expect(validateDocument(document)).toEqual([]);
    document.nodes.n_tabs0001.children.push('n_tab00003');
    document.nodes.n_tab00003 = { ...document.nodes.n_tab00001, id: 'n_tab00003' };
    document.nodes.n_tab00001 = { ...document.nodes.n_tab00001, parent: 'n_hero01' };
    document.nodes.n_tabs0001.children = document.nodes.n_tabs0001.children.filter((id) => id !== 'n_tab00001');
    document.nodes.n_hero01.children.push('n_tab00001');
    expect(validateDocument(document).map((error) => [error.path, error.message])).toEqual([
      ['nodes.n_hero01.children.1', '"acme/tab" can only be placed inside "acme/tabs"'],
    ]);
    document.nodes.n_tabs0001.children.push('n_tab00004');
    document.nodes.n_tab00004 = { ...document.nodes.n_tab00003, id: 'n_tab00004' };
    expect(validateDocument(document).map((error) => error.message)).toContain('"acme/tabs" takes at most 2 children');
  });

  it('are checked in manifests', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(registerElement({ name: 'acme/bad', title: 'Bad', props: {}, children: { parent: [], max: 2 } }, {})).toBe(false);
    expect(warn.mock.calls[0][0]).toMatch(/children.parent[\s\S]*children.max: the element takes no children/);
    warn.mockRestore();
  });
});
