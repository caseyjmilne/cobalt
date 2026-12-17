import { useDocumentStore } from '../../document/store';
import { resolveVisibility } from '../../document/responsive';
import type { Breakpoint, NodeId } from '../../document/types';
import Section from '../Section';
import Field from './Field';
import { SegmentedInput } from './inputs';

const OPTIONS = [
  { value: 'show', label: 'Show' },
  { value: 'hide', label: 'Hide' },
];

/** Settings that are neither content nor style. For now: visibility per breakpoint. */
export default function AdvancedTab({ nodeId }: { nodeId: NodeId }) {
  const breakpoints = useDocumentStore((state) => state.document.breakpoints);

  return (
    <Section id="advanced:visibility" title="Visibility">
      <p className="cobalt-settings__note">
        Hide this element at some screen sizes. Each breakpoint follows the wider one until you change it here.
      </p>
      {breakpoints.map((breakpoint, index) => (
        <VisibilityField key={breakpoint.id} nodeId={nodeId} breakpoint={breakpoint} isBase={index === 0} />
      ))}
    </Section>
  );
}

function VisibilityField({ nodeId, breakpoint, isBase }: { nodeId: NodeId; breakpoint: Breakpoint; isBase: boolean }) {
  const hidden = useDocumentStore((state) => {
    const node = state.document.nodes[nodeId];
    return node ? resolveVisibility(state.document, node, breakpoint.id).hidden : false;
  });
  const source = useDocumentStore((state) => {
    const node = state.document.nodes[nodeId];
    return node ? resolveVisibility(state.document, node, breakpoint.id).sourceBreakpointId : undefined;
  });
  const sourceLabel = useDocumentStore((state) => state.document.breakpoints.find((candidate) => candidate.id === source)?.label);

  const setHere = source === breakpoint.id;
  const inheritedFrom = source && !setHere ? sourceLabel : undefined;
  const label = `${breakpoint.label}${breakpoint.maxWidth ? ` (up to ${breakpoint.maxWidth}px)` : ''}`;
  const set = (value: boolean | null) => useDocumentStore.getState().setVisibility(nodeId, breakpoint.id, value);

  return (
    <Field label={label} setHere={setHere} onReset={() => set(null)} inheritedFrom={inheritedFrom}>
      <SegmentedInput label={`Visibility on ${breakpoint.label}`} value={hidden ? 'hide' : 'show'} muted={!setHere} options={OPTIONS} commit={(value) => set(value === 'hide')} />
      {!setHere && !inheritedFrom && isBase && <div className="cobalt-field__hint">Shown by default</div>}
    </Field>
  );
}
