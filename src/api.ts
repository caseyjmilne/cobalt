import { createElement, type ComponentType } from 'react';
import { patternRegistry } from './elements/patterns';
import { attachRender, registry } from './elements/registry';
import type { ElementRenderProps } from './elements/types';
import { getControl, registerPluginControl, type ControlProps } from './panels/settings/controls';

/** Bumped when the API changes in a way plugins must know about. */
export const API_VERSION = 1;

/** What a plugin can learn about an element type. */
export interface PublicElement {
  name: string;
  title: string;
  category: string;
  /** Its parts (element.json parts), by name. */
  parts: string[];
}

/**
 * The editor's public JavaScript API, as `window.cobalt` and as the argument of the callbacks
 * plugins queue on `window.cobaltOnReady`:
 *
 *     (window.cobaltOnReady = window.cobaltOnReady || []).push((cobalt) => {
 *       cobalt.controls.register('acme/size-toggle', ({ value, commit, h }) => h(…));
 *       cobalt.elements.register('acme/countdown', { render: ({ props, attributes, h }) => h('div', attributes, …) });
 *     });
 *
 * Element types and patterns are registered in PHP (element.json, pattern.json); here an element
 * only gets canvas code, when its template is not enough. See docs/extending.md.
 */
export interface CobaltApi {
  version: number;
  /** React's createElement, so plugins render without bundling React. */
  h: typeof createElement;
  elements: {
    /** Gives a plugin element (registered in PHP) its canvas renderer. Returns false (with a warning) when refused. */
    register: (name: string, behaviour: { render: ComponentType<ElementRenderProps> }) => boolean;
    get: (name: string) => PublicElement | undefined;
    list: () => PublicElement[];
  };
  controls: {
    /** Adds a control type (vendor/name) for element.json props' "control". Returns false (with a warning) when refused. */
    register: (type: string, render: ComponentType<ControlProps>) => boolean;
    has: (type: string) => boolean;
  };
  patterns: {
    list: () => Array<{ name: string; title: string; category: string }>;
  };
}

type ReadyCallback = (cobalt: CobaltApi) => void;

declare global {
  interface Window {
    cobalt?: CobaltApi;
    cobaltOnReady?: ReadyCallback[] | { push: (...callbacks: ReadyCallback[]) => number };
  }
}

function publicElement(name: string): PublicElement | undefined {
  const element = registry.get(name);
  return element && { name: element.type, title: element.label, category: element.category, parts: element.parts.map((part) => part.name) };
}

export function createApi(): CobaltApi {
  return Object.freeze({
    version: API_VERSION,
    h: createElement,
    elements: Object.freeze({
      register: (name: string, behaviour: { render: ComponentType<ElementRenderProps> }) => attachRender(name, behaviour?.render),
      get: publicElement,
      list: () => [...registry.keys()].filter((name) => registry.get(name)!.inserter || name.includes('/')).map((name) => publicElement(name)!),
    }),
    controls: Object.freeze({
      register: (type: string, render: ComponentType<ControlProps>) => registerPluginControl({ type, render }),
      has: (type: string) => getControl(type) !== undefined,
    }),
    patterns: Object.freeze({
      list: () => [...patternRegistry.values()].map((pattern) => ({ name: pattern.name, title: pattern.title, category: pattern.category ?? 'patterns' })),
    }),
  });
}

/**
 * Puts the API on window.cobalt and runs the callbacks plugins queued on window.cobaltOnReady
 * (their scripts run before the editor's, which is a module); later pushes run at once. A
 * callback that throws is reported and does not stop the others.
 */
export function installApi(): CobaltApi {
  const api = createApi();
  const run = (callback: ReadyCallback) => {
    if (typeof callback !== 'function') return;
    try {
      callback(api);
    } catch (error) {
      console.error('[cobalt] A cobaltOnReady callback failed:', error);
    }
  };
  const queued = Array.isArray(window.cobaltOnReady) ? window.cobaltOnReady : [];
  window.cobalt = api;
  window.cobaltOnReady = {
    push: (...callbacks: ReadyCallback[]) => {
      callbacks.forEach(run);
      return callbacks.length;
    },
  };
  queued.forEach(run);
  return api;
}
