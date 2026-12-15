import { useId } from 'react';
import { useDocumentStore } from '../../document/store';
import type { NodeId } from '../../document/types';
import { sanitizeInlineHtml } from '../../elements/sanitizeInlineHtml';
import type { ControlDef } from '../../elements/types';
import Field from './Field';
import { SelectInput, TextInput } from './inputs';

export default function ContentTab({ nodeId, controls }: { nodeId: NodeId; controls: ControlDef[] }) {
  if (controls.length === 0) return <p className="cobalt-settings__empty">No content settings for this element.</p>;
  return (
    <section className="cobalt-settings__group">
      {controls.map((def) => (
        <ContentField key={def.key} nodeId={nodeId} def={def} />
      ))}
    </section>
  );
}

function ContentField({ nodeId, def }: { nodeId: NodeId; def: ControlDef }) {
  const id = useId();
  const raw = useDocumentStore((state) => state.document.nodes[nodeId]?.props[def.key]);
  const value = typeof raw === 'string' ? raw : (def.default ?? '');
  const commit = (next: string) => useDocumentStore.getState().updateProps(nodeId, { [def.key]: next === '' ? null : next });

  if (def.control === 'canvas-text') {
    return (
      <Field label={def.label}>
        <div className="cobalt-preview" dangerouslySetInnerHTML={{ __html: sanitizeInlineHtml(value) }} />
        <div className="cobalt-field__hint">Double-click the text on the canvas to edit it.</div>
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
