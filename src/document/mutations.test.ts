import { beforeEach, describe, expect, it, vi } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import { insertNode, moveNode, MutationError, removeNode, renameNode, setNodeFlags, updateFrame } from './mutations';
import { useDocumentStore } from './store';
import type { Document } from './types';
import { validateDocument } from './validate';

const fixture = () => structuredClone(minimal) as Document;

/** A document with a second container: root > [hero > [title], n_side01 (box, flow)]. */
function withSidebar(): Document {
  return insertNode(fixture(), { type: 'box', parentId: 'root', id: 'n_side01' }).document;
}

function expectValid(document: Document) {
  expect(validateDocument(document)).toEqual([]);
}

describe('validateDocument', () => {
  it('accepts the minimal fixture', () => {
    expectValid(fixture());
  });

  it('reports a broken back-reference', () => {
    const document = fixture();
    document.nodes.n_title1.parent = 'root';
    expect(validateDocument(document).map((error) => error.path)).toEqual(['nodes.n_title1.parent']);
  });
});

describe('insertNode', () => {
  it('adds a node with default props at the end of the parent', () => {
    const { document, id } = insertNode(fixture(), { type: 'text', parentId: 'root' });

    expectValid(document);
    expect(id).toMatch(/^n_[a-z0-9]{8}$/);
    expect(document.nodes.root.children).toEqual(['n_hero01', id]);
    expect(document.nodes[id]).toMatchObject({ parent: 'root', children: [], props: { tag: 'p', content: 'Text' } });
    expect(document.nodes[id].frame).toBeUndefined();
  });

  it('inserts at an index and gives containers a flow layout', () => {
    const { document, id } = insertNode(fixture(), { type: 'box', parentId: 'root', index: 0 });

    expectValid(document);
    expect(document.nodes.root.children).toEqual([id, 'n_hero01']);
    expect(document.nodes[id].layout).toEqual({ base: { mode: 'flow' } });
    expect(document.nodes[id].styles).toEqual({ base: { minHeight: '120px' } });
  });

  it('gives children of a freeform parent a frame', () => {
    const { document, id } = insertNode(fixture(), { type: 'text', parentId: 'n_hero01', frame: { x: 40, y: 24 } });

    expectValid(document);
    expect(document.nodes[id].frame).toEqual({ base: { x: 40, y: 24, w: 'auto', h: 'auto' } });
  });

  it('rejects a missing parent, a disallowed child and an unknown type', () => {
    const document = fixture();

    expect(() => insertNode(document, { type: 'text', parentId: 'n_nope001' })).toThrow(MutationError);
    expect(() => insertNode(document, { type: 'box', parentId: 'n_title1' })).toThrow(MutationError);
    expect(() => insertNode(document, { type: 'video', parentId: 'root' })).toThrow(MutationError);
    expect(() => insertNode(document, { type: 'root', parentId: 'n_hero01' })).toThrow(MutationError);
    expect(() => insertNode(document, { type: 'text', parentId: 'root', id: 'n_hero01' })).toThrow(MutationError);
    expect(document).toEqual(fixture());
  });

  it('does not mutate the input document', () => {
    const document = fixture();
    insertNode(document, { type: 'text', parentId: 'root' });
    expect(document).toEqual(fixture());
  });
});

describe('moveNode', () => {
  it('reparents a node and keeps every back-reference', () => {
    const document = moveNode(withSidebar(), 'n_title1', 'n_side01');

    expectValid(document);
    expect(document.nodes.n_hero01.children).toEqual([]);
    expect(document.nodes.n_side01.children).toEqual(['n_title1']);
    expect(document.nodes.n_title1.parent).toBe('n_side01');
  });

  it('reorders within the same parent, with the index counted without the moved node', () => {
    const document = moveNode(withSidebar(), 'n_hero01', 'root', 1);

    expectValid(document);
    expect(document.nodes.root.children).toEqual(['n_side01', 'n_hero01']);
  });

  it('sets the frame when given one and keeps the old frame otherwise', () => {
    const intoFlow = moveNode(withSidebar(), 'n_title1', 'n_side01');
    expect(intoFlow.nodes.n_title1.frame).toEqual(fixture().nodes.n_title1.frame);

    const back = moveNode(intoFlow, 'n_title1', 'n_hero01', 0, { frame: { x: 10, y: 20 } });
    expectValid(back);
    expect(back.nodes.n_title1.frame?.base).toMatchObject({ x: 10, y: 20, w: 640 });
  });

  it('rejects moving the root, into itself, into a descendant or into a disallowed parent', () => {
    const document = withSidebar();

    expect(() => moveNode(document, 'root', 'n_hero01')).toThrow(MutationError);
    expect(() => moveNode(document, 'n_hero01', 'n_hero01')).toThrow(MutationError);
    const nested = moveNode(document, 'n_side01', 'n_hero01');
    expect(() => moveNode(nested, 'n_hero01', 'n_side01')).toThrow(MutationError);
    expect(() => moveNode(document, 'n_side01', 'n_title1')).toThrow(MutationError);
    expect(() => moveNode(document, 'n_nope001', 'root')).toThrow(MutationError);
  });
});

