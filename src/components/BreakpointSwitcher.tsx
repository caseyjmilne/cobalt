import { useDocumentStore } from '../document/store';
import { useEditorStore } from '../editor/editorStore';

/** Picks the breakpoint that style edits write to. */
export default function BreakpointSwitcher() {
  const breakpoints = useDocumentStore((state) => state.document.breakpoints);
  const active = useEditorStore((state) => state.activeBreakpointId);

  return (
    <div className="cobalt-segmented cobalt-breakpoints" role="radiogroup" aria-label="Breakpoint">
      {breakpoints.map((breakpoint) => (
        <button
          key={breakpoint.id}
          type="button"
          role="radio"
          aria-checked={breakpoint.id === active}
          className={`cobalt-segmented__option${breakpoint.id === active ? ' cobalt-segmented__option--on' : ''}`}
          title={breakpoint.maxWidth ? `${breakpoint.label}: up to ${breakpoint.maxWidth}px` : `${breakpoint.label}: base styles`}
          onClick={() => useEditorStore.getState().setActiveBreakpoint(breakpoint.id)}
        >
          {breakpoint.label}
        </button>
      ))}
    </div>
  );
}
