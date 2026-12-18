import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import { useHistoryStore } from '../document/history';
import { useDocumentStore } from '../document/store';
import type { Document } from '../document/types';
import { useEditorStore } from '../editor/editorStore';
import { AUTOSAVE_DELAY, PUBLISHED_NOTICE, resetAutosave, useSyncStore } from '../editor/syncStore';
import HistoryPanel, { historyRows } from '../panels/history/HistoryPanel';
import PublishControls from './PublishControls';

const fixture = () => structuredClone(minimal) as Document;
const BASE = 'https://example.test/wp-json/cobalt/v1/';

function respond(status: number, body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
}

/** The mock server's state and its answers. */
let server: {
  status: { previewModified: number | null; publishedAt: number | null; hasUnpublished: boolean; unpublishedClasses: number[] };
  impact: Array<{ id: number; name: string; otherDocuments: number[] }>;
  publishStatus: number;
  published: Document | null;
};
let fetchMock: ReturnType<typeof vi.fn>;
let container: HTMLDivElement;
let root: Root;

/** "GET document", "POST document", "GET impact", "POST publish", "POST revert", in order. */
const calls = () =>
  fetchMock.mock.calls
    .map(([url, init]) => `${init.method} ${String(url).replace(BASE, '').replace('documents/5/', '').replace('test-document', 'document').replace('publish-impact', 'impact')}`)
    .filter((call) => !call.includes('classes'));

function handle(url: string, init: RequestInit) {
  if (url.includes('/classes')) return respond(200, []);
  if (url.endsWith('/publish-impact')) return respond(200, { classes: server.impact });
  if (url.endsWith('/publish')) {
    if (server.publishStatus === 422) return respond(422, { errors: [{ path: 'nodes.n_title1.classes[0]', message: 'unknown class "9"' }] });
    server.status = { ...server.status, publishedAt: 1797600000, hasUnpublished: false };
    server.published = useDocumentStore.getState().document;
    return respond(200, { publishedAt: 1797600000, publishedClasses: [], status: server.status });
  }
  if (url.endsWith('/revert')) {
    if (!server.published) return respond(409, { code: 'cobalt_never_published', message: 'This document has never been published.' });
    server.status = { ...server.status, hasUnpublished: false };
    const history = { entries: [...useHistoryStore.getState().toStored().entries, { id: 99, label: 'Revert to published', at: Date.now(), document: server.published }], index: useHistoryStore.getState().entries.length };
    return respond(200, { document: server.published, history, status: server.status });
  }
  if (init.method === 'POST') {
    server.status = { ...server.status, previewModified: 1797600100, hasUnpublished: true };
    return respond(200, { saved: true, status: server.status });
  }
  return respond(200, { document: fixture(), history: null, status: server.status });
}

function render(ui: React.ReactNode) {
  act(() => root.render(ui));
}
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((element) => element.textContent?.includes(label))!;
const publishButton = () => container.querySelector<HTMLButtonElement>('.cobalt-publish__button')!;
const dialog = () => document.querySelector<HTMLElement>('[role="alertdialog"]');

