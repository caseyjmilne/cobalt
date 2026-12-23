import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import minimal from '../../../tests/fixtures/documents/minimal.json';
import { insertNode } from '../../document/mutations';
import { useDocumentStore } from '../../document/store';
import type { Document } from '../../document/types';
import { useEditorStore } from '../../editor/editorStore';
import { registerElement } from '../../elements/registry';
import { getControl, registerPluginControls, type ControlProps } from './controls';
import SettingsPanel from './SettingsPanel';

let container: HTMLDivElement;
let root: Root;
const node = () => useDocumentStore.getState().document.nodes.n_link0001;
const labels = () => [...container.querySelectorAll('.cobalt-field__label')].map((label) => label.textContent);
const field = (label: string) => [...container.querySelectorAll<HTMLElement>('.cobalt-field')].find((element) => element.querySelector('.cobalt-field__label')?.textContent === label)!;

beforeAll(() => {
  // A plugin's control and element, as their editor scripts and manifest would add them.
  window.cobaltControls = [
    {
      type: 'acme/stars',
      render: ({ value, commit, label, h }: ControlProps) =>
        h('div', { role: 'radiogroup', 'aria-label': label, className: 'acme-stars' }, [1, 2, 3].map((n) => h('button', { key: n, type: 'button', 'aria-pressed': String(n) === value, onClick: () => commit(String(n)) }, `${n}★`))),
    },
  ];
  registerPluginControls();
  registerElement({
    name: 'acme/link',
    title: 'Link',
    props: {
      kind: { type: 'enum', label: 'Kind', enum: ['text', 'button'], default: 'text' },
      label: { type: 'string', label: 'Label', default: '', placeholder: 'Read more' },
      size: { type: 'enum', label: 'Size', enum: ['sm', 'md', 'lg'], default: 'md', when: { prop: 'kind', is: 'button' }, presets: [{ value: 'sm', label: 'Small' }, { value: 'lg', label: 'Large' }] },
      rating: { type: 'number', label: 'Rating', default: 1, control: 'acme/stars' },
      icon: { type: 'string', label: 'Icon', control: 'acme/missing' },
    },
    styles: 'text',
  });
});

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  let doc = structuredClone(minimal) as Document;
  doc = insertNode(doc, { type: 'acme/link', parentId: 'n_hero01', id: 'n_link0001' }).document;
  useDocumentStore.getState().setDocument(doc);
  useEditorStore.setState({ selectedId: 'n_link0001', activeBreakpointId: 'desktop', activeTarget: 'local', activeState: 'normal' });
  act(() => root.render(<SettingsPanel />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('content controls from the manifest', () => {
  it('shows a field only while its `when` holds', () => {
    expect(labels()).toEqual(['Kind', 'Label', 'Rating', 'Icon', 'ID']);

    act(() => {
      useDocumentStore.getState().updateProps('n_link0001', { kind: 'button' });
    });
    expect(labels()).toEqual(['Kind', 'Label', 'Size', 'Rating', 'Icon', 'ID']);
  });

  it('shows the placeholder', () => {
    expect(field('Label').querySelector('input')!.placeholder).toBe('Read more');
  });

  it('sets a value from a preset', () => {
    act(() => {
      useDocumentStore.getState().updateProps('n_link0001', { kind: 'button' });
    });
    const presets = [...field('Size').querySelectorAll<HTMLButtonElement>('.cobalt-presets__item')];
    expect(presets.map((preset) => preset.textContent)).toEqual(['Small', 'Large']);

    act(() => presets[1].click());
    expect(node().props.size).toBe('lg');
    expect(field('Size').querySelector('.cobalt-presets__item--on')!.textContent).toBe('Large');
  });

  it('renders a plugin control, which commits through the same contract (typed as the prop)', () => {
    const stars = field('Rating').querySelectorAll<HTMLButtonElement>('.acme-stars button');
    expect(stars).toHaveLength(3);

    act(() => stars[2].click());
    expect(node().props.rating).toBe(3);
  });

  it('falls back to a text field for a control that is not available', () => {
    expect(field('Icon').querySelector('input')).not.toBeNull();
    expect(field('Icon').textContent).toContain('The “acme/missing” control is not available');
  });
});

describe('the control registry', () => {
  it('has Cobalt\'s controls and the queued plugin ones; later pushes register directly', () => {
    for (const type of ['text', 'select', 'segmented', 'number+unit', 'color', 'rich-text', 'acme/stars']) expect(getControl(type)).toBeDefined();

    (window.cobaltControls as { push: (...items: unknown[]) => number }).push({ type: 'acme/late', render: () => null });
    expect(getControl('acme/late')).toBeDefined();
  });

  it('refuses plugin controls without a namespace', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    (window.cobaltControls as { push: (...items: unknown[]) => number }).push({ type: 'stars', render: () => null });
    expect(getControl('stars')).toBeUndefined();
    warn.mockRestore();
  });

  it('style controls have presets too', () => {
    act(() => [...container.querySelectorAll<HTMLButtonElement>('[role=tab]')].find((tab) => tab.textContent === 'Style')!.click());
    const radius = field('Radius');
    act(() => [...radius.querySelectorAll<HTMLButtonElement>('.cobalt-presets__item')].find((preset) => preset.textContent === 'Pill')!.click());
    expect(node().styles.base?.borderRadius).toBe('999px');
  });
});
