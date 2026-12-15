import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import minimal from '../../../tests/fixtures/documents/minimal.json';
import { useInlineEdit } from '../../canvas/useInlineEdit';
import { useDocumentStore } from '../../document/store';
import type { Document } from '../../document/types';
import { useEditorStore } from '../../editor/editorStore';
import DocumentRenderer from '../../renderer/DocumentRenderer';
import { COMMIT_DELAY } from './useDraft';
import SettingsPanel from './SettingsPanel';

const fixture = () => structuredClone(minimal) as Document;

let container: HTMLDivElement;
let root: Root;

function render(ui: React.ReactNode) {
  act(() => root.render(ui));
}

const $ = <T extends Element = HTMLElement>(selector: string) => container.querySelector<T>(selector)!;
const field = (label: string) =>
  [...container.querySelectorAll<HTMLElement>('.cobalt-field')].find((el) => el.querySelector('.cobalt-field__label')?.textContent === label)!;
const styles = () => useDocumentStore.getState().document.nodes.n_title1.styles;

function type(input: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function choose(select: HTMLSelectElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, value);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

function blur(element: HTMLElement) {
  act(() => {
    element.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  });
}

function click(element: HTMLElement) {
  act(() => element.click());
}

function openStyleTab() {
  click([...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((tab) => tab.textContent === 'Style')!);
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  useDocumentStore.getState().setDocument(fixture());
  useEditorStore.setState({ selectedId: null, hoveredId: null, activeBreakpointId: 'desktop', editing: null });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe('SettingsPanel shell', () => {
  it('asks for a selection, and shows a placeholder for the page root', () => {
    render(<SettingsPanel />);
    expect(container.textContent).toBe('Select an element');

    act(() => useEditorStore.getState().setSelected('root'));
    expect(container.textContent).toContain('Page settings');
  });

  it('shows the icon, name and type label', () => {
    act(() => useEditorStore.getState().setSelected('n_title1'));
    render(<SettingsPanel />);

    expect($('.cobalt-settings__name').textContent).toBe('Title');
    expect($('.cobalt-settings__type').textContent).toBe('Text');
    expect($('.cobalt-settings__icon svg')).not.toBeNull();
  });

  it('disables every control for a locked node', () => {
    const document = fixture();
    document.nodes.n_title1.flags.locked = true;
    useDocumentStore.getState().setDocument(document);
    act(() => useEditorStore.getState().setSelected('n_title1'));
    render(<SettingsPanel />);

    expect($<HTMLFieldSetElement>('fieldset').disabled).toBe(true);
    expect(container.textContent).toContain('Locked');
  });
});

describe('Content tab', () => {
  it('changing tag updates the props and re-renders the canvas element', () => {
    act(() => useEditorStore.getState().setSelected('n_title1'));
    render(
      <>
        <SettingsPanel />
        <div id="canvas">
          <DocumentRenderer />
        </div>
      </>,
    );
    expect($('#canvas [data-pb-id="n_title1"]').tagName).toBe('H1');

    choose(field('HTML tag').querySelector('select')!, 'h2');

    expect(useDocumentStore.getState().document.nodes.n_title1.props.tag).toBe('h2');
    expect($('#canvas [data-pb-id="n_title1"]').tagName).toBe('H2');
    expect(useDocumentStore.getState().isDirty).toBe(true);
  });

  it('shows the text read-only with an edit-on-canvas hint', () => {
    act(() => useEditorStore.getState().setSelected('n_title1'));
    render(<SettingsPanel />);

    const text = field('Text');
    expect(text.querySelector('.cobalt-preview')!.textContent).toBe('Welcome');
    expect(text.querySelector('input, textarea')).toBeNull();
    expect(text.textContent).toContain('on the canvas');
  });
});

describe('Style tab', () => {
  beforeEach(() => {
    act(() => useEditorStore.getState().setSelected('n_title1'));
    render(<SettingsPanel />);
    openStyleTab();
  });

  it('shows the resolved value inherited from Desktop on tablet', () => {
    act(() => useEditorStore.getState().setActiveBreakpoint('tablet'));

    const size = field('Size');
    expect(size.querySelector('input')!.value).toBe('64');
    expect(size.querySelector('input')!.classList.contains('cobalt-input--muted')).toBe(true);
    expect(size.textContent).toContain('Inherited from Desktop');
    expect(size.querySelector('.cobalt-field__dot')).toBeNull();
  });

  it('writes to the active breakpoint only, shows the dot, and reset removes only that key', () => {
    act(() => useEditorStore.getState().setActiveBreakpoint('tablet'));
    const input = field('Size').querySelector('input')!;

    type(input, '48');
    blur(input);

    expect(styles().tablet).toEqual({ fontSize: '48px' });
    expect(styles().base?.fontSize).toBe('64px');
    expect(field('Size').querySelector('.cobalt-field__dot')).not.toBeNull();

    click(field('Size').querySelector<HTMLButtonElement>('.cobalt-field__reset')!);

    expect(styles().tablet).toBeUndefined();
    expect(styles().base?.fontSize).toBe('64px');
    expect(styles().mobile).toEqual({ fontSize: '36px' });
  });

  it('debounces typing into one change', () => {
    vi.useFakeTimers();
    let changes = 0;
    const unsubscribe = useDocumentStore.subscribe((state, previous) => {
      if (state.document !== previous.document) changes++;
    });
    const input = field('Font').querySelector('input')!;

    for (const value of ['I', 'In', 'Int', 'Inter']) type(input, value);
    expect(changes).toBe(0);
    act(() => vi.advanceTimersByTime(COMMIT_DELAY));
    blur(input);

    expect(changes).toBe(1);
    expect(styles().base?.fontFamily).toBe('Inter');
    unsubscribe();
  });

  it('removes the key for empty input instead of writing ""', () => {
    const input = field('Size').querySelector('input')!;
    type(input, '');
    blur(input);

    expect('fontSize' in (styles().base ?? {})).toBe(false);
  });

  it('rejects an unsafe value and shows an error', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const before = useDocumentStore.getState().document;
    const input = field('Color').querySelector<HTMLInputElement>('input:not([type="color"])')!;

    type(input, 'red; background: url(x)');
    blur(input);

    expect(useDocumentStore.getState().document).toBe(before);
    expect(field('Color').textContent).toContain('Not a valid value');
    warn.mockRestore();
  });

  it('links all sides of padding', () => {
    const input = field('Padding').querySelector('input')!;
    type(input, '12');
    blur(input);

    expect(styles().base).toMatchObject({ paddingTop: '12px', paddingRight: '12px', paddingBottom: '12px', paddingLeft: '12px' });
  });

  it('sets the segmented text align', () => {
    click([...field('Align').querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === 'Center')!);
    expect(styles().base?.textAlign).toBe('center');
  });
});

describe('inline text editing', () => {
  function InlineHarness() {
    useInlineEdit(document, 'desktop');
    return <DocumentRenderer />;
  }

  it('commits sanitized content on blur, stripping <script> and block tags', () => {
    render(<InlineHarness />);
    const title = $('[data-pb-id="n_title1"]');

    act(() => useEditorStore.getState().setEditing({ id: 'n_title1', breakpointId: 'desktop' }));
    expect(title.getAttribute('contenteditable')).toBe('true');

    title.innerHTML = 'Hello <strong>you</strong><script>alert(1)</script><div>Second line</div>';
    act(() => {
      title.dispatchEvent(new FocusEvent('blur'));
    });

    expect(useDocumentStore.getState().document.nodes.n_title1.props.content).toBe('Hello <strong>you</strong><br>Second line');
    expect(title.hasAttribute('contenteditable')).toBe(false);
    expect(useEditorStore.getState().editing).toBeNull();
  });

  it('commits on Escape', () => {
    render(<InlineHarness />);
    const title = $('[data-pb-id="n_title1"]');
    act(() => useEditorStore.getState().setEditing({ id: 'n_title1', breakpointId: 'desktop' }));

    title.textContent = 'Changed';
    act(() => {
      title.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      // jsdom does not move focus for blur(); the real browser fires blur here.
      title.dispatchEvent(new FocusEvent('blur'));
    });

    expect(useDocumentStore.getState().document.nodes.n_title1.props.content).toBe('Changed');
  });
});
