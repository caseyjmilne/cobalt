import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './style.css';
import { exposeDevTools } from './editor/devTools';
import { registerPatterns } from './elements/patterns';
import { registerPluginElements } from './elements/registry';
import { registerPluginControls } from './panels/settings/controls';

// Plugins' controls and element types: manifests from the config, code from their editor scripts.
registerPluginControls();
registerPluginElements(window.cobaltConfig?.elements);
registerPatterns(window.cobaltConfig?.patterns);
exposeDevTools();

const el = document.getElementById('cobalt-root');

if (el) {
  createRoot(el).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
