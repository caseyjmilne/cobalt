import { useId, useState } from 'react';
import { useDocumentStore } from '../../document/store';
import type { ClassState } from '../../document/classes';
import { resolveStyle, type ResolvedStyle, type StyleTargetId } from '../../document/styles';
import type { NodeId } from '../../document/types';
import { useEditorStore } from '../../editor/editorStore';
import { isResponsiveControl, type ControlDef, type ControlGroup, type ControlOption, type ElementLayout, type ElementPart } from '../../elements/types';
import { resolveLayout, type LayoutSetting } from '../../document/mutations';
import { breakpointIndex, layoutModeAt } from '../../document/responsive';
import { NumberUnitInput, SegmentedInput } from './inputs';
import Select from './Select';
import { splitCssValue } from '../../renderer/generateCss';
import Section from '../Section';
import BreakpointBanner from './BreakpointBanner';
import ClassChipInput from './ClassChipInput';
import Field from './Field';
import { useBaseBreakpoint } from './useBaseBreakpoint';
import { Control, Presets } from './controls';

export default function StyleTab({ nodeId, groups, parts = [], layout = null }: { nodeId: NodeId; groups: ControlGroup[]; parts?: ElementPart[]; layout?: ElementLayout | null }) {
  const activePart = useEditorStore((state) => state.activePart);
  const part = parts.find((candidate) => candidate.name === activePart);
  // Flex child settings only where they apply: inside a flex container (at this breakpoint).
  const breakpointId = useEditorStore((state) => state.activeBreakpointId);
  const inFlex = useDocumentStore((state) => {
    const parentId = state.document.nodes[nodeId]?.parent;
    const parent = parentId ? state.document.nodes[parentId] : undefined;
    return parent !== undefined && layoutModeAt(state.document, parent, Math.max(0, breakpointIndex(state.document, breakpointId))) === 'flex';
  });
  const elementGroups = groups.filter((group) => group.id !== 'flexChild' || inFlex);
  const shown = part ? part.style : elementGroups;

  if (elementGroups.length === 0 && parts.length === 0 && !layout) return <p className="cobalt-settings__empty">No style settings for this element.</p>;

  return (
    <>
      {parts.length > 0 && <PartPicker parts={parts} value={part?.name ?? null} />}
      <ClassChipInput nodeId={nodeId} />
      {part && <p className="cobalt-settings__hint">Classes style the whole element; {part.title} is styled here only.</p>}
      <BreakpointBanner />
      {layout && !part && <LayoutSection nodeId={nodeId} layout={layout} />}
      {shown.length === 0 && <p className="cobalt-settings__empty">No style settings for this {part ? 'part' : 'element'}.</p>}
      {shown.map((group) => (
        // Closed until opened; what is opened is remembered for this element.
        <Section key={group.id} id={`style:${group.id}`} title={group.label} defaultOpen={false} scope={nodeId}>
          <div className="cobalt-fields">
            {group.controls.map((def) => (
              <ShownWhen key={def.key} nodeId={nodeId} def={def}>
                <div className={def.half ? 'cobalt-fields__half' : 'cobalt-fields__full'}>
                  <SharedOnly def={def}>
                    {def.control === 'sides' ? <SidesField nodeId={nodeId} def={def} /> : <StyleField nodeId={nodeId} def={def} />}
                  </SharedOnly>
                </div>
              </ShownWhen>
            ))}
          </div>
        </Section>
      ))}
    </>
  );
}

