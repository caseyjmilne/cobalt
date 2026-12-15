import Canvas from './Canvas.jsx';

export default function Layout() {
  return (
    <div className="cobalt-layout">
      <header className="cobalt-panel cobalt-header" />
      <aside className="cobalt-panel cobalt-left" />
      <main className="cobalt-main">
        <Canvas />
      </main>
      <aside className="cobalt-panel cobalt-right" />
      <footer className="cobalt-panel cobalt-footer" />
    </div>
  );
}
