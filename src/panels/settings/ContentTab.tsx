import { useId } from 'react';
import { useDocumentStore } from '../../document/store';
import { getElement } from '../../elements/registry';
import type { NodeId } from '../../document/types';
import { sanitizeInlineHtml } from '../../elements/sanitizeInlineHtml';
import { isResponsiveControl, type ControlDef } from '../../elements/types';
import Field from './Field';
import { Control, Presets } from './controls';
import { useBaseBreakpoint } from './useBaseBreakpoint';

interface ContentTabProps {
  nodeId: NodeId;
  controls: ControlDef[];
  /** A disabled fieldset disables inputs but not contenteditable, so rich text needs it passed. */
  locked: boolean;
}

export default function ContentTab({ nodeId, controls: allControls, locked }: ContentTabProps) {
  const { isBase, baseLabel, goToBase } = useBaseBreakpoint();
  const props = useDocumentStore((state) => state.document.nodes[nodeId]?.props);
  const type = useDocumentStore((state) => state.document.nodes[nodeId]?.type);
  // Controls with a `when` show only while the other prop has the value.
  const merged = { ...getElement(type ?? '')?.defaultProps, ...props };
  const controls = allControls.filter((def) => conditionHolds(def, merged));
  if (controls.length === 0) return <p className="cobalt-settings__empty">No content settings for this element.</p>;

  // On tablet or mobile, settings that cannot differ per breakpoint are shown, but not editable.
  const shared = !isBase && controls.some((def) => !isResponsiveControl(def, 'content'));

  return (
    <>
      {shared && (
        <div className="cobalt-settings__shared">
          <p>
            Content is the same at every breakpoint: the tag and text are edited on <strong>{baseLabel}</strong> and show everywhere.
          </p>
          <button type="button" className="cobalt-settings__shared-button" onClick={goToBase}>
            Go to {baseLabel}
          </button>
        </div>
      )}
      <section className="cobalt-settings__group">
        {controls.map((def) => {
          const readOnly = !isBase && !isResponsiveControl(def, 'content');
          return (
            <fieldset key={def.key} className="cobalt-settings__field-set" disabled={readOnly}>
              <ContentField nodeId={nodeId} def={def} locked={locked || readOnly} />
              {readOnly && <div className="cobalt-field__hint">Same on all breakpoints</div>}
            </fieldset>
          );
        })}
      </section>
    </>
  );
}

function ContentField({ nodeId, def, locked }: { nodeId: NodeId; def: ControlDef; locked: boolean }) {
  const id = useId();
  const raw = useDocumentStore((state) => state.document.nodes[nodeId]?.props[def.key]);
  const value = raw === undefined || raw === null ? (def.default ?? '') : String(raw);
  const richText = def.control === 'rich-text';
  // Stored as the prop's type: "3" as 3 for a number prop, "true" as true for a boolean one.
  const typed = (next: string) => {
    if (def.valueType === 'number') return Number.isFinite(Number(next)) ? Number(next) : null;
    if (def.valueType === 'boolean') return next === 'true';
    return next;
  };
  // An emptied rich text stays empty ('' is stored); other props go back to their default.
  const commit = (next: string) => useDocumentStore.getState().updateProps(nodeId, { [def.key]: richText ? next : next === '' ? null : typed(next) });

  return (
    <Field label={def.label} htmlFor={id}>
      <Control id={id} label={def.label} value={richText ? sanitizeInlineHtml(value) : value} commit={commit} disabled={locked} placeholder={def.placeholder} def={def} />
      <Presets def={def} value={value} commit={commit} disabled={locked} />
      {richText && !locked && <div className="cobalt-field__hint">Or click the text in the Desktop artboard and type there.</div>}
    </Field>
  );
}

/** Whether a control's `when` condition holds for the node's props (merged over the defaults). */
export function conditionHolds(def: ControlDef, props: Record<string, unknown>): boolean {
  if (!def.when) return true;
  const expected = Array.isArray(def.when.is) ? def.when.is : [def.when.is];
  return expected.some((value) => String(value) === String(props[def.when!.prop]));
}
