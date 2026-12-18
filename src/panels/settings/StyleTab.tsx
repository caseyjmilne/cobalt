import { useId, useState } from 'react';
import { useDocumentStore } from '../../document/store';
import type { ClassState } from '../../document/classes';
import { resolveStyle, type ResolvedStyle, type StyleTargetId } from '../../document/styles';
import type { NodeId } from '../../document/types';
import { useEditorStore } from '../../editor/editorStore';
import { isResponsiveControl, type ControlDef, type ControlGroup, type ElementPart } from '../../elements/types';
import Select from './Select';
import { splitCssValue } from '../../renderer/generateCss';
import Section from '../Section';
import BreakpointBanner from './BreakpointBanner';
import ClassChipInput from './ClassChipInput';
import Field from './Field';
import { useBaseBreakpoint } from './useBaseBreakpoint';
import { Control, Presets } from './controls';
import { NumberUnitInput } from './inputs';

export default function StyleTab({ nodeId, groups, parts = [] }: { nodeId: NodeId; groups: ControlGroup[]; parts?: ElementPart[] }) {
  const activePart = useEditorStore((state) => state.activePart);
  const part = parts.find((candidate) => candidate.name === activePart);
  const shown = part ? part.style : groups;

  if (groups.length === 0 && parts.length === 0) return <p className="cobalt-settings__empty">No style settings for this element.</p>;

  return (
    <>
      {parts.length > 0 && <PartPicker parts={parts} value={part?.name ?? null} />}
      <ClassChipInput nodeId={nodeId} />
      {part && <p className="cobalt-settings__hint">Classes style the whole element; {part.title} is styled here only.</p>}
      <BreakpointBanner />
      {shown.length === 0 && <p className="cobalt-settings__empty">No style settings for this {part ? 'part' : 'element'}.</p>}
      {shown.map((group) => (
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

const ELEMENT = '__element';

/** Which part of the element style edits go to: the element itself, or one of its parts. */
function PartPicker({ parts, value }: { parts: ElementPart[]; value: string | null }) {
  const id = useId();
  return (
    <div className="cobalt-part-picker">
      <label className="cobalt-part-picker__label" htmlFor={id}>
        Styling
      </label>
      <Select
        id={id}
        label="Styling"
        value={value ?? ELEMENT}
        clearable={false}
        options={[{ value: ELEMENT, label: 'Whole element' }, ...parts.map((part) => ({ value: part.name, label: part.title }))]}
        onChange={(next) => useEditorStore.getState().setActivePart(next === ELEMENT ? null : next)}
      />
    </div>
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

/**
 * Where a resolved value comes from, relative to what is being edited: the class (or Local) when
 * it is another target, then the breakpoint and the state when they differ. "" when it is the
 * edited cell itself.
 */
function sourceLabel(resolved: ResolvedStyle, edited: { target: StyleTargetId; breakpointId: string; state: string }, classes: ClassState, breakpoints: Array<{ id: string; label: string }>): string {
  const parts: string[] = [];
  if (resolved.sourceTarget !== edited.target) {
    parts.push(resolved.sourceTarget === 'local' ? 'Local' : `.${classes.classes[resolved.sourceTarget ?? '']?.name ?? resolved.sourceTarget}`);
  }
  if (resolved.sourceBreakpointId !== edited.breakpointId) {
    parts.push(breakpoints.find((breakpoint) => breakpoint.id === resolved.sourceBreakpointId)?.label ?? String(resolved.sourceBreakpointId));
  }
  if (resolved.sourceState !== edited.state) parts.push(resolved.sourceState === 'normal' ? 'Normal' : `:${resolved.sourceState}`);
  return parts.join(' · ');
}

/**
 * The active breakpoint, the value of `property` that applies there (over the node's classes and
 * its own styles, in the active state) and where it comes from. "Set here" means set on the active
 * target (Local or a class) at this breakpoint and state: what edits and reset change.
 */
function useResolved(nodeId: NodeId, property: string) {
  const breakpointId = useEditorStore((state) => state.activeBreakpointId);
  const target = useEditorStore((state) => state.activeTarget);
  const editState = useEditorStore((state) => state.activeState);
  const part = useEditorStore((state) => state.activePart ?? undefined);
  const edited = { target, breakpointId, state: editState };
  const resolveHere = (state: { document: Parameters<typeof resolveStyle>[0]; classes: ClassState }, skipEdited = false) =>
    resolveStyle(state.document, nodeId, breakpointId, property, { classes: state.classes, state: editState, part, ...(skipEdited && { skip: edited }) });

  const value = useDocumentStore((state) => resolveHere(state).value);
  const from = useDocumentStore((state) => {
    const resolved = resolveHere(state);
    return resolved.value === undefined ? undefined : sourceLabel(resolved, edited, state.classes, state.document.breakpoints);
  });
  // Set here: what it overrides, i.e. what reset goes back to.
  const overrides = useDocumentStore((state) => {
    if (from !== '') return undefined;
    const fallback = resolveHere(state, true);
    if (fallback.value === undefined) return undefined;
    const label = sourceLabel(fallback, edited, state.classes, state.document.breakpoints);
    return label ? `${label}: ${fallback.value}` : fallback.value;
  });
  return { breakpointId, value, setHere: from === '', inheritedFrom: from || undefined, overrides };
}

function StyleField({ nodeId, def }: { nodeId: NodeId; def: ControlDef }) {
  const id = useId();
  const { breakpointId, value, setHere, inheritedFrom, overrides } = useResolved(nodeId, def.key);
  const [invalid, setInvalid] = useState(false);

  const commit = (next: string) => {
    setInvalid(!useDocumentStore.getState().setStyle(nodeId, breakpointId, def.key, next === '' ? null : next));
  };
  return (
    <Field label={def.label} htmlFor={id} setHere={setHere} onReset={() => commit('')} inheritedFrom={inheritedFrom} overrides={overrides} invalid={invalid}>
      <Control id={id} label={def.label} value={value ?? ''} commit={commit} muted={inheritedFrom !== undefined} placeholder={def.placeholder} def={def} />
      <Presets def={def} value={value ?? ''} commit={commit} />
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
