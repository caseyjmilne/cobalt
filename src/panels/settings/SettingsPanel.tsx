import { useState } from 'react';
import { useDocumentStore } from '../../document/store';
import { useEditorStore } from '../../editor/editorStore';
import { getElement } from '../../elements/registry';
import Icon, { ElementIcon } from '../icons';
import RenameInput from '../RenameInput';
import AdvancedTab from './AdvancedTab';
import ContentTab from './ContentTab';
import StyleTab from './StyleTab';

type Tab = 'content' | 'style' | 'advanced';

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'content', label: 'General' },
  { id: 'style', label: 'Style' },
  { id: 'advanced', label: 'Advanced' },
];

/** Edits the selected node, driven by the element's control definitions in the registry. */
export default function SettingsPanel() {
  const selectedId = useEditorStore((state) => state.selectedId);
  const node = useDocumentStore((state) => (selectedId ? state.document.nodes[selectedId] : undefined));
  const isRoot = useDocumentStore((state) => state.document.rootId === selectedId);
  const editState = useEditorStore((state) => state.activeState);
  const [tab, setTab] = useState<Tab>('content');
  const [renaming, setRenaming] = useState(false);

  if (!node) return <div className="cobalt-settings cobalt-settings--placeholder">Select an element</div>;
  if (isRoot) return <div className="cobalt-settings cobalt-settings--placeholder">Page settings are coming soon.</div>;

  const element = getElement(node.type);
  if (!element) return <div className="cobalt-settings cobalt-settings--placeholder">Unknown element type “{node.type}”.</div>;

  const locked = node.flags.locked;

  return (
    <div className="cobalt-settings">
      <header className="cobalt-settings__header">
        <span className="cobalt-settings__icon">
          <ElementIcon icon={element.icon} />
        </span>
        {renaming ? (
          <RenameInput key={node.id} id={node.id} initial={node.name ?? ''} onDone={() => setRenaming(false)} />
        ) : (
          <span
            className="cobalt-settings__name"
            title={locked ? undefined : 'Double-click to rename'}
            onDoubleClick={() => !locked && setRenaming(true)}
          >
            {node.name ?? element.label}
          </span>
        )}
        {editState !== 'normal' && (
          <span className={`cobalt-state-badge cobalt-state-badge--${editState}`} title={`Style edits apply to the :${editState} state`}>
            :{editState}
          </span>
        )}
        <span className="cobalt-settings__type">{element.label}</span>
      </header>

      {locked && (
        <p className="cobalt-settings__locked">
          <Icon name="lock" /> Locked: unlock it in the layers panel to edit.
        </p>
      )}

      <div className="cobalt-tabs" role="tablist">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`cobalt-tabs__tab${tab === id ? ' cobalt-tabs__tab--on' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* A disabled fieldset disables every control inside it. key: fresh inputs per node. */}
      <fieldset key={node.id} className="cobalt-settings__body" disabled={locked}>
        {tab === 'content' && <ContentTab nodeId={node.id} controls={element.controls.content} locked={locked} />}
        {tab === 'style' && <StyleTab nodeId={node.id} groups={element.controls.style} parts={element.parts} layout={element.layout} />}
        {tab === 'advanced' && <AdvancedTab nodeId={node.id} />}
      </fieldset>
    </div>
  );
}
