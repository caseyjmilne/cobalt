import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import { useHistoryStore } from '../document/history';
import { useDocumentStore } from '../document/store';
import type { Document } from '../document/types';
import { useEditorStore } from './editorStore';
import { AUTOSAVE_DELAY, resetAutosave, useSyncStore } from './syncStore';

const fixture = () => structuredClone(minimal) as Document;
const store = () => useDocumentStore.getState();

function respond(status: number, body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
}

/** What the mock server holds and what it was sent. */
type ServerClass = { id: number; name: string; order: number; styles: object };
/** classes: what the editor sees; deleted: classes deleted in the editor but kept for live pages. */
let server: { classes: ServerClass[]; deleted: ServerClass[]; nextId: number; batchStatus: number };
let fetchMock: ReturnType<typeof vi.fn>;
const requests = () => fetchMock.mock.calls.map(([url, init]) => ({ url: String(url), method: init.method as string, body: init.body ? JSON.parse(init.body) : undefined }));
const batches = () => requests().filter((request) => request.method === 'PUT');
const documentPosts = () => requests().filter((request) => request.method === 'POST' && request.url.includes('test-document'));
/** The order of the save requests: "classes" (PUT) and "document" (POST). */
const saveOrder = () => requests().filter((request) => request.method !== 'GET').map((request) => (request.method === 'PUT' ? 'classes' : 'document'));

function handle(url: string, init: RequestInit) {
  const method = init.method;
  if (url.includes('/classes/styles')) {
    const ids = new URL(url).searchParams.get('ids')!.split(',').map(Number);
    return respond(200, server.classes.filter((item) => ids.includes(item.id)));
  }
  if (url.includes('/classes') && method === 'GET') return respond(200, server.classes.map(({ id, name, order }) => ({ id, name, order })));
  if (url.includes('/classes') && method === 'PUT') {
    if (server.batchStatus !== 200) return respond(server.batchStatus, { errors: [{ path: 'created[0].name', message: 'Name already exists' }] });
    const body = JSON.parse(init.body as string);
    const idMap: Record<string, number> = {};
    const changed = [];
    for (const item of body.created ?? []) {
      // Undo of a delete: a kept class comes back under its id.
      const kept = server.deleted.find((deleted) => String(deleted.id) === item.tempId);
      const stored = kept ? { ...kept, name: item.name, styles: item.styles ?? {} } : { id: server.nextId++, name: item.name, order: server.classes.length, styles: item.styles ?? {} };
      server.deleted = server.deleted.filter((deleted) => deleted !== kept);
      server.classes.push(stored);
      idMap[item.tempId] = stored.id;
      changed.push(stored);
    }
    for (const update of body.updated ?? []) {
      const stored = server.classes.find((item) => item.id === update.id)!;
      Object.assign(stored, update.name !== undefined && { name: update.name }, update.styles !== undefined && { styles: update.styles }, update.order !== undefined && { order: update.order });
      changed.push(stored);
    }
    server.deleted.push(...server.classes.filter((item) => (body.deleted ?? []).includes(item.id)));
    server.classes = server.classes.filter((item) => !(body.deleted ?? []).includes(item.id));
    return respond(200, { idMap, classes: structuredClone(changed), deleted: body.deleted ?? [] });
  }
  if (method === 'POST') return respond(200, { saved: true });
  return respond(200, { document: fixture(), history: null });
}

beforeEach(async () => {
  vi.useFakeTimers();
  window.cobaltConfig = { documentUrl: 'https://example.test/wp-json/cobalt/v1/test-document', nonce: 'abc123', dev: true, restRoot: 'https://example.test/wp-json/' };
  server = { classes: [{ id: 41, name: 'card', order: 0, styles: { base: { padding: '24px' } } }], deleted: [], nextId: 50, batchStatus: 200 };
  fetchMock = vi.fn(handle);
  vi.stubGlobal('fetch', fetchMock);
  resetAutosave();
  useSyncStore.setState({ loadStatus: 'idle', loadError: null, saveStatus: 'idle', saveErrors: [] });
  useEditorStore.setState({ selectedId: null, hoveredId: null, activeTarget: 'local', activeState: 'normal' });
  await useSyncStore.getState().load();
  fetchMock.mockClear();
});

