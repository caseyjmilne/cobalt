import { afterEach, describe, expect, it, vi } from 'vitest';
import { installApi } from './api';
import { registerPatterns } from './elements/patterns';
import { getElement, registerPluginElements } from './elements/registry';
import { getControl } from './panels/settings/controls';

afterEach(() => {
  delete window.cobalt;
  delete window.cobaltOnReady;
});

describe('window.cobalt', () => {
  it('runs the callbacks queued before the editor, then later ones at once', () => {
    registerPluginElements([{ name: 'acme/countdown', title: 'Countdown', props: {} }]);
    const render = () => null;
    const early = vi.fn((cobalt) => cobalt.elements.register('acme/countdown', { render }));
    window.cobaltOnReady = [early];

    const api = installApi();
    expect(early).toHaveBeenCalledWith(api);
    expect(window.cobalt).toBe(api);
    expect(getElement('acme/countdown')!.render).toBe(render);

    const late = vi.fn();
    window.cobaltOnReady!.push(late);
    expect(late).toHaveBeenCalledWith(api);
  });

  it('keeps going when a callback throws', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const after = vi.fn();
    window.cobaltOnReady = [() => { throw new Error('boom'); }, after];
    installApi();
    expect(after).toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it('registers namespaced controls and canvas code for plugin elements only', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const api = installApi();
    expect(api.controls.register('acme/stars', () => null)).toBe(true);
    expect(getControl('acme/stars')).toBeDefined();
    expect(api.controls.has('acme/stars')).toBe(true);
    expect(api.controls.register('stars', () => null)).toBe(false);
    expect(api.elements.register('text', { render: () => null })).toBe(false);
    expect(api.elements.register('acme/unknown', { render: () => null })).toBe(false);
    warn.mockRestore();
  });

  it('describes element types and patterns', () => {
    registerPatterns([{ name: 'acme/hero', title: 'Hero', content: { type: 'box' } }]);
    const api = installApi();
    expect(api.elements.get('text')).toEqual({ name: 'text', title: 'Text', category: 'basic', parts: [] });
    expect(api.elements.list().map((element) => element.name)).toContain('box');
    expect(api.elements.list().map((element) => element.name)).not.toContain('root');
    expect(api.patterns.list()).toEqual([{ name: 'acme/hero', title: 'Hero', category: 'patterns' }]);
    expect(Object.isFrozen(api)).toBe(true);
  });
});