describe('removeNode', () => {
  it('removes the node and its descendants', () => {
    const document = removeNode(fixture(), 'n_hero01');

    expectValid(document);
    expect(Object.keys(document.nodes)).toEqual(['root']);
    expect(document.nodes.root.children).toEqual([]);
  });

  it('rejects removing the root or a missing node', () => {
    expect(() => removeNode(fixture(), 'root')).toThrow(MutationError);
    expect(() => removeNode(fixture(), 'n_nope001')).toThrow(MutationError);
  });
});

describe('updateFrame', () => {
  it('merges values into the base frame', () => {
    const document = updateFrame(fixture(), 'n_title1', { x: 300, y: 12 });

    expectValid(document);
    expect(document.nodes.n_title1.frame?.base).toEqual({ x: 300, y: 12, w: 640, h: 'auto', rotate: 0, z: 1 });
  });

  it('writes a breakpoint override', () => {
    const document = updateFrame(fixture(), 'n_title1', { w: 'fill' }, 'mobile');

    expectValid(document);
    expect(document.nodes.n_title1.frame?.mobile).toEqual({ w: 'fill' });
  });

  it('rejects bad values, unknown breakpoints and the root', () => {
    expect(() => updateFrame(fixture(), 'n_title1', { x: Number.NaN })).toThrow(MutationError);
    expect(() => updateFrame(fixture(), 'n_title1', { w: -5 })).toThrow(MutationError);
    expect(() => updateFrame(fixture(), 'n_title1', { z: 1.5 })).toThrow(MutationError);
    expect(() => updateFrame(fixture(), 'n_title1', { x: 1 }, 'wide')).toThrow(MutationError);
    expect(() => updateFrame(fixture(), 'root', { x: 1 })).toThrow(MutationError);
  });
});

describe('renameNode', () => {
  it('sets a trimmed name', () => {
    const document = renameNode(fixture(), 'n_title1', '  Headline ');
    expectValid(document);
    expect(document.nodes.n_title1.name).toBe('Headline');
  });

  it('clears the name for empty input', () => {
    expect('name' in renameNode(fixture(), 'n_title1', '   ').nodes.n_title1).toBe(false);
    expect('name' in renameNode(fixture(), 'n_title1', null).nodes.n_title1).toBe(false);
  });

  it('rejects the root', () => {
    expect(() => renameNode(fixture(), 'root', 'Home')).toThrow(MutationError);
  });
});

describe('setNodeFlags', () => {
  it('sets hidden and locked', () => {
    const document = setNodeFlags(fixture(), 'n_title1', { hidden: true });
    expectValid(document);
    expect(document.nodes.n_title1.flags).toEqual({ hidden: true, locked: false });
  });

  it('rejects hiding or locking the root', () => {
    expect(() => setNodeFlags(fixture(), 'root', { hidden: true })).toThrow(MutationError);
    expect(() => setNodeFlags(fixture(), 'root', { locked: true })).toThrow(MutationError);
  });
});

describe('document store actions', () => {
  beforeEach(() => {
    useDocumentStore.getState().setDocument(fixture());
  });

  it('applies mutations and keeps the document valid', () => {
    const store = useDocumentStore.getState();

    const id = store.insertNode({ type: 'box', parentId: 'root' })!;
    expect(store.moveNode('n_title1', id)).toBe(true);
    expect(store.updateFrame('n_hero01', { x: 5 })).toBe(true);
    expect(store.removeNode(id)).toBe(true);

    const document = useDocumentStore.getState().document;
    expectValid(document);
    expect(document.nodes.root.children).toEqual(['n_hero01']);
    expect(document.nodes.n_title1).toBeUndefined();
  });

  it('leaves the document unchanged when a mutation is not allowed', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const before = useDocumentStore.getState().document;

    expect(useDocumentStore.getState().insertNode({ type: 'box', parentId: 'n_title1' })).toBeNull();
    expect(useDocumentStore.getState().moveNode('root', 'n_hero01')).toBe(false);
    expect(useDocumentStore.getState().removeNode('root')).toBe(false);

    expect(useDocumentStore.getState().document).toBe(before);
    expect(warn).toHaveBeenCalledTimes(3);
    warn.mockRestore();
  });
});

describe('emptyDocument', () => {
  it('is a valid blank page', async () => {
    const { emptyDocument } = await import('./emptyDocument');
    const document = emptyDocument();
    expectValid(document);
    expect(document.nodes.root.children).toEqual([]);
  });
});
