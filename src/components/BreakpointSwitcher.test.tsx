import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import { useDocumentStore } from '../document/store';
import type { Document } from '../document/types';
import { useEditorStore } from '../editor/editorStore';
import BreakpointSwitcher from './BreakpointSwitcher';

let container: HTMLDivElement;
let root: Root;

const dots = () =>
  [...container.querySelectorAll('[role="radio"]')].filter((option) => option.querySelector('.cobalt-breakpoints__dot')).map((option) => option.textContent);

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  useDocumentStore.getState().setDocument(structuredClone(minimal) as Document);
  useEditorStore.setState({ selectedId: null, activeBreakpointId: 'desktop' });
  act(() => root.render(<BreakpointSwitcher />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('BreakpointSwitcher', () => {
  it('marks the breakpoints where the selected element has overrides', () => {
    expect(dots()).toEqual([]);

    act(() => useEditorStore.getState().setSelected('n_title1'));
    expect(dots()).toEqual(['Mobile']);

    act(() => {
      useDocumentStore.getState().setStyle('n_title1', 'tablet', 'color', 'red');
    });
    expect(dots()).toEqual(['Tablet', 'Mobile']);

    act(() => {
      useDocumentStore.getState().setStyle('n_title1', 'tablet', 'color', null);
    });
    expect(dots()).toEqual(['Mobile']);
  });

  it('switches the active breakpoint and tells the zoom bar (to zoom to its artboard)', () => {
    const picked: string[] = [];
    act(() => root.render(<BreakpointSwitcher onSelect={(id) => picked.push(id)} />));

    act(() => [...container.querySelectorAll<HTMLButtonElement>('[role="radio"]')][1].click());

    expect(useEditorStore.getState().activeBreakpointId).toBe('tablet');
    expect(picked).toEqual(['tablet']);
    expect(container.querySelector('[aria-checked="true"]')!.textContent).toBe('Tablet');
  });
});
