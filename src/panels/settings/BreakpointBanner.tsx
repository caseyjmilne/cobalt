import { useDocumentStore } from '../../document/store';
import { useEditorStore } from '../../editor/editorStore';

/** Names the breakpoint being edited when it is not the base (desktop), for tabs with overridable settings. */
export default function BreakpointBanner() {
  const active = useEditorStore((state) => state.activeBreakpointId);
  const breakpoint = useDocumentStore((state) => {
    const index = state.document.breakpoints.findIndex((candidate) => candidate.id === active);
    return index > 0 ? state.document.breakpoints[index] : null;
  });
  if (!breakpoint) return null;

  return (
    <p className="cobalt-settings__breakpoint">
      Editing <strong>{breakpoint.label}</strong> (up to {breakpoint.maxWidth}px). Muted values are inherited; changing one
      overrides it here only.
    </p>
  );
}
