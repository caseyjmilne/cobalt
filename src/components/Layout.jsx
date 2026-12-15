import Canvas from './Canvas';
import SaveBar from './SaveBar';
import ElementsPanel from '../panels/ElementsPanel';
import LayersPanel from '../panels/layers/LayersPanel';

export default function Layout() {
  return (
    <div className="cobalt-layout">
      <header className="cobalt-panel cobalt-header">
        <SaveBar />
      </header>
      <aside className="cobalt-panel cobalt-left">
        <ElementsPanel />
        <LayersPanel />
      </aside>
      <main className="cobalt-main">
        <Canvas />
      </main>
      <aside className="cobalt-panel cobalt-right" />
      <footer className="cobalt-panel cobalt-footer" />
    </div>
  );
}
