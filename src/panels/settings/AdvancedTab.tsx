import { useId } from 'react';
import { resolveVisibility } from '../../document/responsive';
import { useDocumentStore } from '../../document/store';
import type { NodeId } from '../../document/types';
import { useEditorStore } from '../../editor/editorStore';
import Section from '../Section';
import BreakpointBanner from './BreakpointBanner';
import Field from './Field';
import { SegmentedInput } from './inputs';

const OPTIONS = [
  { value: 'show', label: 'Show' },
  { value: 'hide', label: 'Hide' },
];

/** Settings that are neither content nor style. For now: visibility. */
export default function AdvancedTab({ nodeId }: { nodeId: NodeId }) {
  return (
    <>
      <BreakpointBanner />
      <Section id="advanced:visibility" title="Visibility">
        <VisibilityField nodeId={nodeId} />
      </Section>
    </>
  );
}

/**
 * Show or hide at the breakpoint being edited, like any overridable setting: inherited from the
 * wider breakpoint until changed here, then marked with a dot. Choosing the inherited value again
 * removes the override.
 */
function VisibilityField({ nodeId }: { nodeId: NodeId }) {
  const id = useId();
  const breakpointId = useEditorStore((state) => state.activeBreakpointId);
  const resolved = useDocumentStore((state) => {
    const node = state.document.nodes[nodeId];
    const { hidden, sourceBreakpointId } = node ? resolveVisibility(state.document, node, breakpointId) : { hidden: false, sourceBreakpointId: undefined };
    return `${hidden ? 'hide' : 'show'}|${sourceBreakpointId ?? ''}`;
  });
  const [value, source] = resolved.split('|');
  const breakpoints = useDocumentStore((state) => state.document.breakpoints);

  // Set here at a narrower breakpoint: what reset goes back to.
  const overrides = useDocumentStore((state) => {
    if (source !== breakpointId) return undefined;
    const { breakpoints } = state.document;
    const wider = breakpoints[breakpoints.findIndex((breakpoint) => breakpoint.id === breakpointId) - 1];
    const node = state.document.nodes[nodeId];
    if (!wider || !node) return undefined;
    const inherited = resolveVisibility(state.document, node, wider.id);
    const from = breakpoints.find((breakpoint) => breakpoint.id === (inherited.sourceBreakpointId ?? breakpoints[0].id))?.label;
    return `${from}: ${inherited.hidden ? 'Hidden' : 'Shown'}`;
  });

  const setHere = source === breakpointId;
  const inheritedFrom = source && !setHere ? breakpoints.find((breakpoint) => breakpoint.id === source)?.label : undefined;
  const set = (hidden: boolean | null) => useDocumentStore.getState().setVisibility(nodeId, breakpointId, hidden);
  // Choosing what the wider breakpoint already does removes the override instead of repeating it.
  const choose = (next: string) => {
    const { document } = useDocumentStore.getState();
    const node = document.nodes[nodeId];
    const wider = document.breakpoints[document.breakpoints.findIndex((breakpoint) => breakpoint.id === breakpointId) - 1];
    const inherited = wider && node ? resolveVisibility(document, node, wider.id).hidden : false;
    set(next === '' || (next === 'hide') === inherited ? null : next === 'hide');
  };

  return (
    <Field label="Show on this breakpoint" htmlFor={id} setHere={setHere} inheritedFrom={inheritedFrom} overrides={overrides}>
      <SegmentedInput id={id} label="Visibility" value={value} muted={!setHere} options={OPTIONS} commit={choose} />
      {!source && <div className="cobalt-field__hint">Shown by default</div>}
    </Field>
  );
}
