import { useId, useState } from 'react';
import { useDocumentStore } from '../../document/store';
import { getElement } from '../../elements/registry';
import type { NodeId } from '../../document/types';
import { sanitizeInlineHtml } from '../../elements/sanitizeInlineHtml';
import type { ControlDef } from '../../elements/types';
import Field from './Field';
import { Control, Presets } from './controls';
import { TextInput } from './inputs';

interface ContentTabProps {
  nodeId: NodeId;
  controls: ControlDef[];
  /** A disabled fieldset disables inputs but not contenteditable, so rich text needs it passed. */
  locked: boolean;
}

export default function ContentTab({ nodeId, controls: allControls, locked }: ContentTabProps) {
  const props = useDocumentStore((state) => state.document.nodes[nodeId]?.props);
  const type = useDocumentStore((state) => state.document.nodes[nodeId]?.type);
  // Controls with a `when` show only while the other prop has the value.
  const merged = { ...getElement(type ?? '')?.defaultProps, ...props };
  const controls = allControls.filter((def) => conditionHolds(def, merged));
  const isRoot = useDocumentStore((state) => state.document.rootId === nodeId);
  const hasLink = Boolean(getElement(type ?? '')?.link);
  if (controls.length === 0 && isRoot) return <p className="cobalt-settings__empty">No content settings for this element.</p>;

  // Content is the same at every breakpoint, and editable from any of them.
  return (
    <section className="cobalt-settings__group">
      {controls.map((def) => (
        <ContentField key={def.key} nodeId={nodeId} def={def} locked={locked} />
      ))}
      {hasLink && <LinkField nodeId={nodeId} />}
      {!isRoot && <IdField nodeId={nodeId} />}
    </section>
  );
}

/** General > Link: where the element (or its text) links to, and whether in a new tab. */
function LinkField({ nodeId }: { nodeId: NodeId }) {
  const id = useId();
  const url = useDocumentStore((state) => state.document.nodes[nodeId]?.link?.url ?? '');
  const newTab = useDocumentStore((state) => Boolean(state.document.nodes[nodeId]?.link?.newTab));
  const [error, setError] = useState<string | null>(null);
  const set = (next: { url: string; newTab: boolean }) => {
    const ok = useDocumentStore.getState().setLink(nodeId, next.url.trim() ? next : null);
    setError(ok ? null : 'Not a valid link here: use a relative, #, http(s), mailto or tel URL, outside other links.');
  };

  return (
    <Field label="Link" htmlFor={id} setHere={url !== ''} invalid={error !== null}>
      <TextInput id={id} label="Link" value={url} placeholder="https://, /page or #anchor" commit={(next) => set({ url: next, newTab })} />
      {url !== '' && (
        <label className="cobalt-check">
          <input type="checkbox" checked={newTab} onChange={(event) => set({ url, newTab: event.target.checked })} />
          Open in new tab
        </label>
      )}
      {error && <div className="cobalt-field__hint">{error}</div>}
    </Field>
  );
}

/** General > ID: the element's HTML id, for #anchor links and scripts. */
function IdField({ nodeId }: { nodeId: NodeId }) {
  const id = useId();
  const value = useDocumentStore((state) => state.document.nodes[nodeId]?.htmlId ?? '');
  const [error, setError] = useState<string | null>(null);
  const commit = (next: string) => {
    const ok = useDocumentStore.getState().setHtmlId(nodeId, next.trim() === '' ? null : next);
    setError(ok ? null : 'Use a letter first, then letters, digits, - or _, not used by another element.');
  };

  return (
    <Field label="ID" htmlFor={id} setHere={value !== ''} invalid={error !== null}>
      <TextInput id={id} label="ID" value={value} placeholder="e.g. pricing" commit={commit} />
      {error ? <div className="cobalt-field__hint">{error}</div> : value && <div className="cobalt-field__hint">Link to it with #{value}</div>}
    </Field>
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
      {richText && !locked && <div className="cobalt-field__hint">Or click the text on the canvas and type there.</div>}
    </Field>
  );
}

/** Whether a control's `when` condition holds for the node's props (merged over the defaults). */
export function conditionHolds(def: ControlDef, props: Record<string, unknown>): boolean {
  if (!def.when) return true;
  const expected = Array.isArray(def.when.is) ? def.when.is : [def.when.is];
  return expected.some((value) => String(value) === String(props[def.when!.prop]));
}
