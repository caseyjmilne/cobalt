import { renderHook } from '../test/renderHook';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import { emptyDocument } from '../document/emptyDocument';
import { useDocumentStore } from '../document/store';
import type { Document } from '../document/types';
import { useEditorStore } from './editorStore';
import { saveLabel, useSyncStore } from './syncStore';
import { useSaveShortcuts } from './useSaveShortcuts';

const fixture = () => structuredClone(minimal) as Document;

function respond(status: number, body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  window.cobaltConfig = { documentUrl: 'https://example.test/wp-json/cobalt/v1/test-document', nonce: 'abc123', dev: true };
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  useSyncStore.setState({ loadStatus: 'idle', loadError: null, saveStatus: 'idle', saveErrors: [] });
  useDocumentStore.getState().setDocument(fixture());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function loadFixture() {
  fetchMock.mockReturnValueOnce(respond(200, { document: fixture() }));
  await useSyncStore.getState().load();
}

describe('load', () => {
  it('GETs the document with the nonce and loads it clean', async () => {
    const stored = fixture();
    stored.nodes.n_title1.name = 'From server';
    fetchMock.mockReturnValueOnce(respond(200, { document: stored }));

    await useSyncStore.getState().load();

    expect(fetchMock).toHaveBeenCalledWith(window.cobaltConfig!.documentUrl, expect.objectContaining({ method: 'GET', headers: { 'X-WP-Nonce': 'abc123' } }));
    expect(useSyncStore.getState().loadStatus).toBe('ready');
    expect(useDocumentStore.getState().document.nodes.n_title1.name).toBe('From server');
    expect(useDocumentStore.getState().isDirty).toBe(false);
  });

  it('reports a failed load', async () => {
    fetchMock.mockReturnValueOnce(respond(403, { code: 'rest_forbidden', message: 'Not allowed.' }));

    await useSyncStore.getState().load();

    expect(useSyncStore.getState()).toMatchObject({ loadStatus: 'failed', loadError: 'Not allowed.' });
  });
});

describe('dirty tracking and save', () => {
  it('marks the document dirty on any mutation', async () => {
    await loadFixture();
    expect(useDocumentStore.getState().isDirty).toBe(false);

    useDocumentStore.getState().renameNode('n_title1', 'Changed');

    expect(useDocumentStore.getState().isDirty).toBe(true);
  });

  it('POSTs the document and clears dirty on success', async () => {
    await loadFixture();
    useDocumentStore.getState().updateFrame('n_title1', { x: 10 });
    fetchMock.mockReturnValueOnce(respond(200, { saved: true }));

    await useSyncStore.getState().save();

    const [, init] = fetchMock.mock.calls[1];
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'X-WP-Nonce': 'abc123', 'Content-Type': 'application/json' });
    expect(JSON.parse(init.body).document.nodes.n_title1.frame.base.x).toBe(10);
    expect(useDocumentStore.getState().isDirty).toBe(false);
    expect(saveLabel(useSyncStore.getState().saveStatus, useDocumentStore.getState().isDirty)).toBe('Saved');
  });

  it('keeps the validator errors and stays dirty on 422', async () => {
    await loadFixture();
    useDocumentStore.getState().renameNode('n_title1', 'Changed');
    const errors = [{ path: 'nodes.n_orphan1', message: 'is not reachable from the root' }];
    fetchMock.mockReturnValueOnce(respond(422, { errors }));

    await useSyncStore.getState().save();

    expect(useSyncStore.getState()).toMatchObject({ saveStatus: 'error', saveErrors: errors });
    expect(useDocumentStore.getState().isDirty).toBe(true);
    expect(saveLabel(useSyncStore.getState().saveStatus, true)).toBe('Error');
  });

  it('stays dirty when the document changes while saving', async () => {
    await loadFixture();
    useDocumentStore.getState().renameNode('n_title1', 'First');
    let finish!: (response: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => (finish = resolve)));

    const saving = useSyncStore.getState().save();
    expect(saveLabel(useSyncStore.getState().saveStatus, true)).toBe('Saving…');
    useDocumentStore.getState().renameNode('n_title1', 'Second');
    finish(new Response(JSON.stringify({ saved: true }), { status: 200 }));
    await saving;

    expect(useDocumentStore.getState().isDirty).toBe(true);
    expect(saveLabel(useSyncStore.getState().saveStatus, true)).toBe('Unsaved');
  });
});

describe('reset to blank', () => {
  it('clears the page, marked dirty, without saving', async () => {
    const stored = fixture();
    stored.nodes.n_title1.name = 'From server';
    fetchMock.mockReturnValueOnce(respond(200, { document: stored }));
    await useSyncStore.getState().load();
    useEditorStore.getState().setSelected('n_title1');

    useSyncStore.getState().resetToBlank();

    expect(useDocumentStore.getState().document).toEqual(emptyDocument());
    expect(useDocumentStore.getState().isDirty).toBe(true);
    expect(useEditorStore.getState().selectedId).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('useSaveShortcuts', () => {
  it('saves on Ctrl+S and Cmd+S', async () => {
    await loadFixture();
    useDocumentStore.getState().renameNode('n_title1', 'Changed');
    fetchMock.mockImplementation(() => respond(200, { saved: true }));
    const hook = renderHook(useSaveShortcuts);

    const ctrl = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true });
    window.dispatchEvent(ctrl);
    await vi.waitFor(() => expect(useDocumentStore.getState().isDirty).toBe(false));
    expect(ctrl.defaultPrevented).toBe(true);

    useDocumentStore.getState().renameNode('n_title1', 'Again');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'S', metaKey: true, cancelable: true }));
    await vi.waitFor(() => expect(useDocumentStore.getState().isDirty).toBe(false));
    expect(fetchMock).toHaveBeenCalledTimes(3);

    hook.unmount();
  });

  it('warns on beforeunload only when dirty', async () => {
    await loadFixture();
    const hook = renderHook(useSaveShortcuts);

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
