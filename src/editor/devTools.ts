import { isDev } from '../api/config';
import { useDocumentStore } from '../document/store';
import { useEditorStore } from './editorStore';

/** With WP_DEBUG on, the stores are on window.__cobalt for inspecting state from the console. */
export function exposeDevTools(): void {
  if (!isDev()) return;
  (window as unknown as { __cobalt: unknown }).__cobalt = { useDocumentStore, useEditorStore };
}
