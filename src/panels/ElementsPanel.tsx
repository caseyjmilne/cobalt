import { useDragStore } from '../editor/dragStore';
import { compareByPosition } from '../elements/manifest';
import { patternRegistry } from '../elements/patterns';
import { registry } from '../elements/registry';
import type { DragSource } from '../editor/dragStore';

/** Elements are added by dragging them onto an artboard; the drop target decides where they go. */
export default function ElementsPanel() {
  // By position (element.json), then name: Cobalt's own are 10 apart, so plugins' fit in between.
  const elements = [...registry.values()].filter((element) => element.inserter).sort((a, b) => compareByPosition({ position: a.position, name: a.type }, { position: b.position, name: b.type }));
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
