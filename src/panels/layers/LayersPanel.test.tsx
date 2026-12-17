import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import minimal from '../../../tests/fixtures/documents/minimal.json';
import { insertNode } from '../../document/mutations';
import { useDocumentStore } from '../../document/store';
import type { Document } from '../../document/types';
import { useEditorStore } from '../../editor/editorStore';
import { useLayersStore } from '../../editor/layersStore';
import { flattenTree } from './flattenTree';
import LayersPanel from './LayersPanel';

const fixture = () => structuredClone(minimal) as Document;

// Counts element lookups: every LayerRow render makes them, so they show which rows re-rendered.
const registryLookups = vi.hoisted(() => ({ count: 0 }));
vi.mock('../../elements/registry', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../elements/registry')>();
  return {
    ...actual,
    getElement: (type: string) => {
      registryLookups.count++;
      return actual.getElement(type);
    },
  };
});

/** root > hero > [title, inner (box) > deep (text)]: `deep` is at depth 3, collapsed by default. */
function nested(): Document {
  let document = insertNode(fixture(), { type: 'box', parentId: 'n_hero01', id: 'n_inner01', frame: { x: 0, y: 0 } }).document;
  document = insertNode(document, { type: 'text', parentId: 'n_inner01', id: 'n_deep001' }).document;
  return document;
}

let container: HTMLDivElement;
let root: Root;

function render(document: Document) {
  useDocumentStore.getState().setDocument(document);
  act(() => root.render(<LayersPanel />));
}

const rows = () =>
  [...container.querySelectorAll<HTMLElement>('[data-layer-id]')].map((row) => ({
    id: row.dataset.layerId,
    depth: Number(row.dataset.depth),
    label: row.querySelector('.cobalt-layer__name')?.textContent,
  }));

const row = (id: string) => container.querySelector<HTMLElement>(`[data-layer-id="${id}"]`)!;

