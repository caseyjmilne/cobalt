import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { batch, ClassValidationError, list, publish, styles, usage } from './classesApi';
import { restUrl } from './config';

function respond(status: number, body: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
}

describe('restUrl', () => {
  afterEach(() => {
    delete window.cobaltConfig;
  });

  it('joins the REST root and the route', () => {
    window.cobaltConfig = { documentUrl: '/doc', nonce: 'n', dev: false, restRoot: 'https://site.test/wp-json/' };
    expect(restUrl('cobalt/v1/classes')).toBe('https://site.test/wp-json/cobalt/v1/classes');
    expect(restUrl('cobalt/v1/classes/styles', { ids: '1,2' })).toBe('https://site.test/wp-json/cobalt/v1/classes/styles?ids=1%2C2');
  });

  it('works with plain permalinks (?rest_route=)', () => {
    window.cobaltConfig = { documentUrl: '/doc', nonce: 'n', dev: false, restRoot: 'https://site.test/?rest_route=/' };
    expect(restUrl('cobalt/v1/classes/styles', { ids: '3' })).toBe('https://site.test/?rest_route=%2Fcobalt%2Fv1%2Fclasses%2Fstyles&ids=3');
  });
});

describe('classesApi', () => {
  let fetchMock: ReturnType<typeof respond>;

  beforeEach(() => {
    window.cobaltConfig = { documentUrl: '/doc', nonce: 'nonce-1', dev: false, restRoot: 'https://site.test/wp-json/' };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete window.cobaltConfig;
  });

  function stub(status: number, body: unknown) {
    fetchMock = respond(status, body);
    vi.stubGlobal('fetch', fetchMock);
  }

  function call(index = 0): { url: string; init: RequestInit } {
    const [url, init] = fetchMock.mock.calls[index] as unknown as [string, RequestInit];
    return { url, init };
  }

  it('lists classes with the nonce', async () => {
    stub(200, [{ id: 12, name: 'card', order: 0 }]);

    expect(await list()).toEqual([{ id: 12, name: 'card', order: 0 }]);
    expect(call().url).toBe('https://site.test/wp-json/cobalt/v1/classes');
    expect(call().init).toMatchObject({ method: 'GET', credentials: 'same-origin', headers: { 'X-WP-Nonce': 'nonce-1' } });
  });

  it('loads styles for ids, 200 per request, and skips the request when there are none', async () => {
    stub(200, []);

    expect(await styles([])).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();

    await styles(Array.from({ length: 201 }, (_, i) => i + 1));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(new URL(call(1).url).searchParams.get('ids')).toBe('201');
  });

  it('reads usage', async () => {
    stub(200, { 12: ['cobalt_test_document', 5] });
    expect(await usage()).toEqual({ 12: ['cobalt_test_document', 5] });
    expect(call().url).toBe('https://site.test/wp-json/cobalt/v1/classes/usage');
  });

  it('sends a batch as PUT JSON', async () => {
    const result = { idMap: { tmp_a1: 31 }, classes: [], deleted: [] };
    stub(200, result);

    expect(await batch({ created: [{ tempId: 'tmp_a1', name: 'card' }] })).toEqual(result);
    expect(call().init.method).toBe('PUT');
    expect(call().init.headers).toMatchObject({ 'Content-Type': 'application/json' });
    expect(JSON.parse(call().init.body as string)).toEqual({ created: [{ tempId: 'tmp_a1', name: 'card' }] });
  });

  it('throws the validation errors on 422', async () => {
    stub(422, { errors: [{ path: 'created[0].name', message: 'Name already exists' }] });

    const error = await batch({ created: [{ tempId: 'tmp_a1', name: 'card' }] }).catch((e) => e);
    expect(error).toBeInstanceOf(ClassValidationError);
    expect(error.errors).toEqual([{ path: 'created[0].name', message: 'Name already exists' }]);
  });

  it('throws the server message on other errors', async () => {
    stub(403, { code: 'rest_forbidden', message: 'You are not allowed to manage Cobalt classes.' });
    await expect(list()).rejects.toThrow('You are not allowed to manage Cobalt classes.');
  });

  it('publishes ids', async () => {
    stub(200, { published: [12, 31] });

    expect(await publish([12, 31])).toEqual([12, 31]);
    expect(call().url).toBe('https://site.test/wp-json/cobalt/v1/classes/publish');
    expect(JSON.parse(call().init.body as string)).toEqual({ ids: [12, 31] });
  });
});