/** An arrow pointing `deg` degrees clockwise from right. */
const arrow = (deg: number) => (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" style={{ transform: `rotate(${deg}deg)` }}>
    <path d="M2.5 8h10M9 4.5L12.5 8 9 11.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// Text for now: each option can take an `icon` later, as Direction's do.
const LAYOUT_OPTIONS: Partial<Record<LayoutSetting, ControlOption[]>> = {
  justify: [
    {
      value: 'start',
      label: 'Start',
      icon: (
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <line x1="8" y1="21" x2="8" y2="3" />
          <line x1="12" y1="17" x2="12" y2="7" />
          <line x1="16" y1="17" x2="16" y2="7" />
        </svg>
      ),
    },
    {
      value: 'center',
      label: 'Center',
      icon: (
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <line x1="12" y1="21" x2="12" y2="3" />
          <line x1="8" y1="17" x2="8" y2="7" />
          <line x1="16" y1="17" x2="16" y2="7" />
        </svg>
      ),
    },
    {
      value: 'end',
      label: 'End',
      icon: (
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <line x1="16" y1="21" x2="16" y2="3" />
          <line x1="8" y1="17" x2="8" y2="7" />
          <line x1="12" y1="17" x2="12" y2="7" />
        </svg>
      ),
    },
    {
      value: 'between',
      label: 'Between',
      title: 'Space between',
      icon: (
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <line x1="18" y1="21" x2="18" y2="3" />
          <line x1="6" y1="21" x2="6" y2="3" />
          <line x1="9" y1="17" x2="9" y2="7" />
          <line x1="15" y1="17" x2="15" y2="7" />
        </svg>
      ),
    },
    {
      value: 'around',
      label: 'Around',
      title: 'Space around',
      icon: (
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <line x1="18" y1="21" x2="18" y2="3" />
          <line x1="6" y1="21" x2="6" y2="3" />
          <rect x="9" y="7" width="6" height="10" fill="currentColor" stroke="none" />
        </svg>
      ),
    },
    {
      value: 'evenly',
      label: 'Evenly',
      title: 'Space evenly',
      icon: (
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <line x1="18" y1="21" x2="18" y2="3" />
          <line x1="6" y1="21" x2="6" y2="3" />
          <line x1="10" y1="17" x2="10" y2="7" />
          <line x1="14" y1="17" x2="14" y2="7" />
        </svg>
      ),
    },
  ],
  wrap: [
    {
      value: 'nowrap',
      label: 'No wrap',
      title: 'Keep the items on one line',
      icon: (
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m18 8 4 4-4 4" />
          <path d="M2 12h20" />
        </svg>
      ),
    },
    {
      value: 'wrap',
      label: 'Wrap',
      title: 'Wrap onto more lines',
      icon: (
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 4v7a4 4 0 0 1-4 4H4" />
          <path d="m9 10-5 5 5 5" />
        </svg>
      ),
    },
    {
      value: 'wrap-reverse',
      label: 'Reverse',
      title: 'Wrap onto more lines, in reverse',
      icon: (
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m15 10 5 5-5 5" />
          <path d="M4 4v7a4 4 0 0 0 4 4h12" />
        </svg>
      ),
    },
  ],
  align: [
    {
      value: 'start',
      label: 'Start',
      icon: (
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <line x1="3" y1="7" x2="21" y2="7" />
          <line x1="15" y1="8" x2="15" y2="18" />
          <line x1="9" y1="8" x2="9" y2="16" />
        </svg>
      ),
    },
    {
      value: 'center',
      label: 'Center',
      icon: (
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="15" y1="7" x2="15" y2="17" />
          <line x1="9" y1="8" x2="9" y2="16" />
        </svg>
      ),
    },
    {
      value: 'end',
      label: 'End',
      icon: (
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <line x1="3" y1="16" x2="21" y2="16" />
          <line x1="9" y1="5" x2="9" y2="15" />
          <line x1="15" y1="7" x2="15" y2="15" />
        </svg>
      ),
    },
    {
      value: 'stretch',
      label: 'Stretch',
      icon: (
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <line x1="3" y1="18" x2="21" y2="18" />
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="9" y1="8" x2="9" y2="16" />
          <line x1="15" y1="8" x2="15" y2="16" />
        </svg>
      ),
    },
  ],
};

const DIRECTIONS = [
  { value: 'row', label: 'Row', icon: arrow(0) },
  { value: 'column', label: 'Column', icon: arrow(90) },
  { value: 'row-reverse', label: 'Row, reversed', icon: arrow(180) },
  { value: 'column-reverse', label: 'Column, reversed', icon: arrow(270) },
];

/** A Flexbox's direction and gap, per breakpoint (they are the node's own, not its classes'). */
function LayoutSection({ nodeId, layout }: { nodeId: NodeId; layout: ElementLayout }) {
  return (
    <Section id="style:layout" title="Layout" defaultOpen={false} scope={nodeId}>
      {layout.settings.includes('direction') && <LayoutField nodeId={nodeId} setting="direction" label="Direction" />}
      {layout.settings.includes('justify') && <LayoutField nodeId={nodeId} setting="justify" label="Justify content" />}
      {layout.settings.includes('align') && <LayoutField nodeId={nodeId} setting="align" label="Align items" />}
      {layout.settings.includes('gap') && <GapField nodeId={nodeId} />}
      {layout.settings.includes('wrap') && <LayoutField nodeId={nodeId} setting="wrap" label="Wrap" />}
    </Section>
  );
}

function LayoutField({ nodeId, setting, label }: { nodeId: NodeId; setting: LayoutSetting; label: string }) {
  const id = useId();
  const breakpointId = useEditorStore((state) => state.activeBreakpointId);
  const value = useDocumentStore((state) => resolveLayout(state.document, nodeId, breakpointId, setting).value);
  const source = useDocumentStore((state) => resolveLayout(state.document, nodeId, breakpointId, setting).sourceBreakpointId);
  const sourceLabel = useDocumentStore((state) => state.document.breakpoints.find((breakpoint) => breakpoint.id === source)?.label);
  const [invalid, setInvalid] = useState(false);
  const setHere = source === breakpointId;
  const commit = (next: string) => setInvalid(!useDocumentStore.getState().setLayout(nodeId, breakpointId, setting, next === '' ? null : next));

  return (
    <Field label={label} htmlFor={id} setHere={setHere} inheritedFrom={!setHere && source ? sourceLabel : undefined} invalid={invalid} inline={setting === 'direction' || setting === 'align' || setting === 'wrap'}>
      {setting === 'direction' ? (
        <SegmentedInput id={id} label={label} value={value ?? 'row'} commit={commit} muted={!setHere} options={DIRECTIONS} />
      ) : LAYOUT_OPTIONS[setting] ? (
        <SegmentedInput id={id} label={label} value={value ?? ''} commit={commit} muted={!setHere} options={LAYOUT_OPTIONS[setting]!} />
      ) : (
        <NumberUnitInput id={id} label={label} value={value ?? ''} commit={commit} muted={!setHere} units={['px', 'rem', 'em', '%']} />
      )}
    </Field>
  );
}

/**
 * Gap: columns and rows, always shown side by side. Linked, typing in either sets both (as `gap`,
 * clearing the separate ones here); unlinked, each is its own (`columnGap` / `rowGap`, which win
 * over `gap`).
 */
function GapField({ nodeId }: { nodeId: NodeId }) {
  const breakpointId = useEditorStore((state) => state.activeBreakpointId);
  const read = (key: LayoutSetting) => (state: { document: Parameters<typeof resolveLayout>[0] }) => resolveLayout(state.document, nodeId, breakpointId, key);
  const gap = useDocumentStore((state) => read('gap')(state).value);
  const gapSource = useDocumentStore((state) => read('gap')(state).sourceBreakpointId);
  const column = useDocumentStore((state) => read('columnGap')(state).value);
  const columnSource = useDocumentStore((state) => read('columnGap')(state).sourceBreakpointId);
  const row = useDocumentStore((state) => read('rowGap')(state).value);
  const rowSource = useDocumentStore((state) => read('rowGap')(state).sourceBreakpointId);
  const breakpoints = useDocumentStore((state) => state.document.breakpoints);
  const [linked, setLinked] = useState(() => (column ?? gap) === (row ?? gap));
  const [invalid, setInvalid] = useState(false);

  const sources = [gapSource, columnSource, rowSource];
  const setHere = sources.includes(breakpointId);
  const from = setHere ? undefined : sources.find((source) => source !== undefined);
  const inheritedFrom = from ? breakpoints.find((breakpoint) => breakpoint.id === from)?.label : undefined;

  const write = (values: Partial<Record<LayoutSetting, string | null>>) => {
    const store = useDocumentStore.getState();
    setInvalid(!Object.entries(values).every(([key, value]) => store.setLayout(nodeId, breakpointId, key as LayoutSetting, value === '' ? null : value)));
  };
  const units = ['px', 'rem', 'em', '%'];
  const both = (next: string) => write({ gap: next, columnGap: null, rowGap: null });

  return (
    <Field label="Gap" setHere={setHere} inheritedFrom={inheritedFrom} invalid={invalid} action={<LinkButton linked={linked} name="gap" onToggle={() => setLinked(!linked)} />}>
      <div className="cobalt-pairs">
        <div className="cobalt-pairs__item">
          <span className="cobalt-pairs__label">Columns</span>
          <NumberUnitInput prefix="Columns" label="Column gap" value={column ?? gap ?? ''} units={units} muted={columnSource !== breakpointId && gapSource !== breakpointId} commit={(next) => (linked ? both(next) : write({ columnGap: next }))} />
        </div>
        <div className="cobalt-pairs__item">
          <span className="cobalt-pairs__label">Rows</span>
          <NumberUnitInput prefix="Rows" label="Row gap" value={row ?? gap ?? ''} units={units} muted={rowSource !== breakpointId && gapSource !== breakpointId} commit={(next) => (linked ? both(next) : write({ rowGap: next }))} />
        </div>
      </div>
    </Field>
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

/**
 * A control with `when` shows only while another style property has one of those values where it
 * is being edited (this breakpoint and state, from the element or its classes): offsets once the
 * element is positioned.
 */
function ShownWhen({ nodeId, def, children }: { nodeId: NodeId; def: ControlDef; children: React.ReactNode }) {
  const breakpointId = useEditorStore((state) => state.activeBreakpointId);
  const editState = useEditorStore((state) => state.activeState);
  const part = useEditorStore((state) => state.activePart ?? undefined);
  const value = useDocumentStore((state) =>
    def.when ? resolveStyle(state.document, nodeId, breakpointId, def.when.prop, { classes: state.classes, state: editState, part }).value : undefined,
  );
  if (!def.when) return <>{children}</>;
  const expected = Array.isArray(def.when.is) ? def.when.is : [def.when.is];
  return expected.some((candidate) => String(candidate) === value) ? <>{children}</> : null;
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
    <Field label={def.label} htmlFor={id} setHere={setHere} inheritedFrom={inheritedFrom} overrides={overrides} invalid={invalid}>
      <Control id={id} label={def.label} value={value ?? ''} commit={commit} muted={inheritedFrom !== undefined} placeholder={def.placeholder} def={def} />
      <Presets def={def} value={value ?? ''} commit={commit} />
    </Field>
  );
}

const SIDE_LABELS = ['Top', 'Right', 'Bottom', 'Left'];

/** Links (or unlinks) values typed together: an icon on the field's label line. Its tooltip names what a click does. */
function LinkButton({ linked, name, onToggle }: { linked: boolean; name: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      className={`cobalt-link${linked ? ' cobalt-link--on' : ''}`}
      aria-pressed={linked}
      aria-label={`Link ${name}`}
      title={linked ? `Unlink ${name}` : `Link ${name}`}
      onClick={onToggle}
    >
      {linked ? (
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 17H7A5 5 0 0 1 7 7h2" />
          <path d="M15 7h2a5 5 0 1 1 0 10h-2" />
          <line x1="8" x2="16" y1="12" y2="12" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M15 7h2a5 5 0 0 1 0 10h-2m-6 0H7A5 5 0 0 1 7 7h2" />
        </svg>
      )}
    </button>
  );
}

/**
 * Four sides of margin or padding, always shown, two to a row, written as longhands. Linked,
 * typing in any side sets all four. Falls back to the shorthand for display.
 */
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
    // Emptied: the shorthand (e.g. margin: 10px) goes too, so the sides really are cleared.
    const cleared = next === '' && properties.length === sides.length ? [def.key, ...properties] : properties;
    const ok = cleared.every((property) => store.setStyle(nodeId, breakpointId, property, next === '' ? null : next));
    setInvalid(!ok);
  };

  return (
    <Field label={def.label} setHere={setHere} inheritedFrom={inheritedFrom} invalid={invalid} action={<LinkButton linked={linked} name={def.label.toLowerCase()} onToggle={() => setLinked(!linked)} />}>
      <div className="cobalt-pairs">
        {sides.map((side, index) => (
          <div key={side} className="cobalt-pairs__item">
            <span className="cobalt-pairs__label">{SIDE_LABELS[index]}</span>
            <NumberUnitInput
              prefix={SIDE_LABELS[index]}
              label={`${def.label} ${SIDE_LABELS[index].toLowerCase()}`}
              value={values[index]}
              units={def.units ?? ['px']}
              muted={!resolved[index].setHere && !shorthand.setHere}
              commit={(next) => write(linked ? sides : [side], next)}
            />
          </div>
        ))}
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
