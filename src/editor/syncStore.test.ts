import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import { emptyDocument } from '../document/emptyDocument';
import { useHistoryStore } from '../document/history';
import { useDocumentStore } from '../document/store';
import type { Document } from '../document/types';
import { renderHook } from '../test/renderHook';
import { useEditorStore } from './editorStore';
import { AUTOSAVE_DELAY, resetAutosave, saveLabel, useSyncStore } from './syncStore';
import { useEditorShortcuts } from './useEditorShortcuts';

const fixture = () => structuredClone(minimal) as Document;

function respond(status: number, body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
}

let fetchMock: ReturnType<typeof vi.fn>;
const isClassRequest = (url: string) => String(url).includes('cobalt/v1/classes');
const posts = () => fetchMock.mock.calls.filter(([url, init]) => init.method === 'POST' && !isClassRequest(url));
const postedDocument = (n: number) => JSON.parse(posts()[n][1].body).document as Document;
const label = () => saveLabel(useSyncStore.getState().saveStatus, useDocumentStore.getState().isDirty);

beforeEach(() => {
  vi.useFakeTimers();
  window.cobaltConfig = { documentUrl: 'https://example.test/wp-json/cobalt/v1/test-document', nonce: 'abc123', dev: true, restRoot: 'https://example.test/wp-json/' };
  // No global classes here (see classSync.test.ts).
  fetchMock = vi.fn((url: string, init: RequestInit) => {
    if (isClassRequest(url)) return respond(200, []);
    return init.method === 'POST' ? respond(200, { saved: true }) : respond(200, { document: fixture() });
  });
  vi.stubGlobal('fetch', fetchMock);
  resetAutosave();
  useSyncStore.setState({ loadStatus: 'idle', loadError: null, saveStatus: 'idle', saveErrors: [] });
  useDocumentStore.getState().setDocument(fixture());
  useEditorStore.setState({ selectedId: null, hoveredId: null, activeTarget: 'local', activeState: 'normal' });
});

