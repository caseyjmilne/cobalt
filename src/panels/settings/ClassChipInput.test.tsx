import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import minimal from '../../../tests/fixtures/documents/minimal.json';
import { classStateFrom } from '../../document/classes';
import { useHistoryStore } from '../../document/history';
import { useDocumentStore } from '../../document/store';
import type { Document } from '../../document/types';
import { useEditorStore } from '../../editor/editorStore';
import ClassChipInput from './ClassChipInput';
import SettingsPanel from './SettingsPanel';

let container: HTMLDivElement;
let root: Root;

const store = () => useDocumentStore.getState();
const editor = () => useEditorStore.getState();
const nodeClasses = () => store().document.nodes.n_title1.classes;
const nameOf = (id: string) => store().classes.classes[id]?.name;

const chipElements = () => [...container.querySelectorAll<HTMLElement>('.cobalt-chip:not(.cobalt-chip--rename)')];
const chip = (label: string) => chipElements().find((element) => element.querySelector('.cobalt-chip__label')!.textContent === label)!;
/** Chip labels in order; the active one marked with *, the armed one with !. */
const chips = () =>
  chipElements().map((element) => {
    const label = element.querySelector('.cobalt-chip__label')!.textContent!;
    return `${label}${element.getAttribute('aria-selected') === 'true' ? '*' : ''}${element.classList.contains('cobalt-chip--armed') ? '!' : ''}`;
  });
const input = () => container.querySelector<HTMLInputElement>('.cobalt-classes__input')!;
const options = () => [...container.querySelectorAll('.cobalt-classes__option')].map((option) => option.textContent);
const errorText = () => container.querySelector('.cobalt-classes__error')?.textContent ?? null;

const menu = () => document.querySelector<HTMLElement>('.cobalt-chip-menu');
/** The open menu as text: headings and items, a checked state marked with *. */
const menuText = () =>
  [...menu()!.querySelectorAll('.cobalt-chip-menu__heading, [role^="menuitem"]')].map(
    (element) => `${element.textContent}${element.getAttribute('aria-checked') === 'true' ? '*' : ''}`,
  );
function openMenu(label: string) {
  click(chip(label).querySelector('.cobalt-chip__menu')!);
}
function pick(item: string) {
  click([...menu()!.querySelectorAll('[role^="menuitem"]')].find((element) => element.textContent === item)!);
}
const stateLabel = (label: string) => chip(label).querySelector('.cobalt-chip__state')?.textContent ?? null;

function key(target: Element, key: string, init: KeyboardEventInit = {}) {
  act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
  });
}

