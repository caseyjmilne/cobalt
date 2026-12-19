import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { registerElement } from '../elements/registry';
import ElementsPanel from './ElementsPanel';

describe('Elements panel order', () => {
  it('follows element.json position (Cobalt\'s own 10 apart), then those without one by name', () => {
    registerElement({ name: 'acme/zeta', title: 'Zeta', props: {} });
    registerElement({ name: 'acme/between', title: 'Between', props: {}, position: 15 });
    registerElement({ name: 'acme/alpha', title: 'Alpha', props: {} });
    registerElement({ name: 'acme/first', title: 'First', props: {}, position: 5 });

    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => root.render(<ElementsPanel />));
    expect([...container.querySelectorAll('.cobalt-elements__item')].map((item) => item.textContent)).toEqual(['First', 'Box', 'Between', 'Flexbox', 'Text', 'Alpha', 'Zeta']);
    act(() => root.unmount());
  });
});
