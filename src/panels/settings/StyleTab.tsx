import { useId, useState } from 'react';
import { useDocumentStore } from '../../document/store';
import { resolveStyle } from '../../document/styles';
import type { NodeId } from '../../document/types';
import { useEditorStore } from '../../editor/editorStore';
import { isResponsiveControl, type ControlDef, type ControlGroup } from '../../elements/types';
import { splitCssValue } from '../../renderer/generateCss';
import Section from '../Section';
import Field from './Field';
import { useBaseBreakpoint } from './useBaseBreakpoint';
import { ColorInput, NumberUnitInput, SegmentedInput, SelectInput, TextInput } from './inputs';

export default function StyleTab({ nodeId, groups }: { nodeId: NodeId; groups: ControlGroup[] }) {
  const active = useEditorStore((state) => state.activeBreakpointId);
  // The breakpoint being edited, unless it is the base (desktop).
  const breakpoint = useDocumentStore((state) => {
    const index = state.document.breakpoints.findIndex((candidate) => candidate.id === active);
    return index > 0 ? state.document.breakpoints[index] : null;
  });

  if (groups.length === 0) return <p className="cobalt-settings__empty">No style settings for this element.</p>;

  return (
    <>
      {breakpoint && (
        <p className="cobalt-settings__breakpoint">
          Editing <strong>{breakpoint.label}</strong> (up to {breakpoint.maxWidth}px). Muted values are inherited; changing one
          overrides it here only.
        </p>
      )}
      {groups.map((group) => (
        <Section key={group.id} id={`style:${group.id}`} title={group.label}>
          {group.controls.map((def) => (
            <SharedOnly key={def.key} def={def}>
              {def.control === 'sides' ? <SidesField nodeId={nodeId} def={def} /> : <StyleField nodeId={nodeId} def={def} />}
            </SharedOnly>
          ))}
        </Section>
      ))}
    </>
  );
}

/** A style control marked `responsive: false` is editable on the base breakpoint only. */
function SharedOnly({ def, children }: { def: ControlDef; children: React.ReactNode }) {
  const { isBase } = useBaseBreakpoint();
  if (isBase || isResponsiveControl(def, 'style')) return <>{children}</>;
  return (
    <fieldset className="cobalt-settings__field-set" disabled>
      {children}
      <div className="cobalt-field__hint">Same on all breakpoints</div>
    </fieldset>
  );
}

/** The active breakpoint, the resolved value of `property` there and where it comes from. */
function useResolved(nodeId: NodeId, property: string) {
  const breakpointId = useEditorStore((state) => state.activeBreakpointId);
  const value = useDocumentStore((state) => resolveStyle(state.document, nodeId, breakpointId, property).value);
  const source = useDocumentStore((state) => resolveStyle(state.document, nodeId, breakpointId, property).sourceBreakpointId);
  const sourceLabel = useDocumentStore((state) => state.document.breakpoints.find((breakpoint) => breakpoint.id === source)?.label);
  // Set at a narrower breakpoint: what it overrides, i.e. what reset goes back to.
  const overrides = useDocumentStore((state) => {
    if (source !== breakpointId) return undefined;
    const { breakpoints } = state.document;
    const wider = breakpoints[breakpoints.findIndex((breakpoint) => breakpoint.id === breakpointId) - 1];
    if (!wider) return undefined;
    const inherited = resolveStyle(state.document, nodeId, wider.id, property);
    const label = breakpoints.find((breakpoint) => breakpoint.id === inherited.sourceBreakpointId)?.label;
    return inherited.value !== undefined && label ? `${label}: ${inherited.value}` : undefined;
  });
  return { breakpointId, value, setHere: source === breakpointId, inheritedFrom: source && source !== breakpointId ? sourceLabel : undefined, overrides };
}

