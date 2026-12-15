import { create } from 'zustand';
import type { Document, Node, NodeId } from './types';
import minimal from '../../tests/fixtures/documents/minimal.json';

interface DocumentState {
  document: Document;
  setDocument: (document: Document) => void;
}

export const useDocumentStore = create<DocumentState>()((set) => ({
  document: minimal as Document,
  setDocument: (document) => set({ document }),
}));

export const selectRootId = (state: DocumentState): NodeId => state.document.rootId;

export const selectNode =
  (id: NodeId) =>
  (state: DocumentState): Node | undefined =>
    state.document.nodes[id];