afterEach(() => {
  resetAutosave();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function load() {
  await useSyncStore.getState().load();
}

/** Lets pending timers and the fetch promises they start run. */
async function settle(ms = AUTOSAVE_DELAY) {
  await vi.advanceTimersByTimeAsync(ms);
}

describe('load', () => {
  it('GETs the document with the nonce and starts a clean history', async () => {
    const stored = fixture();
    stored.nodes.n_title1.name = 'From server';
    fetchMock.mockImplementationOnce(() => respond(200, { document: stored }));

    await load();

    expect(fetchMock).toHaveBeenCalledWith(window.cobaltConfig!.documentUrl, expect.objectContaining({ method: 'GET', headers: { 'X-WP-Nonce': 'abc123' } }));
    expect(useSyncStore.getState().loadStatus).toBe('ready');
    expect(useDocumentStore.getState().document.nodes.n_title1.name).toBe('From server');
    expect(useDocumentStore.getState().isDirty).toBe(false);
    expect(useHistoryStore.getState().entries.map((entry) => entry.label)).toEqual(['Opened']);
  });

  it('reports a failed load', async () => {
    fetchMock.mockImplementationOnce(() => respond(403, { code: 'rest_forbidden', message: 'Not allowed.' }));
    await load();
    expect(useSyncStore.getState()).toMatchObject({ loadStatus: 'failed', loadError: 'Not allowed.' });
  });
});

describe('history across reloads', () => {
  function storedHistory() {
    const steps = ['Opened', 'Rename Title to A', 'Rename A to B'];
    const names = ['Title', 'A', 'B'];
    return {
      entries: steps.map((label, i) => {
        const document = fixture();
        document.nodes.n_title1.name = names[i];
        return { id: 40 + i, label, at: 1734470000000 + i, document };
      }),
      index: 2,
    };
  }

  it('restores the stored restore points on load, and undo goes back through them', async () => {
    const history = storedHistory();
    fetchMock.mockImplementationOnce(() => respond(200, { document: history.entries[2].document, history }));

    await load();

    expect(useHistoryStore.getState().entries.map((entry) => entry.label)).toEqual(['Opened', 'Rename Title to A', 'Rename A to B']);
    expect(useHistoryStore.getState().index).toBe(2);
    expect(useDocumentStore.getState().isDirty).toBe(false);

    useDocumentStore.getState().undo();
    expect(useDocumentStore.getState().document.nodes.n_title1.name).toBe('A');
  });

  it('starts at "Opened" when the stored history is missing or unusable', async () => {
    fetchMock.mockImplementationOnce(() => respond(200, { document: fixture(), history: { entries: 'nope', index: 0 } }));
    await load();
    expect(useHistoryStore.getState().entries.map((entry) => entry.label)).toEqual(['Opened']);
  });

  it('saves the history with the document, so a reload gets it back', async () => {
    await load();
    useDocumentStore.getState().renameNode('n_title1', 'A');
    await settle();
    useDocumentStore.getState().setNodeFlags('n_hero01', { locked: true });
    useDocumentStore.getState().undo();
    await settle();

    const body = JSON.parse(posts().at(-1)![1].body);
    expect(body.history.index).toBe(1);
    expect(body.history.entries.map((entry: { label: string }) => entry.label)).toEqual(['Opened', 'Rename Title to A', 'Lock Hero']);
    expect(body.history.entries[0]).not.toHaveProperty('mergeKey');
    expect(body.history.entries[1].document).toEqual(body.document);

    // Reload: the server returns what was saved.
    resetAutosave();
    useSyncStore.setState({ loadStatus: 'idle' });
    useDocumentStore.getState().setDocument(fixture());
    fetchMock.mockImplementationOnce(() => respond(200, { document: body.document, history: body.history }));
    await load();

    expect(useHistoryStore.getState().entries.map((entry) => entry.label)).toEqual(['Opened', 'Rename Title to A', 'Lock Hero']);
    expect(useHistoryStore.getState().index).toBe(1);
    useDocumentStore.getState().redo();
    expect(useDocumentStore.getState().document.nodes.n_hero01.flags.locked).toBe(true);
  });
});

describe('autosave', () => {
  it('saves once after a pause, not on every change', async () => {
    await load();
    useDocumentStore.getState().renameNode('n_title1', 'One');
    await settle(AUTOSAVE_DELAY / 2);
    useDocumentStore.getState().renameNode('n_title1', 'Two');
    expect(label()).toBe('Unsaved');
    expect(posts()).toHaveLength(0);

    await settle();

    expect(posts()).toHaveLength(1);
    expect(posts()[0][1].headers).toEqual({ 'X-WP-Nonce': 'abc123', 'Content-Type': 'application/json' });
    expect(postedDocument(0).nodes.n_title1.name).toBe('Two');
    expect(label()).toBe('Saved');
  });

  it('saves a change made during a save once that save finishes', async () => {
    await load();
    let finish!: (response: Response) => void;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => (finish = resolve)));

    useDocumentStore.getState().renameNode('n_title1', 'First');
    await settle();
    expect(label()).toBe('Saving…');
    useDocumentStore.getState().renameNode('n_title1', 'Second');
    finish(new Response(JSON.stringify({ saved: true }), { status: 200 }));
    await settle(0);
    expect(label()).toBe('Unsaved');

    await settle();

    expect(posts()).toHaveLength(2);
    expect(postedDocument(1).nodes.n_title1.name).toBe('Second');
    expect(label()).toBe('Saved');
  });

  it('autosaves undo and redo too', async () => {
    await load();
    useDocumentStore.getState().renameNode('n_title1', 'Changed');
    await settle();
    useDocumentStore.getState().undo();
    await settle();

    expect(posts()).toHaveLength(2);
    expect(postedDocument(1).nodes.n_title1.name).toBe('Title');
  });

  it('keeps the validator errors on 422 and waits for the next change', async () => {
    await load();
    const errors = [{ path: 'nodes.n_orphan1', message: 'is not reachable from the root' }];
    fetchMock.mockImplementationOnce(() => respond(422, { errors }));

    useDocumentStore.getState().renameNode('n_title1', 'Changed');
    await settle();
    expect(useSyncStore.getState()).toMatchObject({ saveStatus: 'error', saveErrors: errors });
    expect(useDocumentStore.getState().isDirty).toBe(true);

    await settle(AUTOSAVE_DELAY * 5);
    expect(posts()).toHaveLength(1);

    useDocumentStore.getState().renameNode('n_title1', 'Fixed');
    await settle();
    expect(posts()).toHaveLength(2);
    expect(label()).toBe('Saved');
  });

  it('does not save the loaded document unchanged', async () => {
    await load();
    await settle(AUTOSAVE_DELAY * 3);
    expect(posts()).toHaveLength(0);
  });
});

