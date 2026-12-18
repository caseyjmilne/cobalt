import { useId } from 'react';
import { useDocumentStore } from '../../document/store';
import type { NodeId } from '../../document/types';
import { sanitizeInlineHtml } from '../../elements/sanitizeInlineHtml';
import { isResponsiveControl, type ControlDef } from '../../elements/types';
import Field from './Field';
import { SelectInput, TextInput } from './inputs';
import RichTextInput from './RichTextInput';
import { useBaseBreakpoint } from './useBaseBreakpoint';

interface ContentTabProps {
  nodeId: NodeId;
  controls: ControlDef[];
  /** A disabled fieldset disables inputs but not contenteditable, so rich text needs it passed. */
  locked: boolean;
}

export default function ContentTab({ nodeId, controls, locked }: ContentTabProps) {
  const { isBase, baseLabel, goToBase } = useBaseBreakpoint();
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
  const value = typeof raw === 'string' ? raw : (def.default ?? '');
  // Stored as the prop's type: "3" as 3 for a number prop, "true" as true for a boolean one.
  const typed = (next: string) => {
    if (def.valueType === 'number') return Number.isFinite(Number(next)) ? Number(next) : null;
    if (def.valueType === 'boolean') return next === 'true';
    return next;
  };
  const commit = (next: string) => useDocumentStore.getState().updateProps(nodeId, { [def.key]: next === '' ? null : typed(next) });

  if (def.control === 'rich-text') {
    return (
      <Field label={def.label} htmlFor={id}>
        <RichTextInput
          id={id}
          label={def.label}
          disabled={locked}
          value={sanitizeInlineHtml(value)}
          // An emptied text stays empty: '' is stored, not the default.
          commit={(html) => useDocumentStore.getState().updateProps(nodeId, { [def.key]: html })}
        />
        {!locked && <div className="cobalt-field__hint">Or click the text in the Desktop artboard and type there.</div>}
      </Field>
    );
  }

  return (
    <Field label={def.label} htmlFor={id}>
      {def.control === 'select' && <SelectInput id={id} label={def.label} value={value} commit={commit} options={def.options ?? []} />}
      {def.control === 'text' && <TextInput id={id} label={def.label} value={value} commit={commit} />}
    </Field>
  );
}
