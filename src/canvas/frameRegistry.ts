import type { BreakpointId } from '../document/types';

/** Each artboard's iframe document, so drag code can hit-test any artboard. */
const frameDocuments = new Map<BreakpointId, Document>();

export function registerFrameDocument(breakpointId: BreakpointId, frameDocument: Document | null): void {
  if (frameDocument) frameDocuments.set(breakpointId, frameDocument);
  else frameDocuments.delete(breakpointId);
}

export function getFrameDocument(breakpointId: BreakpointId): Document | undefined {
  return frameDocuments.get(breakpointId);
}
