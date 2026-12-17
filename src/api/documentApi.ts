import type { StoredHistory } from '../document/history';
import type { Document, ValidationError } from '../document/types';
import { getConfig } from './config';

/** The server rejected the document (422): the validator's errors. */
export class DocumentValidationError extends Error {
  constructor(public readonly errors: ValidationError[]) {
    super(`The document has ${errors.length} validation error${errors.length === 1 ? '' : 's'}.`);
  }
}

async function request(method: 'GET' | 'POST', body?: unknown): Promise<{ response: Response; data: any }> {
  const { documentUrl, nonce } = getConfig();
  const response = await fetch(documentUrl, {
    method,
    credentials: 'same-origin',
    headers: { 'X-WP-Nonce': nonce, ...(body !== undefined && { 'Content-Type': 'application/json' }) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => null);
  return { response, data };
}

function failure(response: Response, data: any): Error {
  return new Error(typeof data?.message === 'string' ? data.message : `Request failed (HTTP ${response.status}).`);
}

/** The document and its stored undo history (unchecked: see useHistoryStore.hydrate). */
export async function fetchDocument(): Promise<{ document: Document; history: unknown }> {
  const { response, data } = await request('GET');
  if (!response.ok || !data?.document) throw failure(response, data);
  return { document: data.document as Document, history: data.history ?? null };
}

/** Saves the document, and the undo history with it. Throws DocumentValidationError on 422, Error otherwise. */
export async function saveDocument(document: Document, history?: StoredHistory): Promise<void> {
  const { response, data } = await request('POST', history ? { document, history } : { document });
  if (response.status === 422 && Array.isArray(data?.errors)) throw new DocumentValidationError(data.errors);
  if (!response.ok || data?.saved !== true) throw failure(response, data);
}
