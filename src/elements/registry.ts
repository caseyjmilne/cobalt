import { definitionFromManifest, manifestErrors, placeholderRender, type ElementBehaviour, type ElementManifest } from './manifest';
import { templateRender } from './templateElement';
import type { ElementDefinition } from './types';

/**
 * The element types the editor knows: Cobalt's own (elements/* manifests, bundled), then
 * plugins' (manifests from the editor config, renderers from their editor scripts).
 */
const elements = new Map<string, ElementDefinition>();

export const registry: ReadonlyMap<string, ElementDefinition> = elements;

export function getElement(type: string): ElementDefinition | undefined {
  return elements.get(type);
}

/** Registers an element type from its manifest and behaviour. Returns false (with a warning) when invalid or taken. */
export function registerElement(manifest: ElementManifest, behaviour?: Partial<ElementBehaviour>): boolean {
  const errors = manifestErrors(manifest);
  if (errors.length > 0) {
    console.warn(`[cobalt] Element "${manifest?.name}" not registered:\n${errors.join('\n')}`);
    return false;
  }
  if (elements.has(manifest.name)) {
    console.warn(`[cobalt] Element "${manifest.name}" is already registered.`);
    return false;
  }
  // Code wins over the template (e.g. text, typed in place on the canvas); else the template; else a placeholder.
  const render = behaviour?.render ?? (manifest.template ? templateRender(manifest) : placeholderRender(manifest.title));
  elements.set(manifest.name, definitionFromManifest(manifest, { render }));
  return true;
}

/**
 * Cobalt's own elements: every elements/<name>/element.json, bundled (as plain data, no code per
 * element) and registered as a plugin's would be, the page root first. Adding a folder adds one;
 * includes/Elements/ElementTypes.php discovers the same folders.
 */
const builtIns = Object.values(import.meta.glob<ElementManifest>('../../elements/*/element.json', { eager: true, import: 'default' }));
for (const manifest of builtIns.sort((a, b) => Number(b.name === 'root') - Number(a.name === 'root') || a.name.localeCompare(b.name))) {
  registerElement(manifest);
}

/** A plugin's canvas renderer, queued by its editor script: `(window.cobaltElements ||= []).push({ name, render })`. */
export interface QueuedElement {
  name: string;
  render: ElementBehaviour['render'];
}

declare global {
  interface Window {
    cobaltElements?: QueuedElement[] | { push: (...items: QueuedElement[]) => number };
  }
}

/**
 * Registers the plugins' element types: their manifests (from the editor config) with the
 * renderers their editor scripts queued on window.cobaltElements. A manifest without a renderer
 * gets a placeholder on the canvas. Renderers queued later are attached as they come.
 */
export function registerPluginElements(manifests: ElementManifest[] = []): void {
  const queued = Array.isArray(window.cobaltElements) ? window.cobaltElements : [];
  const renders = new Map(queued.filter((item) => item && typeof item.render === 'function').map((item) => [item.name, item.render]));

  for (const manifest of manifests) {
    if (!elements.has(manifest.name)) registerElement(manifest, { render: renders.get(manifest.name) });
  }

  // From now on, a push attaches the renderer to its already registered element.
  window.cobaltElements = {
    push: (...items: QueuedElement[]) => {
      for (const item of items) attachRender(item.name, item.render);
      return items.length;
    },
  };
}

/**
 * Gives a plugin element (registered in PHP, so its manifest is in the editor config) its canvas
 * renderer. Cobalt's own elements keep theirs. Returns false (with a warning) otherwise.
 */
export function attachRender(name: string, render: ElementBehaviour['render']): boolean {
  const element = elements.get(name);
  if (typeof render !== 'function') {
    console.warn(`[cobalt] The renderer of "${name}" must be a function.`);
    return false;
  }
  if (!element || !name.includes('/')) {
    console.warn(`[cobalt] "${name}" is not a plugin element: register its element.json in PHP with cobalt_register_element().`);
    return false;
  }
  elements.set(name, { ...element, render });
  return true;
}