afterEach(() => {
  resetAutosave();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const settle = () => vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY);

describe('class load', () => {
  it('loads the class list and the classes\' draft styles with the document', () => {
    expect(store().classes).toEqual({ classes: { 41: { id: '41', name: 'card', order: 0, styles: { base: { padding: '24px' } } } }, order: ['41'] });
    expect(store().savedClasses).toBe(store().classes);
    expect(store().isDirty).toBe(false);
  });
});

describe('class autosave', () => {
  it('stores new classes first, then replaces temporary ids in the classes, every node and the history', async () => {
    const tempId = store().createClass('button')!;
    store().addClass('n_hero01', tempId);
    store().addClass('n_title1', tempId);
    useEditorStore.getState().setSelected('n_title1');
    useEditorStore.getState().setActiveTarget(tempId);
    store().setStyle('n_title1', 'desktop', 'color', 'red');

    await settle();

    expect(saveOrder()).toEqual(['classes', 'document']);
    expect(batches()[0].body).toEqual({ created: [{ tempId, name: 'button', styles: { base: { color: 'red' } } }], updated: [] });

    // The document is saved with the stored id, never the temporary one.
    const saved = documentPosts()[0].body.document as Document;
    expect(saved.nodes.n_hero01.classes).toEqual(['50']);
    expect(saved.nodes.n_title1.classes).toEqual(['50']);
    expect(JSON.stringify(documentPosts()[0].body.history)).not.toContain(tempId);

    expect(store().classes.order).toEqual(['41', '50']);
    expect(store().classes.classes['50']).toEqual({ id: '50', name: 'button', order: 1, styles: { base: { color: 'red' } } });
    expect(store().classes.classes[tempId]).toBeUndefined();
    expect(store().document.nodes.n_hero01.classes).toEqual(['50']);
    expect(store().document.nodes.n_title1.classes).toEqual(['50']);
    expect(useEditorStore.getState().activeTarget).toBe('50');
    expect(JSON.stringify(useHistoryStore.getState().entries)).not.toContain(tempId);
    expect(store().isDirty).toBe(false);
    expect(useSyncStore.getState().saveStatus).toBe('idle');

    // Undo still works on the replaced ids, and saves as an update, not a new class.
    fetchMock.mockClear();
    store().undo();
    await settle();
    expect(batches()[0].body).toEqual({ created: [], updated: [{ id: 50, styles: {} }] });
  });

  it('sends only what changed: an updated class\'s changed fields', async () => {
    store().renameClass('41', 'card-lg');
    await settle();
    expect(batches().map((batch) => batch.body)).toEqual([{ created: [], updated: [{ id: 41, name: 'card-lg' }] }]);
    expect(store().isDirty).toBe(false);

    fetchMock.mockClear();
    store().setClassStyles('41', { base: { padding: '8px' } });
    await settle();
    expect(batches().map((batch) => batch.body)).toEqual([{ created: [], updated: [{ id: 41, styles: { base: { padding: '8px' } } }] }]);
  });

  it('makes no class requests when no class changed', async () => {
    store().renameNode('n_title1', 'Heading');
    await settle();
    expect(saveOrder()).toEqual(['document']);
  });

  it('deletes classes after the document is saved without them', async () => {
    store().addClass('n_title1', '41');
    await settle();
    fetchMock.mockClear();

    store().deleteClass('41');
    await settle();

    expect(saveOrder()).toEqual(['document', 'classes']);
    expect((documentPosts()[0].body.document as Document).nodes.n_title1.classes).toEqual([]);
    expect(batches()[0].body).toEqual({ deleted: [41] });
    expect(store().savedClasses.order).toEqual([]);
    expect(store().isDirty).toBe(false);
  });

  it('a refused class batch saves nothing else and shows the errors', async () => {
    server.batchStatus = 422;
    const tempId = store().createClass('button')!;
    store().addClass('n_title1', tempId);
    await settle();

    expect(saveOrder()).toEqual(['classes']);
    expect(useSyncStore.getState()).toMatchObject({ saveStatus: 'error', saveErrors: [{ path: 'created[0].name', message: 'Name already exists' }] });
    expect(store().document.nodes.n_title1.classes).toEqual([tempId]);
    expect(store().isDirty).toBe(true);
  });

  it('undoing a delete brings the same class back, under its id', async () => {
    store().addClass('n_title1', '41');
    await settle();
    store().deleteClass('41');
    await settle();
    expect(server.deleted.map((item) => item.id)).toEqual([41]);
    fetchMock.mockClear();

    store().undo();
    await settle();

    expect(batches()[0].body).toEqual({ created: [{ tempId: '41', name: 'card', styles: { base: { padding: '24px' } } }], updated: [] });
    expect(store().classes.order).toEqual(['41']);
    expect(store().document.nodes.n_title1.classes).toEqual(['41']);
    expect(server.classes.map((item) => item.id)).toEqual([41]);
    expect(store().isDirty).toBe(false);
  });

  it('saves a reorder as order updates (drafts until published)', async () => {
    const id = store().createClass('button')!;
    await settle();
    fetchMock.mockClear();

    store().moveClass('50', '41');
    await settle();

    expect(id).toMatch(/^tmp_/);
    expect(batches()[0].body).toEqual({ created: [], updated: [{ id: 50, order: 0 }, { id: 41, order: 1 }] });
    expect(store().isDirty).toBe(false);
  });
});
