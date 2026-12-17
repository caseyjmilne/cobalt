import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import minimal from '../../../tests/fixtures/documents/minimal.json';
import { useHistoryStore } from '../../document/history';
import { useDocumentStore } from '../../document/store';
import type { Document } from '../../document/types';
import HistoryPanel from './HistoryPanel';

let container: HTMLDivElement;
let root: Root;

const rows = () =>
  [...container.querySelectorAll<HTMLButtonElement>('.cobalt-history__entry')].map((row) => ({
    label: row.querySelector('.cobalt-history__label')!.textContent,
    state: row.className.match(/--(current|past|undone)/)![1],
  }));

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  useDocumentStore.getState().setDocument(structuredClone(minimal) as Document);
  useDocumentStore.getState().renameNode('n_title1', 'A');
  useDocumentStore.getState().setNodeFlags('n_hero01', { locked: true });
  act(() => root.render(<HistoryPanel />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('HistoryPanel', () => {
  it('lists the restore points newest first, marking the current one', () => {
    expect(rows()).toEqual([
      { label: 'Lock Hero', state: 'current' },
      { label: 'Rename Title to A', state: 'past' },
      { label: 'Opened', state: 'past' },
    ]);
  });

  it('restores a point on click and dims the points that can be redone', () => {
    act(() => container.querySelectorAll<HTMLButtonElement>('.cobalt-history__entry')[2].click());

    expect(useDocumentStore.getState().document.nodes.n_title1.name).toBe('Title');
    expect(useHistoryStore.getState().index).toBe(0);
    expect(rows().map((row) => row.state)).toEqual(['undone', 'undone', 'current']);

    act(() => container.querySelectorAll<HTMLButtonElement>('.cobalt-history__entry')[0].click());
    expect(useDocumentStore.getState().document.nodes.n_hero01.flags.locked).toBe(true);
  });

  it('follows undo from anywhere', () => {
    act(() => {
      useDocumentStore.getState().undo();
    });
    expect(rows()[1].state).toBe('current');
  });
});
