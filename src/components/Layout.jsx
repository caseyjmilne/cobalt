import Canvas from './Canvas';
import SaveBar from './SaveBar';
import BreakpointSwitcher from './BreakpointSwitcher';
import SettingsPanel from '../panels/settings/SettingsPanel';
import ElementsPanel from '../panels/ElementsPanel';
import LayersAndHistory from '../panels/LayersAndHistory';

export default function Layout() {
  return (
    <div className="cobalt-layout">
      <header className="cobalt-panel cobalt-header">
        <BreakpointSwitcher />
        <SaveBar />
      </header>
      <aside className="cobalt-panel cobalt-left">
        <ElementsPanel />
        <LayersAndHistory />
      </aside>
      <main className="cobalt-main">
        <Canvas />
      </main>
      <aside className="cobalt-panel cobalt-right">
        <SettingsPanel />
      </aside>
      <footer className="cobalt-panel cobalt-footer" />
    </div>
  );
}
