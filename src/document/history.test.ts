import { beforeEach, describe, expect, it, vi } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import { MAX_ENTRIES, MERGE_WINDOW, selectCanRedo, selectCanUndo, useHistoryStore } from './history';
import { useDocumentStore } from './store';
import type { Document } from './types';

const fixture = () => structuredClone(minimal) as Document;
const history = () => useHistoryStore.getState();
const labels = () => history().entries.map((entry) => entry.label);
const doc = () => useDocumentStore.getState().document;

beforeEach(() => {
  vi.useRealTimers();
  useDocumentStore.getState().setDocument(fixture());
});

describe('history store', () => {
  it('records a labelled point per change, after the opened document', () => {
    const id = useDocumentStore.getState().insertNode({ type: 'text', parentId: 'root' })!;
    useDocumentStore.getState().setStyle(id, 'tablet', 'fontSize', '20px');
    useDocumentStore.getState().setNodeFlags('n_title1', { hidden: true });
    useDocumentStore.getState().removeNode('n_hero01');

    expect(labels()).toEqual(['Opened', 'Add Text', 'Set font size on Text (Tablet)', 'Hide Title', 'Delete Hero']);
    expect(history().index).toBe(4);
    expect(history().entries.at(-1)!.document).toBe(doc());
  });

  it('records nothing for a rejected change', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    useDocumentStore.getState().setStyle('n_title1', 'desktop', 'color', 'red;');
    expect(labels()).toEqual(['Opened']);
    vi.restoreAllMocks();
  });

  it('undoes and redoes one step at a time', () => {
    useDocumentStore.getState().renameNode('n_title1', 'A');
    useDocumentStore.getState().renameNode('n_title1', 'B');
    const name = () => doc().nodes.n_title1.name;

    expect(useDocumentStore.getState().undo()).toBe(true);
    expect(name()).toBe('A');
    expect(useDocumentStore.getState().undo()).toBe(true);
    expect(name()).toBe('Title');
    expect(useDocumentStore.getState().undo()).toBe(false);
    expect(selectCanUndo(history())).toBe(false);

    expect(useDocumentStore.getState().redo()).toBe(true);
    expect(useDocumentStore.getState().redo()).toBe(true);
    expect(name()).toBe('B');
    expect(useDocumentStore.getState().redo()).toBe(false);
    expect(selectCanRedo(history())).toBe(false);
  });

  it('restores exactly the stored tree', () => {
    const opened = doc();
    useDocumentStore.getState().removeNode('n_hero01');
    useDocumentStore.getState().undo();
    expect(doc()).toBe(opened);
  });

  it('drops the redo points when a new change is made after undoing', () => {
    useDocumentStore.getState().renameNode('n_title1', 'A');
    useDocumentStore.getState().renameNode('n_title1', 'B');
    useDocumentStore.getState().undo();
    useDocumentStore.getState().setNodeFlags('n_title1', { locked: true });

    expect(labels()).toEqual(['Opened', 'Rename Title to A', 'Lock A']);
    expect(selectCanRedo(history())).toBe(false);
  });

  it('jumps to any point and keeps the points after it for redo', () => {
    useDocumentStore.getState().renameNode('n_title1', 'A');
    useDocumentStore.getState().renameNode('n_title1', 'B');
    useDocumentStore.getState().renameNode('n_title1', 'C');

    useDocumentStore.getState().restore(1);
    expect(doc().nodes.n_title1.name).toBe('A');
    expect(history().index).toBe(1);
    expect(history().entries).toHaveLength(4);

    useDocumentStore.getState().restore(3);
    expect(doc().nodes.n_title1.name).toBe('C');
  });

  it('merges quick edits to the same target into one point', () => {
    useDocumentStore.getState().setStyle('n_title1', 'desktop', 'fontSize', '1px');
    useDocumentStore.getState().setStyle('n_title1', 'desktop', 'fontSize', '12px');
    useDocumentStore.getState().setStyle('n_title1', 'desktop', 'fontSize', '120px');
    useDocumentStore.getState().setStyle('n_title1', 'desktop', 'color', 'red');

    expect(labels()).toEqual(['Opened', 'Set font size on Title', 'Set color on Title']);
    useDocumentStore.getState().undo();
    expect(doc().nodes.n_title1.styles.base?.fontSize).toBe('120px');
    useDocumentStore.getState().undo();
    expect(doc().nodes.n_title1.styles.base?.fontSize).toBe('64px');
  });

  it('starts a new point after a pause, even for the same target', () => {
    const now = Date.now();
    history().record(fixture(), 'Edit', 'same', now);
    history().record(fixture(), 'Edit', 'same', now + MERGE_WINDOW + 1);
    expect(labels()).toEqual(['Opened', 'Edit', 'Edit']);
  });

  it('keeps the last MAX_ENTRIES points', () => {
    for (let i = 0; i < MAX_ENTRIES + 20; i++) useDocumentStore.getState().renameNode('n_title1', `Name ${i}`);
    expect(history().entries).toHaveLength(MAX_ENTRIES);
    expect(history().index).toBe(MAX_ENTRIES - 1);
    expect(history().entries[0].label).toBe(`Rename Name 19 to Name 20`);
  });

  describe('hydrate', () => {
    const stored = (count: number, index: number) => ({
      entries: Array.from({ length: count }, (_, i) => ({ id: 100 + i, label: `Step ${i}`, at: 1734470000000 + i, document: fixture() })),
      index,
    });

    it('makes the current point exactly the loaded document', () => {
      const loaded = fixture();
      expect(history().hydrate(stored(3, 1), loaded)).toBe(true);
      expect(history().index).toBe(1);
      expect(history().entries[1].document).toBe(loaded);
    });

    it('keeps numbering after the stored points', () => {
      history().hydrate(stored(3, 2), fixture());
      useDocumentStore.getState().renameNode('n_title1', 'New');
      expect(history().entries.at(-1)!.id).toBeGreaterThan(102);
    });

    it('keeps the last MAX_ENTRIES points', () => {
      history().hydrate(stored(MAX_ENTRIES + 3, MAX_ENTRIES + 2), fixture());
      expect(history().entries).toHaveLength(MAX_ENTRIES);
      expect(history().entries[0].label).toBe('Step 3');
      expect(history().index).toBe(MAX_ENTRIES - 1);
    });

    it.each([null, 'x', { entries: [], index: 0 }, { entries: [{ id: 1 }], index: 0 }, { ...stored(2, 1), index: 5 }])(
      'rejects an unusable history (%#)',
      (value) => {
        const before = history().entries;
        expect(history().hydrate(value, fixture())).toBe(false);
        expect(history().entries).toBe(before);
      },
    );
  });
});

