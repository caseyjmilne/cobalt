import { useEffect } from 'react';
import Layout from './components/Layout.jsx';
import { useEditorShortcuts } from './editor/useEditorShortcuts';
import { useSyncStore } from './editor/syncStore';

export default function App() {
  const loadStatus = useSyncStore((state) => state.loadStatus);
  const loadError = useSyncStore((state) => state.loadError);
  useEditorShortcuts();

  useEffect(() => {
    useSyncStore.getState().load();
  }, []);

  if (loadStatus === 'failed') {
    return <div className="cobalt-boot cobalt-boot--error">Could not load the document: {loadError}</div>;
  }
  if (loadStatus !== 'ready') {
    return <div className="cobalt-boot">Loading…</div>;
  }
  return <Layout />;
}
