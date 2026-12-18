import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './style.css';
import { exposeDevTools } from './editor/devTools';
import { registerPluginElements } from './elements/registry';

// Plugins' element types: manifests from the config, renderers from their editor scripts.
registerPluginElements(window.cobaltConfig?.elements);
exposeDevTools();

const el = document.getElementById('cobalt-root');

if (el) {
  createRoot(el).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
