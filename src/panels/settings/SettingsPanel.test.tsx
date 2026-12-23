import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import minimal from '../../../tests/fixtures/documents/minimal.json';
import { useInlineEdit } from '../../canvas/useInlineEdit';
import { useDocumentStore } from '../../document/store';
import type { Document } from '../../document/types';
import { useEditorStore } from '../../editor/editorStore';
import { usePanelStore } from '../../editor/panelStore';
import { insertNode } from '../../document/mutations';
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

/** Opens a custom select and clicks the option with this label. */
function choose(button: HTMLElement, optionLabel: string) {
  act(() => button.click());
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((el) => el.textContent === optionLabel)!;
  act(() => option.click());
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
  usePanelStore.setState({ toggled: new Set() });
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

describe('General tab', () => {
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
    expect($('#canvas [data-co-id="n_title1"]').tagName).toBe('H1');

    choose(field('HTML tag').querySelector<HTMLElement>('[aria-haspopup="listbox"]')!, 'h2');

    expect(useDocumentStore.getState().document.nodes.n_title1.props.tag).toBe('h2');
    expect($('#canvas [data-co-id="n_title1"]').tagName).toBe('H2');
    expect(useDocumentStore.getState().isDirty).toBe(true);
  });

  describe('rich text field', () => {
    const richText = () => field('Text').querySelector<HTMLElement>('[role="textbox"]')!;

    function typeRich(html: string) {
      const element = richText();
      act(() => {
        element.focus();
        element.innerHTML = html;
        element.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }

    beforeEach(() => {
      vi.useFakeTimers();
      act(() => useEditorStore.getState().setSelected('n_title1'));
      render(
        <>
          <SettingsPanel />
          <div id="canvas">
            <DocumentRenderer />
          </div>
        </>,
      );
    });

    it('shows the text as editable rich text, not a browser input', () => {
      expect(richText().getAttribute('contenteditable')).toBe('true');
      expect(richText().innerHTML).toBe('Welcome');
      expect(field('Text').querySelector('input, textarea')).toBeNull();
    });

    it('updates the document and the canvas after a pause in typing', () => {
      typeRich('Hello <b>world</b>');
      expect(useDocumentStore.getState().document.nodes.n_title1.props.content).toBe('Welcome');

      act(() => vi.advanceTimersByTime(COMMIT_DELAY));

      expect(useDocumentStore.getState().document.nodes.n_title1.props.content).toBe('Hello <strong>world</strong>');
      expect($('#canvas [data-co-id="n_title1"]').innerHTML).toBe('Hello <strong>world</strong>');
      // The field keeps what is being typed until it loses focus.
      expect(richText().innerHTML).toBe('Hello <b>world</b>');
      blur(richText());
      expect(richText().innerHTML).toBe('Hello <strong>world</strong>');
    });

    it('stores an emptied text as empty, not the default', () => {
      typeRich('');
      blur(richText());
      expect(useDocumentStore.getState().document.nodes.n_title1.props.content).toBe('');
    });

    it('cannot be edited when the node is locked', () => {
      act(() => useDocumentStore.getState().setNodeFlags('n_title1', { locked: true }));
      expect(richText().getAttribute('contenteditable')).toBe('false');
    });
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

    // Emptied: the override goes, and the field inherits again.
    type(input, '');
    blur(input);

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
    const input = field('Shadow').querySelector('input')!;

    for (const value of ['0', '0 1px', '0 1px 2px', '0 1px 2px red']) type(input, value);
    expect(changes).toBe(0);
    act(() => vi.advanceTimersByTime(COMMIT_DELAY));
    blur(input);

    expect(changes).toBe(1);
    expect(styles().base?.boxShadow).toBe('0 1px 2px red');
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

  it('shows the four sides of padding always; linked, typing in one sets all', () => {
    const sides = () => [...field('Padding').querySelectorAll<HTMLInputElement>('input')];
    expect(sides().map((input) => input.getAttribute('aria-label'))).toEqual(['Padding top', 'Padding right', 'Padding bottom', 'Padding left']);
    const link = field('Padding').querySelector<HTMLButtonElement>('.cobalt-field__head .cobalt-link')!;
    expect(link.getAttribute('aria-pressed')).toBe('true');
    expect(link.querySelector('svg')).not.toBeNull();

    type(sides()[2], '12');
    blur(sides()[2]);
    expect(styles().base).toMatchObject({ paddingTop: '12px', paddingRight: '12px', paddingBottom: '12px', paddingLeft: '12px' });

    expect(link.title).toBe('Unlink padding');
    click(link);
    expect(link.title).toBe('Link padding');
    type(sides()[3], '4');
    blur(sides()[3]);
    expect(styles().base).toMatchObject({ paddingTop: '12px', paddingRight: '12px', paddingBottom: '12px', paddingLeft: '4px' });
    expect(sides()).toHaveLength(4);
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
    const title = $('[data-co-id="n_title1"]');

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

  it('updates the document while typing, without resetting the element, and the panel follows', () => {
    vi.useFakeTimers();
    act(() => useEditorStore.getState().setSelected('n_title1'));
    render(
      <>
        <SettingsPanel />
        <InlineHarness />
      </>,
    );
    const title = $('[data-co-id="n_title1"]');
    act(() => useEditorStore.getState().setEditing({ id: 'n_title1', breakpointId: 'desktop' }));

    title.innerHTML = 'Live <i>typing</i>';
    const typed = title.firstChild;
    act(() => {
      title.dispatchEvent(new Event('input', { bubbles: true }));
      vi.advanceTimersByTime(COMMIT_DELAY);
    });

    expect(useDocumentStore.getState().document.nodes.n_title1.props.content).toBe('Live <em>typing</em>');
    expect(field('Text').querySelector('[role="textbox"]')!.innerHTML).toBe('Live <em>typing</em>');
    // Same DOM: the store update did not re-render the element being typed in (caret kept).
    expect(title.firstChild).toBe(typed);
    expect(title.getAttribute('contenteditable')).toBe('true');
  });

  it('commits on Escape', () => {
    render(<InlineHarness />);
    const title = $('[data-co-id="n_title1"]');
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

describe('select controls', () => {
  beforeEach(() => {
    act(() => useEditorStore.getState().setSelected('n_title1'));
    render(<SettingsPanel />);
    openStyleTab();
  });

  it('are custom selects, not native ones', () => {
    expect(container.querySelector('select')).toBeNull();
    expect(field('Weight').querySelector('[aria-haspopup="listbox"]')!.textContent).toBe('—');
  });

  it('pick a value and clear it with —', () => {
    const weight = () => field('Weight').querySelector<HTMLElement>('[aria-haspopup="listbox"]')!;
    choose(weight(), '700 Bold');
    expect(styles().base?.fontWeight).toBe('700');
    expect(weight().textContent).toBe('700 Bold');

    choose(weight(), '—');
    expect('fontWeight' in (styles().base ?? {})).toBe(false);
  });

  it('change the unit of a number', () => {
    choose(field('Size').querySelector<HTMLElement>('[aria-label="Size unit"]')!, 'rem');
    expect(styles().base?.fontSize).toBe('64rem');
  });

  it('work from the keyboard', () => {
    const button = field('Transform').querySelector<HTMLElement>('[aria-haspopup="listbox"]')!;
    act(() => {
      button.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });
    const list = document.querySelector<HTMLElement>('body > [role="listbox"]')!;
    expect(button.getAttribute('aria-expanded')).toBe('true');

    const press = (key: string) =>
      act(() => {
        list.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      });
    press('ArrowDown'); // — → None
    press('ArrowDown'); // → UPPERCASE
    press('Enter');

    expect(styles().base?.textTransform).toBe('uppercase');
    expect(document.querySelector('body > [role="listbox"]')).toBeNull();
  });

  it('close on Escape without changing anything', () => {
    const before = useDocumentStore.getState().document;
    act(() => field('Transform').querySelector<HTMLElement>('[aria-haspopup="listbox"]')!.click());
    act(() => {
      document.querySelector('body > [role="listbox"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(document.querySelector('body > [role="listbox"]')).toBeNull();
    expect(useDocumentStore.getState().document).toBe(before);
  });
});

describe('collapsible style sections', () => {
  const toggle = (title: string) =>
    [...container.querySelectorAll<HTMLButtonElement>('.cobalt-section__toggle')].find((button) => button.textContent === title)!;
  const body = (title: string) => document.getElementById(toggle(title).getAttribute('aria-controls')!)!;

  beforeEach(() => {
    act(() => useEditorStore.getState().setSelected('n_title1'));
    render(<SettingsPanel />);
    openStyleTab();
  });

  it('groups the style controls under titled sections, closed at first', () => {
    expect([...container.querySelectorAll('.cobalt-section__toggle')].map((button) => button.textContent)).toEqual([
      'Spacing',
      'Position',
      'Typography',
      'Background',
      'Border',
      'Effects',
      'Custom CSS',
    ]);
    expect(toggle('Spacing').getAttribute('aria-expanded')).toBe('false');
    expect(body('Spacing').hidden).toBe(true);
    expect(body('Spacing').textContent).toContain('Padding');
  });

  it('opens and closes from the heading', () => {
    click(toggle('Spacing'));
    expect(toggle('Spacing').getAttribute('aria-expanded')).toBe('true');
    expect(body('Spacing').hidden).toBe(false);
    expect(body('Typography').hidden).toBe(true);

    click(toggle('Spacing'));
    expect(body('Spacing').hidden).toBe(true);
  });

  it('remembers the sections opened on each element', () => {
    click(toggle('Spacing'));

    const document = insertNode(useDocumentStore.getState().document, { type: 'box', parentId: 'root', id: 'n_box0001' }).document;
    act(() => useDocumentStore.getState().setDocument(document));
    act(() => useEditorStore.getState().setSelected('n_box0001'));

    // Another element: its own sections, all closed.
    expect([...container.querySelectorAll('.cobalt-section__toggle')].map((button) => button.textContent)).toEqual(['Spacing', 'Size', 'Position', 'Background', 'Border', 'Effects', 'Custom CSS']);
    expect(body('Spacing').hidden).toBe(true);
    click(toggle('Size'));

    // Back to the first: Spacing still open there; and the box keeps Size open.
    act(() => useEditorStore.getState().setSelected('n_title1'));
    expect(body('Spacing').hidden).toBe(false);
    expect(body('Typography').hidden).toBe(true);
    act(() => useEditorStore.getState().setSelected('n_box0001'));
    expect(body('Size').hidden).toBe(false);
    expect(body('Spacing').hidden).toBe(true);
  });
});

describe('breakpoint inheritance', () => {
  const size = () => field('Size').querySelector<HTMLInputElement>('input')!;

  beforeEach(() => {
    act(() => useEditorStore.getState().setSelected('n_title1'));
    render(<SettingsPanel />);
    openStyleTab();
    act(() => useEditorStore.getState().setActiveBreakpoint('tablet'));
  });

  it('says which breakpoint is being edited', () => {
    expect(container.querySelector('.cobalt-settings__breakpoint')!.textContent).toContain('Editing Tablet (up to 1024px)');
    act(() => useEditorStore.getState().setActiveBreakpoint('desktop'));
    expect(container.querySelector('.cobalt-settings__breakpoint')).toBeNull();
  });

  it('shows an inherited value muted, and a changed one bright with a dot and what it overrides', () => {
    expect(field('Size').classList.contains('cobalt-field--inherited')).toBe(true);
    expect(field('Size').textContent).toContain('Inherited from Desktop');

    type(size(), '48');
    blur(size());

    expect(field('Size').classList.contains('cobalt-field--set')).toBe(true);
    expect(field('Size').querySelector('.cobalt-field__dot')).not.toBeNull();
    expect(field('Size').textContent).toContain('Overrides Desktop: 64px');
    expect(styles().tablet).toEqual({ fontSize: '48px' });
  });

  it('goes back to the inherited value when the override is cleared', () => {
    type(size(), '48');
    blur(size());

    type(size(), '');
    blur(size());

    expect(styles().tablet).toBeUndefined();
    expect(size().value).toBe('64');
    expect(field('Size').textContent).toContain('Inherited from Desktop');
  });

  it('on mobile, inherits a tablet override and names it', () => {
    type(size(), '48');
    blur(size());
    act(() => useEditorStore.getState().setActiveBreakpoint('mobile'));

    // minimal.json sets 36px on mobile: it overrides Tablet's 48px.
    expect(size().value).toBe('36');
    expect(field('Size').textContent).toContain('Overrides Tablet: 48px');

    type(size(), '');
    blur(size());
    expect(size().value).toBe('48');
    expect(field('Size').textContent).toContain('Inherited from Tablet');
  });
});

describe('settings that are the same at every breakpoint', () => {
  beforeEach(() => {
    act(() => useEditorStore.getState().setSelected('n_title1'));
    render(<SettingsPanel />);
  });

  const tag = () => field('HTML tag').querySelector<HTMLButtonElement>('[aria-haspopup="listbox"]')!;
  const text = () => field('Text').querySelector<HTMLElement>('[role="textbox"]')!;

  it('are editable on every breakpoint, with no notice, and change them all', () => {
    for (const breakpoint of ['desktop', 'tablet', 'mobile']) {
      act(() => useEditorStore.getState().setActiveBreakpoint(breakpoint));
      expect(tag().matches(':disabled')).toBe(false);
      expect(text().getAttribute('contenteditable')).toBe('true');
      expect(container.textContent).not.toContain('breakpoint');
    }

    act(() => useEditorStore.getState().setActiveBreakpoint('mobile'));
    act(() => useDocumentStore.getState().updateProps('n_title1', { tag: 'h2' }));
    expect(useDocumentStore.getState().document.nodes.n_title1.props.tag).toBe('h2');
    expect(tag().textContent).toContain('h2');
  });

  it('style settings stay editable per breakpoint', () => {
    act(() => useEditorStore.getState().setActiveBreakpoint('tablet'));
    openStyleTab();
    expect(field('Size').querySelector<HTMLInputElement>('input')!.matches(':disabled')).toBe(false);
  });
});

describe('Advanced > Visibility', () => {
  const visibilityField = () => field('Show on this breakpoint');
  const state = () => visibilityField().querySelector('[aria-checked="true"]')!.textContent;
  const pick = (option: 'Show' | 'Hide') =>
    click([...visibilityField().querySelectorAll<HTMLButtonElement>('[role="radio"]')].find((button) => button.textContent === option)!);
  const at = (breakpointId: string) => act(() => useEditorStore.getState().setActiveBreakpoint(breakpointId));
  const visibility = () => useDocumentStore.getState().document.nodes.n_title1.visibility;

  beforeEach(() => {
    act(() => useEditorStore.getState().setSelected('n_title1'));
    render(<SettingsPanel />);
    click([...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((tab) => tab.textContent === 'Advanced')!);
  });

  it('is one Show/Hide for the breakpoint being edited, shown by default', () => {
    expect(container.querySelector('.cobalt-section__toggle')!.textContent).toBe('Visibility');
    expect(container.querySelectorAll('[role="radiogroup"]')).toHaveLength(1);
    expect(state()).toBe('Show');
    expect(visibilityField().textContent).toContain('Shown by default');
  });

  it('saves to the breakpoint being edited, and narrower ones inherit it', () => {
    at('tablet');
    expect(container.querySelector('.cobalt-settings__breakpoint')!.textContent).toContain('Editing Tablet');

    pick('Hide');
    expect(visibility()).toEqual({ tablet: { hidden: true } });
    expect(visibilityField().querySelector('.cobalt-field__dot')).not.toBeNull();
    expect(visibilityField().textContent).toContain('Overrides Desktop: Shown');

    at('mobile');
    expect(state()).toBe('Hide');
    expect(visibilityField().textContent).toContain('Inherited from Tablet');
    expect(visibilityField().querySelector('.cobalt-input--muted')).not.toBeNull();

    at('desktop');
    expect(state()).toBe('Show');
  });

  it('shows only on tablet: hide on desktop, show on tablet, hide on mobile', () => {
    pick('Hide');
    at('tablet');
    expect(state()).toBe('Hide');
    pick('Show');
    at('mobile');
    pick('Hide');

    expect(visibility()).toEqual({ base: { hidden: true }, tablet: { hidden: false }, mobile: { hidden: true } });
  });

  it('choosing the inherited value, or the chosen one again, goes back to inheriting', () => {
    at('tablet');
    pick('Hide');
    pick('Show');
    expect(visibility()).toBeUndefined();

    pick('Hide');
    pick('Hide');
    expect(visibility()).toBeUndefined();
    expect(state()).toBe('Show');
    expect(container.querySelector('.cobalt-field__reset')).toBeNull();
  });
});



describe('position offsets', () => {
  beforeEach(() => {
    act(() => useEditorStore.getState().setSelected('n_title1'));
    render(<SettingsPanel />);
    openStyleTab();
  });

  const offsets = () => ['Top', 'Right', 'Bottom', 'Left'].filter((label) => [...container.querySelectorAll('.cobalt-field__label')].some((element) => element.textContent === label));

  it('show only once the element is positioned, two to a row', () => {
    expect(offsets()).toEqual([]);

    act(() => useDocumentStore.getState().setStyle('n_title1', 'desktop', 'position', 'absolute', { target: 'local', state: 'normal' }));
    expect(offsets()).toEqual(['Top', 'Right', 'Bottom', 'Left']);
    expect(field('Top').closest('.cobalt-fields__half')).not.toBeNull();
    expect(field('Position').closest('.cobalt-fields__full')).not.toBeNull();

    act(() => useDocumentStore.getState().setStyle('n_title1', 'desktop', 'position', 'static', { target: 'local', state: 'normal' }));
    expect(offsets()).toEqual([]);
  });

  it('follow a position set by a class', () => {
    act(() => {
      const classId = useDocumentStore.getState().createClassOn('n_title1', 'pinned')!;
      useDocumentStore.getState().setStyle('n_title1', 'desktop', 'position', 'fixed', { target: classId, state: 'normal' });
    });
    expect(offsets()).toEqual(['Top', 'Right', 'Bottom', 'Left']);
  });
});

describe('position values', () => {
  it('offer nothing (—, inherit) and Static (set) as different choices', () => {
    act(() => useEditorStore.getState().setSelected('n_title1'));
    render(<SettingsPanel />);
    openStyleTab();
    act(() => field('Position').querySelector<HTMLButtonElement>('[aria-haspopup="listbox"]')!.click());
    const options = () => [...document.querySelectorAll<HTMLElement>('.cobalt-select__list [role="option"]')];
    expect(options().map((option) => option.textContent)).toEqual(['—', 'Static', 'Relative', 'Absolute', 'Fixed', 'Sticky']);
    act(() => options().find((option) => option.textContent === 'Static')!.click());
    expect(useDocumentStore.getState().document.nodes.n_title1.styles.base?.position).toBe('static');
  });
});

describe('Flexbox gap', () => {
  beforeEach(() => {
    const document = insertNode(useDocumentStore.getState().document, { type: 'flex', parentId: 'root', id: 'n_flex0001' }).document;
    act(() => useDocumentStore.getState().setDocument(document));
    act(() => useEditorStore.getState().setSelected('n_flex0001'));
    render(<SettingsPanel />);
    openStyleTab();
  });

  const layout = () => useDocumentStore.getState().document.nodes.n_flex0001.layout?.base;
  const link = () => container.querySelector<HTMLButtonElement>('[aria-label="Link gap"]')!;
  const input = (label: string) => container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;

  it('shows columns and rows always; linked, typing in one sets both', () => {
    expect(link().getAttribute('aria-pressed')).toBe('true');
    expect(link().textContent).toBe('');
    expect(link().title).toBe('Unlink gap');
    expect(input('Column gap').value).toBe('16');
    expect(input('Row gap').value).toBe('16');

    type(input('Row gap'), '20');
    blur(input('Row gap'));
    expect(layout()).toMatchObject({ gap: '20px' });
    expect(input('Column gap').value).toBe('20');

    // Unlinked: each on its own.
    click(link());
    type(input('Column gap'), '24');
    blur(input('Column gap'));
    type(input('Row gap'), '8');
    blur(input('Row gap'));
    expect(layout()).toMatchObject({ gap: '20px', columnGap: '24px', rowGap: '8px' });

    // Linked again: one value for both, and the separate ones go.
    click(link());
    type(input('Column gap'), '12');
    blur(input('Column gap'));
    expect(layout()).toMatchObject({ gap: '12px' });
    expect(layout()?.columnGap).toBeUndefined();
    expect(layout()?.rowGap).toBeUndefined();
  });

});

describe('General tab: link and ID', () => {
  beforeEach(() => {
    act(() => useEditorStore.getState().setSelected('n_title1'));
    render(<SettingsPanel />);
  });

  it('sets a link (and opening in a new tab) on an element that has one', () => {
    const url = field('Link').querySelector('input')!;
    type(url, 'https://example.com');
    blur(url);
    expect(useDocumentStore.getState().document.nodes.n_title1.link).toEqual({ url: 'https://example.com' });
    act(() => field('Link').querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
    expect(useDocumentStore.getState().document.nodes.n_title1.link).toEqual({ url: 'https://example.com', newTab: true });

    type(url, 'javascript:alert(1)');
    blur(url);
    expect(field('Link').textContent).toContain('Not a valid link');
  });

  it('sets the ID, refusing one that is taken', () => {
    act(() => useDocumentStore.getState().setHtmlId('n_hero01', 'hero'));
    const input = field('ID').querySelector('input')!;
    type(input, 'hero');
    blur(input);
    expect(useDocumentStore.getState().document.nodes.n_title1.htmlId).toBeUndefined();
    expect(field('ID').textContent).toContain('not used by another element');
    type(input, 'intro');
    blur(input);
    expect(useDocumentStore.getState().document.nodes.n_title1.htmlId).toBe('intro');
    expect(field('ID').textContent).toContain('Link to it with #intro');
  });
});
