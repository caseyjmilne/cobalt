import type { Styles, ValidationError } from '../document/types';
import { getConfig, restUrl } from './config';

/**
 * Global classes REST client (cobalt/v1/classes). The editor reads and writes the draft
 * (preview) styles; publish() is the only call that changes what the front end shows.
 */

/** A class as listed: for the autocomplete and the Class Manager. */
export interface ClassLabel {
  id: number;
  name: string;
  /** Position in the list (menu_order, 0-based). */
  order: number;
}

/** A class with its draft styles (else its published styles, else {}). */
export interface ClassItem extends ClassLabel {
  styles: Styles;
}

/** Class ids are numbers on the server; a class created in the editor has a temporary id until saved. */
export type TempClassId = `tmp_${string}`;

export interface ClassBatchPayload {
  /** tempId: the editor's id for the class, usually a TempClassId (or the old id of a class brought back by undo). */
  created?: Array<{ tempId: TempClassId | string; name: string; styles?: Styles }>;
  /** Partial updates: every field but id is optional. */
  updated?: Array<{ id: number; name?: string; styles?: Styles; order?: number }>;
  deleted?: number[];
  /** Delete classes even when documents use them. */
  force?: boolean;
}

export interface ClassBatchResult {
  /** Temporary id → saved id, for every created class. */
  idMap: Record<string, number>;
  /** The created and updated classes as stored. */
  classes: ClassItem[];
  deleted: number[];
}

/** The server refused a batch or a publish (422): nothing was written. */
export class ClassValidationError extends Error {
  constructor(public readonly errors: ValidationError[]) {
    super(`The classes have ${errors.length} validation error${errors.length === 1 ? '' : 's'}.`);
  }
}

type Method = 'GET' | 'POST' | 'PUT';

async function request<T>(method: Method, path: string, options: { query?: Record<string, string>; body?: unknown } = {}): Promise<T> {
  const { nonce } = getConfig();
  const response = await fetch(restUrl(`cobalt/v1/${path}`, options.query), {
    method,
    credentials: 'same-origin',
    headers: { 'X-WP-Nonce': nonce, ...(options.body !== undefined && { 'Content-Type': 'application/json' }) },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = await response.json().catch(() => null);

  if (response.status === 422 && Array.isArray(data?.errors)) throw new ClassValidationError(data.errors);
  if (!response.ok) {
    throw new Error(typeof data?.message === 'string' ? data.message : `Request failed (HTTP ${response.status}).`);
  }
  return data as T;
}

/** Every class (id, name, order), in order. */
export function list(): Promise<ClassLabel[]> {
  return request('GET', 'classes');
}

/** The classes with these ids, with their draft styles. Unknown ids are skipped. */
export async function styles(ids: number[]): Promise<ClassItem[]> {
  if (ids.length === 0) return [];
  // The server takes at most 200 ids per request.
  const batches: number[][] = [];
  for (let i = 0; i < ids.length; i += 200) batches.push(ids.slice(i, i + 200));
  const results = await Promise.all(batches.map((batch) => request<ClassItem[]>('GET', 'classes/styles', { query: { ids: batch.join(',') } })));
  return results.flat();
}

/** Which documents use each class: { classId: [documentId] } (post ids, or the test document's option key). */
export function usage(): Promise<Record<string, Array<number | string>>> {
  return request('GET', 'classes/usage');
}

/** Saves class changes as drafts in one request; all or nothing. Throws ClassValidationError on 422. */
export function batch(payload: ClassBatchPayload): Promise<ClassBatchResult> {
  return request('PUT', 'classes', { body: payload });
}

/** Copies the classes' draft styles to their published styles. */
export async function publish(ids: number[]): Promise<number[]> {
  const data = await request<{ published: number[] }>('POST', 'classes/publish', { body: { ids } });
  return data.published;
}