function StyleField({ nodeId, def }: { nodeId: NodeId; def: ControlDef }) {
  const id = useId();
  const { breakpointId, value, setHere, inheritedFrom, overrides } = useResolved(nodeId, def.key);
  const [invalid, setInvalid] = useState(false);

  const commit = (next: string) => {
    setInvalid(!useDocumentStore.getState().setStyle(nodeId, breakpointId, def.key, next === '' ? null : next));
  };
  const input = { id, label: def.label, value: value ?? '', commit, muted: inheritedFrom !== undefined };

  return (
    <Field label={def.label} htmlFor={id} setHere={setHere} onReset={() => commit('')} inheritedFrom={inheritedFrom} overrides={overrides} invalid={invalid}>
      {def.control === 'select' && <SelectInput {...input} options={def.options ?? []} />}
      {def.control === 'segmented' && <SegmentedInput {...input} options={def.options ?? []} />}
      {def.control === 'number+unit' && <NumberUnitInput {...input} units={def.units ?? ['px']} />}
      {def.control === 'color' && <ColorInput {...input} />}
      {def.control === 'text' && <TextInput {...input} />}
    </Field>
  );
}

const SIDE_LABELS = ['Top', 'Right', 'Bottom', 'Left'];

/** Four sides of margin or padding, written as longhands. Falls back to the shorthand for display. */
function SidesField({ nodeId, def }: { nodeId: NodeId; def: ControlDef }) {
  const sides = def.sides!;
  const shorthand = useResolved(nodeId, def.key);
  const resolved = [useResolved(nodeId, sides[0]), useResolved(nodeId, sides[1]), useResolved(nodeId, sides[2]), useResolved(nodeId, sides[3])];
  const shorthandParts = expandSides(shorthand.value);
  const values = resolved.map((side, index) => side.value ?? shorthandParts[index] ?? '');

  const [linked, setLinked] = useState(() => values.every((value) => value === values[0]));
  const [invalid, setInvalid] = useState(false);
  const { breakpointId } = shorthand;
  const setHere = shorthand.setHere || resolved.some((side) => side.setHere);
  const inheritedFrom = setHere ? undefined : (resolved.find((side) => side.inheritedFrom)?.inheritedFrom ?? shorthand.inheritedFrom);

  const write = (properties: string[], next: string) => {
    const store = useDocumentStore.getState();
    const ok = properties.every((property) => store.setStyle(nodeId, breakpointId, property, next === '' ? null : next));
    setInvalid(!ok);
  };

  const reset = () => {
    const store = useDocumentStore.getState();
    [def.key, ...sides].forEach((property) => store.setStyle(nodeId, breakpointId, property, null));
    setInvalid(false);
  };

  return (
    <Field label={def.label} setHere={setHere} onReset={reset} inheritedFrom={inheritedFrom} invalid={invalid}>
      <div className="cobalt-sides">
        {linked ? (
          <NumberUnitInput label={`${def.label} (all sides)`} value={values[0]} units={def.units ?? ['px']} muted={!setHere} commit={(next) => write(sides, next)} />
        ) : (
          sides.map((side, index) => (
            <div key={side} className="cobalt-sides__side">
              <span className="cobalt-sides__label">{SIDE_LABELS[index]}</span>
              <NumberUnitInput label={`${def.label} ${SIDE_LABELS[index].toLowerCase()}`} value={values[index]} units={def.units ?? ['px']} muted={!resolved[index].setHere} commit={(next) => write([side], next)} />
            </div>
          ))
        )}
        <button
          type="button"
          className={`cobalt-sides__link${linked ? ' cobalt-sides__link--on' : ''}`}
          aria-pressed={linked}
          aria-label="Link all sides"
          title={linked ? 'Linked: one value for all sides' : 'Set each side separately'}
          onClick={() => setLinked(!linked)}
        >
          {linked ? '⛓ All sides' : '⛓ Per side'}
        </button>
      </div>
    </Field>
  );
}

/** "10px 20px" → ["10px", "20px", "10px", "20px"] (top, right, bottom, left). */
function expandSides(value: string | undefined): string[] {
  if (!value) return [];
  const [top, right = top, bottom = top, left = right] = splitCssValue(value);
  return [top, right, bottom, left];
}
