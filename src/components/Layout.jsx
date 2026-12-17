import Canvas from './Canvas';
import SaveBar from './SaveBar';
import BreakpointSwitcher from './BreakpointSwitcher';
import SettingsPanel from '../panels/settings/SettingsPanel';
import ElementsPanel from '../panels/ElementsPanel';
import LayersPanel from '../panels/layers/LayersPanel';
import HistoryPanel from '../panels/history/HistoryPanel';

export default function Layout() {
  return (
    <div className="cobalt-layout">
      <header className="cobalt-panel cobalt-header">
        <BreakpointSwitcher />
        <SaveBar />
      </header>
      <aside className="cobalt-panel cobalt-left">
        <ElementsPanel />
        <LayersPanel />
      </aside>
      <main className="cobalt-main">
        <Canvas />
      </main>
      <aside className="cobalt-panel cobalt-right">
        <div className="cobalt-right__settings">
          <SettingsPanel />
        </div>
        <HistoryPanel />
      </aside>
      <footer className="cobalt-panel cobalt-footer" />
    </div>
  );
}
