import { beforeEach, describe, expect, it, vi } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import duplicate from '../../tests/fixtures/documents/invalid-class-duplicate.json';
import nonNumeric from '../../tests/fixtures/documents/invalid-class-non-numeric.json';
import onRoot from '../../tests/fixtures/documents/invalid-class-on-root.json';
import unknown from '../../tests/fixtures/documents/invalid-class-unknown.json';
import { classStateFrom } from './classes';
import { emptyDocument } from './emptyDocument';
import { useHistoryStore } from './history';
import { addClass, insertNode, MutationError, removeClass, reorderClasses } from './mutations';
import { useDocumentStore } from './store';
import type { Document } from './types';
import { validateDocument } from './validate';

const fixture = () => structuredClone(minimal) as Document;
const store = () => useDocumentStore.getState();
const classesOf = (id: string) => store().document.nodes[id].classes;

function withTitleClasses(classes: string[]): Document {
  const document = fixture();
  document.nodes.n_title1.classes = classes;
  return document;
}

describe('classes on nodes', () => {
  it('are [] on new nodes and the empty document', () => {
    expect(emptyDocument().nodes.root.classes).toEqual([]);
    const { document, id } = insertNode(fixture(), { type: 'box', parentId: 'root' });
    expect(document.nodes[id].classes).toEqual([]);
  });
});

describe('validateDocument: classes', () => {
  it('accepts unique numeric ids', () => {
    expect(validateDocument(withTitleClasses(['41', '7']))).toEqual([]);
  });

  it.each([
    ['duplicate', duplicate, ['nodes.n_title1.classes[1]']],
    ['non-numeric', nonNumeric, ['nodes.n_title1.classes[1]']],
    ['on the root', onRoot, ['nodes.root.classes[0]']],
    // Whether a class exists is checked on the server only.
    ['unknown', unknown, []],
  ])('reports the %s fixture', (_name, document, paths) => {
    expect(validateDocument(document as Document).map((error) => error.path)).toEqual(paths);
  });

  it('needs the array on every node', () => {
    const document = fixture();
    delete (document.nodes.n_title1 as Partial<Document['nodes'][string]>).classes;
    expect(validateDocument(document).map((error) => error.path)).toEqual(['nodes.n_title1.classes']);
  });
});

describe('class mutations', () => {
  it('refuses the root, missing nodes and invalid ids', () => {
    expect(() => addClass(fixture(), 'root', '41')).toThrow(MutationError);
    expect(() => addClass(fixture(), 'n_missing1', '41')).toThrow(MutationError);
    expect(() => addClass(fixture(), 'n_title1', 'card')).toThrow(MutationError);
    // Temporary ids are allowed in the editor, until autosave replaces them.
    expect(addClass(fixture(), 'n_title1', 'tmp_a1').nodes.n_title1.classes).toEqual(['tmp_a1']);
  });

  it('clamps the index', () => {
    expect(addClass(withTitleClasses(['1']), 'n_title1', '2', 99).nodes.n_title1.classes).toEqual(['1', '2']);
    expect(addClass(withTitleClasses(['1']), 'n_title1', '2', -3).nodes.n_title1.classes).toEqual(['2', '1']);
  });

  it('leaves other nodes as they are', () => {
    const before = withTitleClasses([]);
    const after = addClass(before, 'n_title1', '1');
    expect(after.nodes.n_hero01).toBe(before.nodes.n_hero01);
    expect(before.nodes.n_title1.classes).toEqual([]);
  });

  it('returns the same document when nothing changes', () => {
    const document = withTitleClasses(['1', '2']);
    expect(addClass(document, 'n_title1', '1')).toBe(document);
    expect(removeClass(document, 'n_title1', '3')).toBe(document);
    expect(reorderClasses(document, 'n_title1', ['1', '2'])).toBe(document);
  });

  it('reorders only to exactly the node\'s classes', () => {
    const document = withTitleClasses(['1', '2']);
    expect(() => reorderClasses(document, 'n_title1', ['1'])).toThrow(MutationError);
    expect(() => reorderClasses(document, 'n_title1', ['1', '3'])).toThrow(MutationError);
    expect(() => reorderClasses(document, 'n_title1', ['1', '1'])).toThrow(MutationError);
    expect(() => reorderClasses(document, 'n_title1', ['2', '1', '3'])).toThrow(MutationError);
  });
});

