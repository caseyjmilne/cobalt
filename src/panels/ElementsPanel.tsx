import { useDragStore } from '../editor/dragStore';
import { patternRegistry } from '../elements/patterns';
import { registry } from '../elements/registry';
import type { DragSource } from '../editor/dragStore';

/** Elements are added by dragging them onto an artboard; the drop target decides where they go. */
export default function ElementsPanel() {
  const elements = [...registry.values()].filter((element) => element.inserter);
  const patterns = [...patternRegistry.values()];

  return (
    <section className="cobalt-elements">
      <h2 className="cobalt-panel__title">Elements</h2>
      <div className="cobalt-elements__grid">
        {elements.map((element) => (
          <InsertButton key={element.type} source={{ kind: 'insert', type: element.type, label: element.label }} />
        ))}
      </div>
      {patterns.length > 0 && (
        <>
          <h2 className="cobalt-panel__title">Patterns</h2>
          <div className="cobalt-elements__grid">
            {patterns.map((pattern) => (
              <InsertButton key={pattern.name} source={{ kind: 'insert', type: pattern.content.type, label: pattern.title, pattern: pattern.name }} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function InsertButton({ source }: { source: Extract<DragSource, { kind: 'insert' }> }) {
  return (
    <button
      type="button"
      className="cobalt-elements__item"
      title={`Drag ${source.label} onto the page`}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        // No text selection or focus while dragging.
        event.preventDefault();
        useDragStore.getState().start(source, { x: event.clientX, y: event.clientY });
      }}
    >
      {source.label}
    </button>
  );
}
