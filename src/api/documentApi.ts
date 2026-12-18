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

/** Whether the preview differs from what is published (the document or the classes it uses). */
export interface PublishStatus {
  /** Unix seconds of the last autosave; null when nothing was saved yet. */
  previewModified: number | null;
  /** Unix seconds of the last publish; null when never published. */
  publishedAt: number | null;
  hasUnpublished: boolean;
  /** The document's classes with unpublished changes. */
  unpublishedClasses: number[];
}

function statusOf(data: any): PublishStatus | null {
  return data?.status && typeof data.status.hasUnpublished === 'boolean' ? (data.status as PublishStatus) : null;
}

/** The document, its stored undo history (unchecked: see useHistoryStore.hydrate) and its publish status. */
export async function fetchDocument(): Promise<{ document: Document; history: unknown; status: PublishStatus | null }> {
  const { response, data } = await request('GET');
  if (!response.ok || !data?.document) throw failure(response, data);
  return { document: data.document as Document, history: data.history ?? null, status: statusOf(data) };
}

/**
 * Saves the document as the preview, and the undo history with it. Returns the publish status.
 * Throws DocumentValidationError on 422, Error otherwise.
 */
export async function saveDocument(document: Document, history?: StoredHistory): Promise<PublishStatus | null> {
  const { response, data } = await request('POST', history ? { document, history } : { document });
  if (response.status === 422 && Array.isArray(data?.errors)) throw new DocumentValidationError(data.errors);
  if (!response.ok || data?.saved !== true) throw failure(response, data);
  return statusOf(data);
}

async function send(url: string | undefined, method: 'GET' | 'POST'): Promise<{ response: Response; data: any }> {
  if (!url) throw new Error('Publishing is not available here.');
  const { nonce } = getConfig();
  const response = await fetch(url, { method, credentials: 'same-origin', headers: { 'X-WP-Nonce': nonce } });
  return { response, data: await response.json().catch(() => null) };
}

/** Publishes the preview (and the classes it uses). Throws DocumentValidationError on 422. */
export async function publishDocument(): Promise<{ publishedAt: number; publishedClasses: number[]; status: PublishStatus | null }> {
  const { response, data } = await send(getConfig().publishUrl, 'POST');
  if (response.status === 422 && Array.isArray(data?.errors)) throw new DocumentValidationError(data.errors);
  if (!response.ok || typeof data?.publishedAt !== 'number') throw failure(response, data);
  return { publishedAt: data.publishedAt, publishedClasses: data.publishedClasses ?? [], status: statusOf(data) };
}

/** A class with unpublished changes that other documents use too. */
export interface PublishImpact {
  id: number;
  name: string;
  otherDocuments: Array<number | string>;
}

export async function fetchPublishImpact(): Promise<PublishImpact[]> {
  const { response, data } = await send(getConfig().publishImpactUrl, 'GET');
  if (!response.ok || !Array.isArray(data?.classes)) throw failure(response, data);
  return data.classes;
}

/** Copies the published document back to the preview, as a new history point. */
export async function revertDocument(): Promise<{ document: Document; history: unknown; status: PublishStatus | null }> {
  const { response, data } = await send(getConfig().revertUrl, 'POST');
  if (!response.ok || !data?.document) throw failure(response, data);
  return { document: data.document as Document, history: data.history ?? null, status: statusOf(data) };
}
