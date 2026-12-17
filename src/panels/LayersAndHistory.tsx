import { useState } from 'react';
import HistoryPanel from './history/HistoryPanel';
import LayersPanel from './layers/LayersPanel';

type Tab = 'layers' | 'history';

/** The left sidebar's lower half: the layer tree, or the undo history. */
export default function LayersAndHistory() {
  const [tab, setTab] = useState<Tab>('layers');

  return (
    <div className="cobalt-left-tabs">
      <div className="cobalt-tabs cobalt-tabs--left" role="tablist">
        {(['layers', 'history'] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`cobalt-tabs__tab${tab === id ? ' cobalt-tabs__tab--on' : ''}`}
            onClick={() => setTab(id)}
          >
            {id === 'layers' ? 'Layers' : 'History'}
          </button>
        ))}
      </div>
      {tab === 'layers' ? <LayersPanel /> : <HistoryPanel />}
    </div>
  );
}