/** Saved classes 41 to 44 (.c41 …), as loaded from the server. */
function loadedClasses() {
  return classStateFrom([41, 42, 43, 44].map((id, order) => ({ id, name: `c${id}`, order, styles: {} })));
}

describe('store class actions', () => {
  beforeEach(() => store().setDocument(fixture(), loadedClasses()));

  const historyLabels = () => useHistoryStore.getState().entries.map((entry) => entry.label);

  it('adds a class at the end by default, marks the document dirty and records history', () => {
    expect(store().addClass('n_title1', '41')).toBe(true);
    expect(store().addClass('n_title1', '42')).toBe(true);

    expect(classesOf('n_title1')).toEqual(['41', '42']);
    expect(store().isDirty).toBe(true);
    expect(historyLabels().slice(-2)).toEqual(['Add a class to Title', 'Add a class to Title']);
  });

  it('adds a class at an index', () => {
    store().addClass('n_title1', '41');
    store().addClass('n_title1', '42');

    expect(store().addClass('n_title1', '43', 1)).toBe(true);
    expect(classesOf('n_title1')).toEqual(['41', '43', '42']);
    expect(store().addClass('n_title1', '44', 0)).toBe(true);
    expect(classesOf('n_title1')).toEqual(['44', '41', '43', '42']);
  });

  it('ignores a class the node already has: no history point, not dirty', () => {
    store().addClass('n_title1', '41');
    store().markSaved(store().document);
    const document = store().document;
    const points = useHistoryStore.getState().entries.length;

    expect(store().addClass('n_title1', '41', 0)).toBe(true);

    expect(store().document).toBe(document);
    expect(classesOf('n_title1')).toEqual(['41']);
    expect(store().isDirty).toBe(false);
    expect(useHistoryStore.getState().entries.length).toBe(points);
  });

  it('removes a class, and undo brings it back in place', () => {
    store().addClass('n_title1', '41');
    store().addClass('n_title1', '42');
    store().addClass('n_title1', '43');

    expect(store().removeClass('n_title1', '42')).toBe(true);
    expect(classesOf('n_title1')).toEqual(['41', '43']);
    expect(historyLabels().at(-1)).toBe('Remove a class from Title');
    expect(store().isDirty).toBe(true);

    store().undo();
    expect(classesOf('n_title1')).toEqual(['41', '42', '43']);
  });

  it('reorders classes', () => {
    store().addClass('n_title1', '41');
    store().addClass('n_title1', '42');
    store().addClass('n_title1', '43');

    expect(store().reorderClasses('n_title1', ['43', '41', '42'])).toBe(true);
    expect(classesOf('n_title1')).toEqual(['43', '41', '42']);
    expect(historyLabels().at(-1)).toBe('Reorder the classes of Title');

    store().undo();
    expect(classesOf('n_title1')).toEqual(['41', '42', '43']);
    store().redo();
    expect(classesOf('n_title1')).toEqual(['43', '41', '42']);
  });

  it('refuses what is not allowed and changes nothing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const document = store().document;

    expect(store().addClass('root', '41')).toBe(false);
    expect(store().addClass('n_title1', '99')).toBe(false); // not a loaded class
    expect(store().addClass('n_title1', 'card')).toBe(false);
    expect(store().removeClass('n_missing1', '41')).toBe(false);
    expect(store().reorderClasses('n_title1', ['41'])).toBe(false);

    expect(store().document).toBe(document);
    expect(store().isDirty).toBe(false);
    warn.mockRestore();
  });
});