function type(value: string) {
  const element = input();
  act(() => {
    element.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function click(target: Element) {
  act(() => {
    target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

function setUp(titleClasses = ['41', '42']) {
  const document = structuredClone(minimal) as Document;
  document.nodes.n_title1.classes = titleClasses;
  document.nodes.n_hero01.classes = ['43'];
  useEditorStore.setState({ selectedId: null, activeTarget: 'local', activeState: 'normal', activeBreakpointId: 'desktop' });
  store().setDocument(
    document,
    classStateFrom([
      { id: 41, name: 'card', order: 0, styles: {} },
      { id: 42, name: 'big', order: 1, styles: {} },
      { id: 43, name: 'button', order: 2, styles: {} },
      { id: 44, name: 'card-grid', order: 3, styles: {} },
    ]),
  );
  editor().setSelected('n_title1');
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  setUp();
  act(() => root.render(<ClassChipInput nodeId="n_title1" />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('chips', () => {
  it('shows Local first, then the element\'s classes in order', () => {
    expect(chips()).toEqual(['Local*', 'card', 'big']);
    expect(chip('Local').draggable).toBe(false);
  });

  it('click makes a chip the active target', () => {
    click(chip('big'));
    expect(editor().activeTarget).toBe('42');
    expect(chips()).toEqual(['Local', 'card', 'big*']);

    click(chip('Local'));
    expect(editor().activeTarget).toBe('local');
  });

  it('Remove in the menu takes the class off this element only', () => {
    openMenu('card');
    pick('Remove');
    expect(nodeClasses()).toEqual(['42']);
    expect(nameOf('41')).toBe('card');
    expect(menu()).toBeNull();
  });

  it('removing the active class goes back to Local', () => {
    click(chip('big'));
    openMenu('big');
    pick('Remove');
    expect(chips()).toEqual(['Local*', 'card']);
  });
});

describe('rename', () => {
  const renameInput = () => container.querySelector<HTMLInputElement>('.cobalt-chip--rename');

  it('double-click renames the class everywhere; Enter saves', () => {
    act(() => chip('card').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    expect(renameInput()!.value).toBe('card');

    act(() => {
      renameInput()!.value = '.card-lg';
    });
    key(renameInput()!, 'Enter');

    expect(renameInput()).toBeNull();
    expect(nameOf('41')).toBe('card-lg');
    expect(chips()).toEqual(['Local*', 'card-lg', 'big']);
    expect(document.activeElement).toBe(chip('card-lg'));
  });

  it('Escape cancels', () => {
    act(() => chip('card').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    act(() => {
      renameInput()!.value = 'other';
    });
    key(renameInput()!, 'Escape');
    expect(renameInput()).toBeNull();
    expect(nameOf('41')).toBe('card');
  });

  it('a taken or invalid name stays open with the reason', () => {
    key(chip('card'), 'F2');
    act(() => {
      renameInput()!.value = 'button';
    });
    key(renameInput()!, 'Enter');
    expect(renameInput()).not.toBeNull();
    expect(errorText()).toBe('There is already a class named “button”.');

    act(() => {
      renameInput()!.value = 'Big Card';
    });
    key(renameInput()!, 'Enter');
    expect(errorText()).toBe('Class names may only use lowercase letters, digits, - and _.');
    expect(nameOf('41')).toBe('card');
  });

  it('the Local chip cannot be renamed', () => {
    act(() => chip('Local').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    key(chip('Local'), 'F2');
    expect(renameInput()).toBeNull();
  });
});

describe('reorder', () => {
  /** Drags `from` over the left or right half of `over` (each chip is 100px wide at 0) and drops. */
  function drag(from: string, over: string, half: 'left' | 'right') {
    for (const element of chipElements()) {
      element.getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, height: 20, right: 100, bottom: 20, x: 0, y: 0, toJSON() {} }) as DOMRect;
    }
    const source = chip(from);
    const target = chip(over);
    act(() => {
      source.dispatchEvent(new Event('dragstart', { bubbles: true }));
    });
    act(() => {
      target.dispatchEvent(new MouseEvent('dragover', { bubbles: true, cancelable: true, clientX: half === 'left' ? 10 : 90 }));
    });
    act(() => {
      target.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    });
  }

  /** The site-wide class order. */
  const globalOrder = () => store().classes.order;

  it('drag and drop moves the class in the site-wide order', () => {
    act(() => setUp(['41', '42', '44']));
    expect(chips()).toEqual(['Local*', 'card', 'big', 'card-grid']);

    drag('card-grid', 'card', 'left');
    expect(globalOrder()).toEqual(['44', '41', '42', '43']);
    expect(chips()).toEqual(['Local*', 'card-grid', 'card', 'big']);
    expect(useHistoryStore.getState().entries.at(-1)?.label).toBe('Reorder class .card-grid');

    drag('card-grid', 'big', 'right');
    expect(globalOrder()).toEqual(['41', '42', '44', '43']);

    drag('card', 'big', 'right');
    expect(globalOrder()).toEqual(['42', '41', '44', '43']);
    expect(chips()).toEqual(['Local*', 'big', 'card', 'card-grid']);
    // The element's own list is untouched: the order is site-wide.
    expect(nodeClasses()).toEqual(['41', '42', '44']);
  });

  it('dropping in place changes nothing', () => {
    const points = useHistoryStore.getState().entries.length;
    drag('card', 'card', 'right');
    drag('card', 'big', 'left');
    expect(globalOrder()).toEqual(['41', '42', '43', '44']);
    expect(useHistoryStore.getState().entries.length).toBe(points);
  });

  it('Alt+arrows move the focused class in the site-wide order', () => {
    key(chip('big'), 'ArrowLeft', { altKey: true });
    expect(globalOrder()).toEqual(['42', '41', '43', '44']);
    expect(chips()).toEqual(['Local*', 'big', 'card']);
    expect(document.activeElement).toBe(chip('big'));

    // Never before Local.
    key(chip('big'), 'ArrowLeft', { altKey: true });
    expect(globalOrder()).toEqual(['42', '41', '43', '44']);

    key(chip('big'), 'ArrowRight', { altKey: true });
    expect(globalOrder()).toEqual(['41', '42', '43', '44']);
  });

  it('shows the classes in the site-wide order, whatever the element lists', () => {
    act(() => setUp(['42', '41']));
    expect(chips()).toEqual(['Local*', 'card', 'big']);
  });
});

describe('the input', () => {
  it('suggests the classes this element does not have, prefix matches first', () => {
    type('card');
    expect(options()).toEqual(['.card-grid']);

    type('t');
    expect(options()).toEqual(['.button', 'Create “.t”']);
  });

  it('Enter on an existing class assigns it and makes it active', () => {
    type('butt');
    key(input(), 'Enter');

    expect(nodeClasses()).toEqual(['41', '42', '43']);
    expect(editor().activeTarget).toBe('43');
    expect(input().value).toBe('');
  });

  it('arrow keys pick a suggestion', () => {
    type('c');
    expect(options()).toEqual(['.card-grid', 'Create “.c”']);
    key(input(), 'ArrowDown');
    expect(input().getAttribute('aria-activedescendant')).toBe(container.querySelectorAll('.cobalt-classes__option')[1].id);
    key(input(), 'ArrowUp');
    key(input(), 'Enter');
    expect(nodeClasses()).toEqual(['41', '42', '44']);
  });

  it('Enter on a new name creates the class, assigns it and makes it active, in one step', () => {
    type('.hero-title');
    key(input(), 'Enter');

    const created = nodeClasses()[2];
    expect(created).toMatch(/^tmp_/);
    expect(nameOf(created)).toBe('hero-title');
    expect(editor().activeTarget).toBe(created);
    expect(chips()).toEqual(['Local', 'card', 'big', 'hero-title*']);
    expect(useHistoryStore.getState().entries.at(-1)?.label).toBe('Add class .hero-title to Title');

    store().undo();
    expect(nodeClasses()).toEqual(['41', '42']);
    expect(nameOf(created)).toBeUndefined();
  });

  it('Enter on a class the element has makes it active', () => {
    type('big');
    key(input(), 'Enter');
    expect(nodeClasses()).toEqual(['41', '42']);
    expect(editor().activeTarget).toBe('42');
  });

  it('an invalid name shows why and adds nothing', () => {
    type('Big Card');
    expect(options()).toEqual([]);
    key(input(), 'Enter');
    expect(errorText()).toBe('Class names may only use lowercase letters, digits, - and _.');
    expect(input().getAttribute('aria-invalid')).toBe('true');
    expect(nodeClasses()).toEqual(['41', '42']);
  });

  it('Escape closes the list and clears the input', () => {
    type('car');
    key(input(), 'Escape');
    expect(input().value).toBe('');
    expect(options()).toEqual([]);
  });

  it('Backspace in the empty input selects the last class, and again removes it', () => {
    act(() => input().focus());
    key(input(), 'Backspace');
    expect(chips()).toEqual(['Local*', 'card', 'big!']);
    expect(nodeClasses()).toEqual(['41', '42']);

    key(input(), 'Backspace');
    expect(nodeClasses()).toEqual(['41']);
    expect(chips()).toEqual(['Local*', 'card']);

    // Typing in between starts over.
    key(input(), 'Backspace');
    type('x');
    type('');
    key(input(), 'Backspace');
    expect(nodeClasses()).toEqual(['41']);
    expect(chips()).toEqual(['Local*', 'card!']);
  });
});

describe('keyboard', () => {
  it('arrow keys move between the chips and the input, Enter activates', () => {
    act(() => chip('Local').focus());
    key(chip('Local'), 'ArrowRight');
    expect(document.activeElement).toBe(chip('card'));
    key(chip('card'), 'ArrowRight');
    key(chip('big'), 'ArrowRight');
    expect(document.activeElement).toBe(input());

    key(input(), 'ArrowLeft');
    expect(document.activeElement).toBe(chip('big'));
    key(chip('big'), 'Home');
    expect(document.activeElement).toBe(chip('Local'));
    key(chip('Local'), 'End');
    key(chip('big'), 'Enter');
    expect(editor().activeTarget).toBe('42');
  });

  it('only one chip is in the tab order', () => {
    expect(chipElements().map((element) => element.tabIndex)).toEqual([0, -1, -1]);
    act(() => chip('big').focus());
    expect(chipElements().map((element) => element.tabIndex)).toEqual([-1, -1, 0]);
  });

  it('Delete removes the focused class and focuses the one before', () => {
    act(() => chip('big').focus());
    key(chip('big'), 'Delete');
    expect(nodeClasses()).toEqual(['41']);
    expect(document.activeElement).toBe(chip('card'));
  });
});

describe('the chip menu', () => {
  it('has Class (Rename, Duplicate, Remove) first, then States', () => {
    openMenu('card');
    expect(menuText()).toEqual(['Class', 'Rename', 'Duplicate', 'Remove', 'States', 'Normal', 'Hover', 'Focus', 'Active']);
    expect(document.activeElement?.textContent).toBe('Rename');
  });

  it('on Local has States only', () => {
    openMenu('Local');
    expect(menuText()).toEqual(['States', 'Normal*', 'Hover', 'Focus', 'Active']);
  });

  it('a state picked under a class activates that class in that state, shown next to its name', () => {
    openMenu('big');
    pick('Hover');

    expect(editor().activeTarget).toBe('42');
    expect(editor().activeState).toBe('hover');
    expect(chips()).toEqual(['Local', 'card', 'big*']);
    expect(stateLabel('big')).toBe('hover');
    expect(stateLabel('card')).toBeNull();
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(chip('big'));

    // Edits now go to states.hover of that class.
    store().setStyle('n_title1', 'desktop', 'color', 'red');
    expect(store().classes.classes['42'].styles).toEqual({ states: { hover: { base: { color: 'red' } } } });

    // The menu checks the state of the active chip only.
    openMenu('big');
    expect(menuText().slice(-4)).toEqual(['Normal', 'Hover*', 'Focus', 'Active']);
    pick('Normal');
    expect(stateLabel('big')).toBeNull();
  });

  it('a state picked under Local edits the element\'s own styles in that state', () => {
    openMenu('Local');
    pick('Focus');
    expect(editor().activeTarget).toBe('local');
    expect(stateLabel('Local')).toBe('focus');
  });

  it('Rename opens the inline rename', () => {
    openMenu('card');
    pick('Rename');
    const rename = container.querySelector<HTMLInputElement>('.cobalt-chip--rename')!;
    expect(rename.value).toBe('card');
    act(() => {
      rename.value = 'panel';
    });
    key(rename, 'Enter');
    expect(nameOf('41')).toBe('panel');
  });

  it('Duplicate copies the class right after it, active, in one step', () => {
    store().setClassStyles('41', { base: { padding: '24px' } });
    openMenu('card');
    pick('Duplicate');

    const copy = nodeClasses()[1];
    expect(nodeClasses()).toEqual(['41', copy, '42']);
    expect(store().classes.classes[copy]).toMatchObject({ name: 'card-copy', styles: { base: { padding: '24px' } } });
    expect(chips()).toEqual(['Local', 'card', 'card-copy*', 'big']);
    expect(useHistoryStore.getState().entries.at(-1)?.label).toBe('Duplicate class .card on Title');

    openMenu('card');
    pick('Duplicate');
    expect(nameOf(nodeClasses()[1])).toBe('card-copy-2');
  });

  it('opens from the keyboard and right-click; arrows move, Escape closes back to the chip', () => {
    act(() => chip('card').focus());
    key(chip('card'), 'F10', { shiftKey: true });
    expect(menu()).not.toBeNull();

    key(document.activeElement!, 'ArrowDown');
    expect(document.activeElement?.textContent).toBe('Duplicate');
    key(document.activeElement!, 'End');
    expect(document.activeElement?.textContent).toBe('Active');
    key(document.activeElement!, 'ArrowDown');
    expect(document.activeElement?.textContent).toBe('Rename');

    key(document.activeElement!, 'Escape');
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(chip('card'));

    act(() => chip('big').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
    expect(menu()).not.toBeNull();
  });

  it('closes on a click elsewhere', () => {
    openMenu('card');
    act(() => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    });
    expect(menu()).toBeNull();
  });

  it('the panel shows a badge for the state', () => {
    act(() => root.render(<SettingsPanel />));
    act(() => [...container.querySelectorAll<HTMLButtonElement>('[role=tab]')].find((tab) => tab.textContent === 'Style')!.click());
    expect(container.querySelector('.cobalt-state-badge')).toBeNull();
    expect(container.querySelector('.cobalt-classes [aria-haspopup="listbox"]')).toBeNull();

    openMenu('card');
    pick('Hover');
    expect(container.querySelector('.cobalt-state-badge')!.textContent).toBe(':hover');
  });
});

describe('locked', () => {
  it('a locked element\'s classes cannot be changed', () => {
    act(() => {
      store().setNodeFlags('n_title1', { locked: true });
    });
    expect(input().disabled).toBe(true);
    expect(chip('card').querySelector('.cobalt-chip__menu')).toBeNull();
    click(chip('card'));
    key(chip('card'), 'Delete');
    expect(nodeClasses()).toEqual(['41', '42']);
    expect(editor().activeTarget).toBe('local');
  });
});