async function click(element: Element) {
  await act(async () => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

async function settle(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(async () => {
  vi.useFakeTimers();
  window.cobaltConfig = {
    documentUrl: `${BASE}test-document`,
    nonce: 'n',
    dev: false,
    restRoot: 'https://example.test/wp-json/',
    publishUrl: `${BASE}documents/5/publish`,
    publishImpactUrl: `${BASE}documents/5/publish-impact`,
    revertUrl: `${BASE}documents/5/revert`,
    previewUrl: 'https://example.test/about/?cobalt_preview=1',
  };
  server = { status: { previewModified: 1797500000, publishedAt: null, hasUnpublished: true, unpublishedClasses: [] }, impact: [], publishStatus: 200, published: null };
  fetchMock = vi.fn(handle);
  vi.stubGlobal('fetch', fetchMock);
  resetAutosave();
  useSyncStore.setState({ loadStatus: 'idle', saveStatus: 'idle', saveErrors: [], status: null, publishState: 'idle', publishErrors: [], publishEvents: [] });
  useEditorStore.setState({ selectedId: null, activeTarget: 'local', activeState: 'normal' });
  await useSyncStore.getState().load();
  fetchMock.mockClear();

  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  resetAutosave();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Publish button', () => {
  it('shows a dot when there are unpublished changes', () => {
    render(<PublishControls />);
    expect(publishButton().disabled).toBe(false);
    expect(publishButton().querySelector('.cobalt-publish__dot')).not.toBeNull();
  });

  it('is disabled when everything is published', () => {
    useSyncStore.setState({ status: { ...server.status, hasUnpublished: false } });
    render(<PublishControls />);
    expect(publishButton().disabled).toBe(true);
    expect(publishButton().querySelector('.cobalt-publish__dot')).toBeNull();
  });

  it('the status follows each autosave', async () => {
    useSyncStore.setState({ status: { ...server.status, hasUnpublished: false } });
    render(<PublishControls />);
    act(() => {
      useDocumentStore.getState().renameNode('n_title1', 'Changed');
    });
    await settle(AUTOSAVE_DELAY);
    expect(useSyncStore.getState().status?.previewModified).toBe(1797600100);
    expect(publishButton().disabled).toBe(false);
  });

  it('saves pending changes first, checks the impact, publishes: Publishing… → Published ✓ → idle', async () => {
    render(<PublishControls />);
    act(() => {
      useDocumentStore.getState().renameNode('n_title1', 'Not yet saved');
    });

    const states: string[] = [];
    const labels: string[] = [];
    const unsubscribe = useSyncStore.subscribe((state) => {
      states.push(state.publishState);
    });
    const observer = new MutationObserver(() => labels.push(publishButton().textContent ?? ''));
    observer.observe(container, { subtree: true, childList: true, characterData: true });
    await click(publishButton());
    await settle();
    unsubscribe();
    observer.disconnect();

    expect([...new Set(states)]).toEqual(['publishing', 'published']);
    expect(labels).toContain('Publishing…');

    expect(calls()).toEqual(['POST document', 'GET impact', 'POST publish']);
    expect(server.published?.nodes.n_title1.name).toBe('Not yet saved');
    expect(publishButton().textContent).toBe('Published ✓');
    expect(publishButton().disabled).toBe(true);
    expect(useSyncStore.getState().status?.hasUnpublished).toBe(false);
    expect(useSyncStore.getState().publishEvents).toEqual([1797600000 * 1000]);

    await settle(PUBLISHED_NOTICE);
    expect(publishButton().textContent).toBe('Publish');
    expect(publishButton().disabled).toBe(true);
  });

  it('asks before publishing classes other pages use; Cancel publishes nothing', async () => {
    server.impact = [
      { id: 12, name: 'card', otherDocuments: [6, 7, 8, 9] },
      { id: 13, name: 'button', otherDocuments: [6] },
    ];
    render(<PublishControls />);

    await click(publishButton());
    await settle();
    expect(dialog()!.textContent).toContain('.card also affects 4 other pages');
    expect(dialog()!.textContent).toContain('.button also affects 1 other page');

    await click(button('Cancel'));
    await settle();
    expect(dialog()).toBeNull();
    expect(calls()).toEqual(['GET impact']);
    expect(publishButton().textContent).toBe('Publish');
  });

  it('publishes once confirmed', async () => {
    server.impact = [{ id: 12, name: 'card', otherDocuments: [6] }];
    render(<PublishControls />);

    await click(publishButton());
    await settle();
    await click([...dialog()!.querySelectorAll('button')].find((element) => element.textContent === 'Publish')!);
    await settle();

    expect(calls()).toEqual(['GET impact', 'POST publish']);
    expect(useSyncStore.getState().publishState).toBe('published');
  });

  it('shows the validation errors inline on 422', async () => {
    server.publishStatus = 422;
    render(<PublishControls />);

    await click(publishButton());
    await settle();

    const errors = container.querySelector('.cobalt-publish__errors')!;
    expect(errors.textContent).toContain('Not published');
    expect(errors.textContent).toContain('nodes.n_title1.classes[0]');
    expect(errors.textContent).toContain('unknown class "9"');
    expect(publishButton().disabled).toBe(false);
  });
});

describe('Preview', () => {
  it('saves pending changes, then opens the preview in a new tab', async () => {
    const tab = { location: { href: '' } };
    const open = vi.fn(() => tab);
    vi.stubGlobal('open', open);
    render(<PublishControls />);
    act(() => {
      useDocumentStore.getState().renameNode('n_title1', 'Pending');
    });

    await click(button('Preview ↗'));
    await settle();

    expect(open).toHaveBeenCalledWith('about:blank', '_blank');
    expect(calls()).toEqual(['POST document']);
    expect(tab.location.href).toBe('https://example.test/about/?cobalt_preview=1');
  });
});

describe('Revert to published', () => {
  const openMenu = () => click(container.querySelector('.cobalt-publish__more-button')!);
  const revertItem = () => container.querySelector<HTMLButtonElement>('.cobalt-publish__menu-item')!;

  it('is disabled when never published', async () => {
    render(<PublishControls />);
    await openMenu();
    expect(revertItem().disabled).toBe(true);
  });

  it('asks, then puts the published document back as an undoable point', async () => {
    render(<PublishControls />);
    act(() => {
      useDocumentStore.getState().renameNode('n_title1', 'Live');
    });
    await click(publishButton());
    await settle(PUBLISHED_NOTICE);
    act(() => {
      useDocumentStore.getState().renameNode('n_title1', 'Draft');
    });
    await settle(AUTOSAVE_DELAY);
    fetchMock.mockClear();

    server.impact = [{ id: 12, name: 'card', otherDocuments: [6, 7] }];
    await openMenu();
    await click(revertItem());
    await settle();
    expect(dialog()!.textContent).toContain('Revert to published?');
    expect(dialog()!.textContent).toContain('Unpublished changes to the classes the published page uses are discarded too.');
    expect(dialog()!.textContent).toContain('.card is also used on 2 other pages');
    await click([...dialog()!.querySelectorAll('button')].find((element) => element.textContent === 'Revert')!);
    await settle();

    expect(calls()).toEqual(['GET impact', 'POST revert']);
    expect(useDocumentStore.getState().document.nodes.n_title1.name).toBe('Live');
    expect(useDocumentStore.getState().isDirty).toBe(false);
    expect(useHistoryStore.getState().entries.at(-1)?.label).toBe('Revert to published');

    act(() => {
      useDocumentStore.getState().undo();
    });
    expect(useDocumentStore.getState().document.nodes.n_title1.name).toBe('Draft');
  });
});

describe('history markers', () => {
  const entry = (id: number, at: number) => ({ id, label: `Step ${id}`, at, document: fixture() });

  it('places each publish above the newest point at or before it', () => {
    const rows = historyRows([entry(1, 100), entry(2, 200), entry(3, 300)], [250, 300, 50]);
    expect(rows.map((row) => (row.kind === 'published' ? `published ${row.at}` : `step ${row.entry.id}`))).toEqual([
      'published 300',
      'step 3',
      'published 250',
      'step 2',
      'step 1',
    ]);
  });

  it('shows "Published hh:mm" markers that are not restore points', async () => {
    render(<HistoryPanel />);
    await act(async () => {
      useSyncStore.setState({ publishEvents: [Date.now() + 1000] });
    });

    const marker = container.querySelector('.cobalt-history__marker')!;
    expect(marker.textContent).toMatch(/^Published \d{1,2}:\d{2}/);
    expect(marker.querySelector('button')).toBeNull();
    expect(container.querySelectorAll('.cobalt-history__entry')).toHaveLength(useHistoryStore.getState().entries.length);
  });

  it('starts with the last publish before loading', async () => {
    server.status = { ...server.status, publishedAt: 1797000000 };
    useSyncStore.setState({ loadStatus: 'idle' });
    await useSyncStore.getState().load();
    expect(useSyncStore.getState().publishEvents).toEqual([1797000000 * 1000]);
  });
});
