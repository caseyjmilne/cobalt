import { beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => {
  window.localStorage.clear();
  vi.resetModules();
});

describe('remembered sections', () => {
  it('survive a page load', async () => {
    const first = await import('./panelStore');
    first.usePanelStore.getState().toggleSection('n_title1|style:spacing');
    expect(JSON.parse(window.localStorage.getItem(first.SECTIONS_STORAGE_KEY)!)).toEqual(['n_title1|style:spacing']);

    vi.resetModules();
    const reloaded = await import('./panelStore');
    expect(reloaded.usePanelStore.getState().toggled.has('n_title1|style:spacing')).toBe(true);
  });

  it('forget the oldest past 500, and ignore broken storage', async () => {
    const { usePanelStore } = await import('./panelStore');
    for (let index = 0; index < 501; index++) usePanelStore.getState().toggleSection(`n_${index}|style:spacing`);
    expect(usePanelStore.getState().toggled.size).toBe(500);
    expect(usePanelStore.getState().toggled.has('n_0|style:spacing')).toBe(false);

    window.localStorage.setItem('cobalt:sections', '{not json');
    vi.resetModules();
    expect((await import('./panelStore')).usePanelStore.getState().toggled.size).toBe(0);
  });
});
