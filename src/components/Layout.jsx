import Canvas from './Canvas';
import SaveBar from './SaveBar';
import LeftPanel from '../panels/LeftPanel';
import LayersPanel from '../panels/layers/LayersPanel';
import HistoryPanel from '../panels/history/HistoryPanel';
import Icon from '../panels/icons';
import { pageConfig } from '../api/config';

export default function Layout() {
  const page = pageConfig();
  return (
    <div className="cobalt-layout">
      <header className="cobalt-panel cobalt-header">
        <div className="cobalt-header__brand">
          {page?.backUrl && (
            <a className="cobalt-header__exit" href={page.backUrl} title="Exit Cobalt" aria-label="Exit Cobalt">
              <Icon name="close" />
            </a>
          )}
          <span className="cobalt-logo">COBALT</span>
          {page?.title && <span className="cobalt-header__title">{page.title}</span>}
        </div>
        <SaveBar />
      </header>
      <aside className="cobalt-panel cobalt-left">
        <LeftPanel />
      </aside>
      <main className="cobalt-main">
        <Canvas />
      </main>
      <aside className="cobalt-panel cobalt-right">
        <LayersPanel />
        <HistoryPanel />
      </aside>
      <footer className="cobalt-panel cobalt-footer" />
    </div>
  );
}
