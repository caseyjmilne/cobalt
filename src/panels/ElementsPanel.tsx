import { layoutModeOf } from '../document/mutations';
import { useDocumentStore } from '../document/store';
import { useDragStore } from '../editor/dragStore';
import { useEditorStore } from '../editor/editorStore';
import { resolveInsertTarget } from '../editor/insertTarget';
import { registry } from '../elements/registry';

/** Where a new node lands inside a freeform parent. */
const NEW_FRAME_OFFSET = { x: 24, y: 24 };

export default function ElementsPanel() {
  const document = useDocumentStore((state) => state.document);
  const selectedId = useEditorStore((state) => state.selectedId);
  const elements = [...registry.values()].filter((element) => element.type !== 'root');

  const insert = (type: string) => {
    const target = resolveInsertTarget(document, selectedId, type);
    if (!target) return;

    const parent = document.nodes[target.parentId];
    const id = useDocumentStore.getState().insertNode({
      type,
      ...target,
      frame: layoutModeOf(parent) === 'freeform' ? NEW_FRAME_OFFSET : undefined,
    });
    if (id) useEditorStore.getState().setSelected(id);
  };

  return (
    <section className="cobalt-elements">
      <h2 className="cobalt-panel__title">Elements</h2>
      <div className="cobalt-elements__grid">
        {elements.map((element) => (
          <button
            key={element.type}
            type="button"
            className="cobalt-elements__item"
            disabled={!resolveInsertTarget(document, selectedId, element.type)}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              // No text selection or focus while dragging; the click still fires if the pointer does not move.
              event.preventDefault();
              useDragStore.getState().start({ kind: 'insert', type: element.type, label: element.label }, { x: event.clientX, y: event.clientY });
            }}
            onClick={() => {
              if (!useDragStore.getState().suppressClick) insert(element.type);
            }}
          >
            {element.label}
          </button>
        ))}
      </div>
    </section>
  );
}
