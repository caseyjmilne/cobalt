import { useDocumentStore } from '../document/store';
import { useEditorStore } from '../editor/editorStore';
import ElementsPanel from './ElementsPanel';
import Icon from './icons';
import SettingsPanel from './settings/SettingsPanel';

/**
 * The left panel: the selected element's settings, or the blocks to add. The blocks show when
 * nothing (or only the page) is selected, or when the + button asks for them; selecting an
 * element goes back to its settings.
 */
export default function LeftPanel() {
  const selectedId = useEditorStore((state) => state.selectedId);
  const addPanelOpen = useEditorStore((state) => state.addPanelOpen);
  const hasElementSelected = useDocumentStore(
    (state) => selectedId !== null && selectedId !== state.document.rootId && state.document.nodes[selectedId] !== undefined,
  );
  const showAdd = addPanelOpen || !hasElementSelected;

  return (
    <div className="cobalt-left-panel">
      <div className="cobalt-left-panel__bar">
        <button
          type="button"
          className={`cobalt-add-button${showAdd ? ' cobalt-add-button--on' : ''}`}
          aria-pressed={showAdd}
          aria-label="Add blocks"
          title={showAdd && hasElementSelected ? 'Back to the settings of the selected element' : 'Add blocks: drag them onto the page'}
          onClick={() => useEditorStore.getState().setAddPanelOpen(!addPanelOpen)}
        >
          <Icon name="plus" />
        </button>
        {showAdd && hasElementSelected && (
          <button type="button" className="cobalt-left-panel__back" onClick={() => useEditorStore.getState().setAddPanelOpen(false)}>
            Settings
          </button>
        )}
      </div>
      <div className="cobalt-left-panel__body">{showAdd ? <ElementsPanel /> : <SettingsPanel />}</div>
    </div>
  );
}
