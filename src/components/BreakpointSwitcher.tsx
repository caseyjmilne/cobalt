import { useDocumentStore } from '../document/store';
import { hasOverridesAt } from '../document/responsive';
import { useEditorStore } from '../editor/editorStore';

/**
 * Picks the breakpoint that style edits write to (in the canvas zoom bar). A dot marks a narrower
 * breakpoint where the selected element has values of its own (overrides). `onSelect` runs after
 * picking one, e.g. to zoom to its artboard.
 */
export default function BreakpointSwitcher({ onSelect }: { onSelect?: (breakpointId: string) => void }) {
  const breakpoints = useDocumentStore((state) => state.document.breakpoints);
  const active = useEditorStore((state) => state.activeBreakpointId);
  const selectedId = useEditorStore((state) => state.selectedId);
  const overridden = useDocumentStore((state) => {
    const node = selectedId ? state.document.nodes[selectedId] : undefined;
    return state.document.breakpoints.map((breakpoint, index) => index > 0 && node !== undefined && hasOverridesAt(node, breakpoint.id)).join(',');
  });
  const hasOverrides = overridden.split(',').map((value) => value === 'true');

  return (
    <div className="cobalt-breakpoints" role="radiogroup" aria-label="Breakpoint">
      {breakpoints.map((breakpoint, index) => (
        <button
          key={breakpoint.id}
          type="button"
          role="radio"
          aria-checked={breakpoint.id === active}
          className={`cobalt-breakpoints__option${breakpoint.id === active ? ' cobalt-breakpoints__option--on' : ''}`}
          title={
            (breakpoint.maxWidth ? `${breakpoint.label}: up to ${breakpoint.maxWidth}px` : `${breakpoint.label}: base styles`) +
            (hasOverrides[index] ? ' (the selected element has overrides here)' : '')
          }
          onClick={() => {
            useEditorStore.getState().setActiveBreakpoint(breakpoint.id);
            onSelect?.(breakpoint.id);
          }}
        >
          {breakpoint.label}
          {hasOverrides[index] && <span className="cobalt-breakpoints__dot" aria-label="has overrides" />}
        </button>
      ))}
    </div>
  );
}
