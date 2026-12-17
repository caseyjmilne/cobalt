import { useDocumentStore } from '../../document/store';
import { useEditorStore } from '../../editor/editorStore';

/**
 * The base breakpoint (desktop) and whether it is the one being edited. Settings that cannot
 * differ per breakpoint are edited there only.
 */
export function useBaseBreakpoint(): { isBase: boolean; baseLabel: string; goToBase: () => void } {
  const active = useEditorStore((state) => state.activeBreakpointId);
  const base = useDocumentStore((state) => state.document.breakpoints[0]);
  return {
    isBase: !base || base.id === active,
    baseLabel: base?.label ?? 'Desktop',
    goToBase: () => base && useEditorStore.getState().setActiveBreakpoint(base.id),
  };
}
