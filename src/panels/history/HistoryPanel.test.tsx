import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import minimal from '../../../tests/fixtures/documents/minimal.json';
import { useHistoryStore } from '../../document/history';
import { useDocumentStore } from '../../document/store';
import type { Document } from '../../document/types';
import { usePanelStore } from '../../editor/panelStore';
import HistoryPanel, { formatSavedAt } from './HistoryPanel';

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
  usePanelStore.setState({ collapsed: new Set() });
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

  it('shows when each point was saved', () => {
    const times = [...container.querySelectorAll('.cobalt-history__time')];
    const entries = useHistoryStore.getState().entries;
    expect(times).toHaveLength(3);
    expect(times[0].textContent).toBe(formatSavedAt(entries[2].at));
    expect(times[0].getAttribute('dateTime')).toBe(new Date(entries[2].at).toISOString());
  });

  it('collapses under its heading, with a count of the points', () => {
    const toggle = container.querySelector<HTMLButtonElement>('.cobalt-section__toggle')!;
    expect(toggle.textContent).toBe('History 3');

    act(() => toggle.click());
    expect(document.getElementById(toggle.getAttribute('aria-controls')!)!.hidden).toBe(true);
  });
});

describe('formatSavedAt', () => {
  const now = new Date(2026, 11, 17, 21, 30, 0);

  it('shows only the time for today', () => {
    const at = new Date(2026, 11, 17, 9, 5, 7).getTime();
    expect(formatSavedAt(at, now)).toBe(new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
  });

  it('adds the date for an earlier day, and the year for an earlier year', () => {
    const yesterday = new Date(2026, 11, 16, 9, 5, 7).getTime();
    const lastYear = new Date(2025, 5, 1, 9, 5, 7).getTime();
    expect(formatSavedAt(yesterday, now)).toContain(new Date(yesterday).toLocaleDateString([], { month: 'short', day: 'numeric' }));
    expect(formatSavedAt(lastYear, now)).toContain('2025');
    expect(formatSavedAt(yesterday, now)).not.toContain('2026');
  });
});

