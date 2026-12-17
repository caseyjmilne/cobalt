import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import { useDocumentStore } from '../document/store';
import type { Document } from '../document/types';
import { useEditorStore } from '../editor/editorStore';
import LeftPanel from './LeftPanel';

let container: HTMLDivElement;
let root: Root;

const showing = () => (container.querySelector('.cobalt-elements') ? 'blocks' : container.querySelector('.cobalt-settings') ? 'settings' : 'nothing');
const addButton = () => container.querySelector<HTMLButtonElement>('.cobalt-add-button')!;
const select = (id: string | null) => act(() => useEditorStore.getState().setSelected(id));

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  useDocumentStore.getState().setDocument(structuredClone(minimal) as Document);
  useEditorStore.setState({ selectedId: null, hoveredId: null, addPanelOpen: false, editing: null });
  act(() => root.render(<LeftPanel />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('LeftPanel', () => {
  it('shows the blocks when nothing is selected', () => {
    expect(showing()).toBe('blocks');
    expect(addButton().getAttribute('aria-pressed')).toBe('true');
  });

  it('shows the settings of a selected element', () => {
    select('n_title1');
    expect(showing()).toBe('settings');
    expect(container.querySelector('.cobalt-settings__name')!.textContent).toBe('Title');
    expect(addButton().getAttribute('aria-pressed')).toBe('false');
  });

  it('treats the page root like no selection', () => {
    select('root');
    expect(showing()).toBe('blocks');
  });

  it('switches to the blocks with + while an element stays selected, and back', () => {
    select('n_title1');

    act(() => addButton().click());
    expect(showing()).toBe('blocks');
    expect(useEditorStore.getState().selectedId).toBe('n_title1');

    act(() => container.querySelector<HTMLButtonElement>('.cobalt-left-panel__back')!.click());
    expect(showing()).toBe('settings');

    act(() => addButton().click());
    act(() => addButton().click());
    expect(showing()).toBe('settings');
  });

  it('goes back to the settings when another element is selected', () => {
    select('n_title1');
    act(() => addButton().click());

    select('n_hero01');

    expect(showing()).toBe('settings');
    expect(container.querySelector('.cobalt-settings__name')!.textContent).toBe('Hero');
  });

  it('shows the settings of a block just added', () => {
    act(() => addButton().click());
    act(() => {
      const id = useDocumentStore.getState().insertNode({ type: 'text', parentId: 'root' })!;
      useEditorStore.getState().setSelected(id);
    });
    expect(showing()).toBe('settings');
  });

  it('shows the blocks again when the selection is cleared', () => {
    select('n_title1');
    select(null);
    expect(showing()).toBe('blocks');
  });
});
