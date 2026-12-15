import Canvas from './Canvas';
import ElementsPanel from '../panels/ElementsPanel';

export default function Layout() {
  return (
    <div className="cobalt-layout">
      <header className="cobalt-panel cobalt-header" />
      <aside className="cobalt-panel cobalt-left">
        <ElementsPanel />
      </aside>
      <main className="cobalt-main">
        <Canvas />
      </main>
      <aside className="cobalt-panel cobalt-right" />
      <footer className="cobalt-panel cobalt-footer" />
    </div>
  );
}
