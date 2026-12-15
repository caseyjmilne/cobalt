import { useDragStore } from '../editor/dragStore';
import { registry } from '../elements/registry';

/** Elements are added by dragging them onto an artboard; the drop target decides where they go. */
export default function ElementsPanel() {
  const elements = [...registry.values()].filter((element) => element.type !== 'root');

  return (
    <section className="cobalt-elements">
      <h2 className="cobalt-panel__title">Elements</h2>
      <div className="cobalt-elements__grid">
        {elements.map((element) => (
          <button
            key={element.type}
            type="button"
            className="cobalt-elements__item"
            title={`Drag ${element.label} onto the page`}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              // No text selection or focus while dragging.
              event.preventDefault();
              useDragStore.getState().start({ kind: 'insert', type: element.type, label: element.label }, { x: event.clientX, y: event.clientY });
            }}
          >
            {element.label}
          </button>
        ))}
      </div>
    </section>
  );
}