describe('dirty tracking', () => {
  it('is clean again when undo returns to the saved document', async () => {
    await load();
    useDocumentStore.getState().renameNode('n_title1', 'Changed');
    expect(useDocumentStore.getState().isDirty).toBe(true);

    useDocumentStore.getState().undo();
    expect(useDocumentStore.getState().isDirty).toBe(false);
  });
});

describe('reset to blank', () => {
  it('clears the page as an undoable step, saved by autosave', async () => {
    await load();
    useEditorStore.getState().setSelected('n_title1');

    useSyncStore.getState().resetToBlank();

    expect(useDocumentStore.getState().document).toEqual(emptyDocument());
    expect(useEditorStore.getState().selectedId).toBeNull();
    expect(useHistoryStore.getState().entries.at(-1)!.label).toBe('Clear page');

    useDocumentStore.getState().undo();
    expect(useDocumentStore.getState().document.nodes.n_title1).toBeDefined();
  });
});

describe('useEditorShortcuts', () => {
  const press = (init: KeyboardEventInit, target: EventTarget = window) => {
    const event = new KeyboardEvent('keydown', { cancelable: true, bubbles: true, ...init });
    target.dispatchEvent(event);
    return event;
  };

  it('undoes with Ctrl+Z and Cmd+Z, redoes with Ctrl+Shift+Z, Cmd+Shift+Z and Ctrl+Y', async () => {
    await load();
    const hook = renderHook(useEditorShortcuts);
    const name = () => useDocumentStore.getState().document.nodes.n_title1.name;
    useDocumentStore.getState().renameNode('n_title1', 'A');
    useDocumentStore.getState().renameNode('n_title1', 'B');

    expect(press({ key: 'z', ctrlKey: true }).defaultPrevented).toBe(true);
    expect(name()).toBe('A');
    press({ key: 'z', metaKey: true });
    expect(name()).toBe('Title');

    press({ key: 'Z', ctrlKey: true, shiftKey: true });
    expect(name()).toBe('A');
    press({ key: 'y', ctrlKey: true });
    expect(name()).toBe('B');
    press({ key: 'z', metaKey: true });
    press({ key: 'z', metaKey: true, shiftKey: true });
    expect(name()).toBe('B');

    hook.unmount();
  });

  it('leaves Ctrl+Z to a focused text field', async () => {
    await load();
    const hook = renderHook(useEditorShortcuts);
    useDocumentStore.getState().renameNode('n_title1', 'A');
    const input = document.createElement('input');
    document.body.appendChild(input);

    const event = press({ key: 'z', ctrlKey: true }, input);

    expect(event.defaultPrevented).toBe(false);
    expect(useDocumentStore.getState().document.nodes.n_title1.name).toBe('A');
    input.remove();
    hook.unmount();
  });

  it('clears a selection that undo removed', async () => {
    await load();
    const hook = renderHook(useEditorShortcuts);
    const id = useDocumentStore.getState().insertNode({ type: 'text', parentId: 'root' })!;
    useEditorStore.getState().setSelected(id);

    press({ key: 'z', ctrlKey: true });

    expect(useDocumentStore.getState().document.nodes[id]).toBeUndefined();
    expect(useEditorStore.getState().selectedId).toBeNull();
    hook.unmount();
  });

  it('saves right away on Ctrl+S', async () => {
    await load();
    const hook = renderHook(useEditorShortcuts);
    useDocumentStore.getState().renameNode('n_title1', 'Now');

    expect(press({ key: 's', ctrlKey: true }).defaultPrevented).toBe(true);
    await settle(0);

    expect(posts()).toHaveLength(1);
    hook.unmount();
  });

  it('warns on beforeunload only with unsaved changes', async () => {
    await load();
    const hook = renderHook(useEditorShortcuts);

    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    useDocumentStore.getState().renameNode('n_title1', 'Changed');
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);

    hook.unmount();
  });
});