function key(target: Element, keyName: string) {
  act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: keyName, bubbles: true }));
  });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  useLayersStore.getState().reset();
  useEditorStore.setState({ selectedId: null, hoveredId: null, activeBreakpointId: 'desktop' });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('LayersPanel', () => {
  it('renders minimal.json in children order with depth, without a row for the page root', () => {
    render(fixture());

    expect(rows()).toEqual([
      { id: 'n_hero01', depth: 0, label: 'Hero' },
      { id: 'n_title1', depth: 1, label: 'Title' },
    ]);
    expect(row('root')).toBeNull();
  });

  it('shows a hint for an empty page', () => {
    const document = fixture();
    document.nodes = { root: { ...document.nodes.root, children: [] } };
    render(document);

    expect(rows()).toEqual([]);
    expect(container.textContent).toContain('Drag elements onto the page');
  });

  it('falls back to the registry label and marks bound nodes', () => {
    const document = fixture();
    delete document.nodes.n_title1.name;
    render(document);

    expect(rows()[1].label).toBe('Text');
    expect(row('n_title1').querySelector('.cobalt-layer__badge')).not.toBeNull();
    expect(row('n_hero01').querySelector('.cobalt-layer__badge')).toBeNull();
  });

  it('expands to depth 2 by default', () => {
    render(nested());

    expect(rows().map((r) => r.id)).toEqual(['n_hero01', 'n_title1', 'n_inner01']);
  });

  it('expands ancestors when a node is selected on the canvas', () => {
    render(nested());
    expect(row('n_deep001')).toBeNull();

    act(() => useEditorStore.getState().setSelected('n_deep001'));

    expect(row('n_deep001')).not.toBeNull();
    expect(row('n_deep001').getAttribute('aria-selected')).toBe('true');
    expect(useLayersStore.getState().expandedIds.has('n_inner01')).toBe(true);
  });

  it('selects on click and highlights canvas hover', () => {
    render(fixture());

    act(() => row('n_hero01').click());
    expect(useEditorStore.getState().selectedId).toBe('n_hero01');

    act(() => useEditorStore.getState().setHovered('n_title1'));
    expect(row('n_title1').classList.contains('cobalt-layer--hovered')).toBe(true);
  });

  it('collapses and expands with the chevron', () => {
    render(fixture());

    act(() => row('n_hero01').querySelector<HTMLButtonElement>('.cobalt-layer__chevron')!.click());
    expect(row('n_title1')).toBeNull();

    act(() => row('n_hero01').querySelector<HTMLButtonElement>('.cobalt-layer__chevron')!.click());
    expect(row('n_title1')).not.toBeNull();
  });

  describe('rename', () => {
    function rename(id: string, value: string, keyName = 'Enter') {
      act(() => {
        row(id).querySelector('.cobalt-layer__name')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      });
      const input = row(id).querySelector<HTMLInputElement>('.cobalt-layer__rename')!;
      input.value = value;
      key(input, keyName);
    }

    it('updates name on Enter', () => {
      render(fixture());
      rename('n_title1', 'Headline');

      expect(useDocumentStore.getState().document.nodes.n_title1.name).toBe('Headline');
      expect(row('n_title1').querySelector('.cobalt-layer__name')!.textContent).toBe('Headline');
    });

    it('clears name for empty input', () => {
      render(fixture());
      rename('n_title1', '  ');

      expect('name' in useDocumentStore.getState().document.nodes.n_title1).toBe(false);
      expect(row('n_title1').querySelector('.cobalt-layer__name')!.textContent).toBe('Text');
    });

    it('keeps the name on Escape', () => {
      render(fixture());
      rename('n_title1', 'Nope', 'Escape');

      expect(useDocumentStore.getState().document.nodes.n_title1.name).toBe('Title');
    });

  });

  describe('hide, lock and delete', () => {
    const list = () => container.querySelector('[role="tree"]')!;

    it('toggles hidden and locked from the row icons', () => {
      render(fixture());

      act(() => row('n_title1').querySelector<HTMLButtonElement>('[aria-label="Hide"]')!.click());
      act(() => row('n_title1').querySelector<HTMLButtonElement>('[aria-label="Lock"]')!.click());

      expect(useDocumentStore.getState().document.nodes.n_title1.flags).toEqual({ hidden: true, locked: true });
      expect(row('n_title1').classList.contains('cobalt-layer--hidden')).toBe(true);
      expect(row('n_title1').querySelector('[aria-label="Unlock"]')).not.toBeNull();
    });

    it('deletes the selected node with the Delete key and selects its parent', () => {
      render(fixture());
      act(() => row('n_title1').click());
      key(list(), 'Delete');

      expect(useDocumentStore.getState().document.nodes.n_title1).toBeUndefined();
      expect(useEditorStore.getState().selectedId).toBe('n_hero01');
    });

    it('does not delete a locked node', () => {
      const document = fixture();
      document.nodes.n_title1.flags.locked = true;
      render(document);
      act(() => row('n_title1').click());
      key(list(), 'Delete');

      expect(useDocumentStore.getState().document.nodes.n_title1).toBeDefined();
    });

    it('root cannot be deleted or hidden', () => {
      render(fixture());
      // The root has no row; it is selected by clicking the page background on the canvas.
      act(() => useEditorStore.getState().setSelected('root'));
      key(list(), 'Delete');

      expect(useDocumentStore.getState().document.nodes.root).toBeDefined();
      expect(container.querySelector('[aria-selected="true"]')).toBeNull();

      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(useDocumentStore.getState().setNodeFlags('root', { hidden: true })).toBe(false);
      warn.mockRestore();
    });
  });

  it('only re-renders the edited row', () => {
    render(nested());
    registryLookups.count = 0;

    act(() => {
      useDocumentStore.getState().renameNode('n_title1', 'Changed');
    });

    expect(row('n_title1').querySelector('.cobalt-layer__name')!.textContent).toBe('Changed');
    // A row looks up its element twice per render (icon, container check). Three rows are
    // visible; re-rendering them all would be 6 lookups.
    expect(registryLookups.count).toBe(2);
  });

  it('virtualizes more than 200 visible rows', () => {
    let document = fixture();
    for (let i = 0; i < 250; i++) {
      document = insertNode(document, { type: 'text', parentId: 'root', id: `n_row${String(i).padStart(5, '0')}` }).document;
    }
    expect(flattenTree(document, new Set(['n_hero01'])).length).toBeGreaterThan(200);

    render(document);

    // jsdom has no layout, so the viewport is 0px tall: only the overscan rows render.
    expect(container.querySelectorAll('[data-layer-id]').length).toBeLessThan(50);
  });

  describe('reorder by dragging rows', () => {
    const ROW = 28;

    /** jsdom has no layout: give each row a 28px slot and resolve elementFromPoint from it. */
    function layout() {
      const rowEls = [...container.querySelectorAll<HTMLElement>('[data-layer-id]')];
      rowEls.forEach((el, index) => {
        el.getBoundingClientRect = () => ({ top: index * ROW, bottom: (index + 1) * ROW, left: 0, right: 260, height: ROW, width: 260, x: 0, y: index * ROW, toJSON: () => ({}) });
      });
      const list = container.querySelector('[role="tree"]');
      document.elementFromPoint = (_x: number, y: number) => rowEls[Math.floor(y / ROW)] ?? list;
    }

    function pointer(type: string, target: EventTarget, y: number) {
      act(() => {
        target.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, clientX: 50, clientY: y }));
      });
    }

    /** Drags the row `from` to vertical position `toY`. */
    function dragRow(from: string, toY: number, check?: () => void) {
      layout();
      const fromIndex = [...container.querySelectorAll('[data-layer-id]')].indexOf(row(from));
      pointer('pointerdown', row(from), fromIndex * ROW + ROW / 2);
      pointer('pointermove', window, toY);
      check?.();
      pointer('pointerup', window, toY);
    }

    /** root > [hero > [title, text2], side (box)] */
    function reorderDocument(): Document {
      let doc = fixture();
      doc = insertNode(doc, { type: 'text', parentId: 'n_hero01', id: 'n_text002', frame: { x: 0, y: 0 } }).document;
      doc = insertNode(doc, { type: 'box', parentId: 'root', id: 'n_side001' }).document;
      return doc;
    }

    it('reorders within a parent', () => {
      render(reorderDocument());
      // Rows: hero 0, title 1, text2 2, side 3. Top half of the title row = above it.
      dragRow('n_text002', 1 * ROW + 5);

      expect(useDocumentStore.getState().document.nodes.n_hero01.children).toEqual(['n_text002', 'n_title1']);
      expect(rows().map((r) => r.id)).toEqual(['n_hero01', 'n_text002', 'n_title1', 'n_side001']);
    });

    it('reparents inside a container and shows the indicator', () => {
      render(reorderDocument());
      // Middle of the side box row = inside.
      dragRow('n_title1', 3 * ROW + 14, () => {
        expect(row('n_side001').classList.contains('cobalt-layer--drop-inside')).toBe(true);
        expect(row('n_title1').classList.contains('cobalt-layer--dragging')).toBe(true);
      });

      const doc = useDocumentStore.getState().document;
      expect(doc.nodes.n_side001.children).toEqual(['n_title1']);
      expect(doc.nodes.n_title1.parent).toBe('n_side001');
      expect(useEditorStore.getState().selectedId).toBe('n_title1');
    });

    it('shows no indicator and does nothing for an invalid drop', () => {
      render(reorderDocument());
      const before = useDocumentStore.getState().document;
      // The hero onto its own child.
      dragRow('n_hero01', 1 * ROW + 20, () => {
        expect(container.querySelector('[class*="cobalt-layer--drop-"]')).toBeNull();
      });

      expect(useDocumentStore.getState().document).toBe(before);
    });

    it('drops on the empty space below the rows at the end of the page', () => {
      render(reorderDocument());
      // Below the last row: elementFromPoint finds the list itself.
      dragRow('n_title1', 10 * ROW, () => {
        expect(container.querySelector('.cobalt-layers__drop-end')).not.toBeNull();
      });

      const doc = useDocumentStore.getState().document;
      expect(doc.nodes.root.children).toEqual(['n_hero01', 'n_side001', 'n_title1']);
      expect(doc.nodes.n_title1.parent).toBe('root');
    });
  });

  it('dims a layer hidden at the breakpoint being edited', () => {
    render(fixture());
    act(() => {
      useDocumentStore.getState().setVisibility('n_title1', 'mobile', true);
    });
    expect(row('n_title1').classList.contains('cobalt-layer--hidden-here')).toBe(false);

    act(() => useEditorStore.getState().setActiveBreakpoint('mobile'));
    expect(row('n_title1').classList.contains('cobalt-layer--hidden-here')).toBe(true);
  });
});

