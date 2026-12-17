import { useId } from 'react';
import { useDocumentStore } from '../../document/store';
import type { NodeId } from '../../document/types';
import { sanitizeInlineHtml } from '../../elements/sanitizeInlineHtml';
import type { ControlDef } from '../../elements/types';
import Field from './Field';
import { SelectInput, TextInput } from './inputs';
import RichTextInput from './RichTextInput';

interface ContentTabProps {
  nodeId: NodeId;
  controls: ControlDef[];
  /** A disabled fieldset disables inputs but not contenteditable, so rich text needs it passed. */
  locked: boolean;
}

export default function ContentTab({ nodeId, controls, locked }: ContentTabProps) {
  if (controls.length === 0) return <p className="cobalt-settings__empty">No content settings for this element.</p>;
  return (
    <section className="cobalt-settings__group">
      {controls.map((def) => (
        <ContentField key={def.key} nodeId={nodeId} def={def} locked={locked} />
      ))}
    </section>
  );
}

function ContentField({ nodeId, def, locked }: { nodeId: NodeId; def: ControlDef; locked: boolean }) {
  const id = useId();
  const raw = useDocumentStore((state) => state.document.nodes[nodeId]?.props[def.key]);
  const value = typeof raw === 'string' ? raw : (def.default ?? '');
  const commit = (next: string) => useDocumentStore.getState().updateProps(nodeId, { [def.key]: next === '' ? null : next });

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
        <div className="cobalt-field__hint">Or click the text on the canvas and type there.</div>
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
