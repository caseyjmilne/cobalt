import { beforeEach, describe, expect, it, vi } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import { useEditorStore } from '../editor/editorStore';
import { classStateFrom } from './classes';
import { useHistoryStore } from './history';
import { insertNode } from './mutations';
import { useDocumentStore } from './store';
import type { Document } from './types';

const store = () => useDocumentStore.getState();
const editor = () => useEditorStore.getState();
const node = (id: string) => store().document.nodes[id];
const classStyles = (id: string) => store().classes.classes[id]?.styles;

/** The minimal fixture plus a second text (n_other1), with classes 41 (.card) and 42 (.big) loaded. */
function setUp(titleClasses: string[] = ['41', '42'], otherClasses: string[] = []) {
  let document = structuredClone(minimal) as Document;
  document = insertNode(document, { type: 'text', parentId: 'n_hero01', id: 'n_other1' }).document;
  document.nodes.n_title1.classes = titleClasses;
  document.nodes.n_other1.classes = otherClasses;
  useEditorStore.setState({ selectedId: null, activeTarget: 'local', activeState: 'normal', activeBreakpointId: 'desktop' });
  store().setDocument(
    document,
    classStateFrom([
      { id: 41, name: 'card', order: 0, styles: {} },
      { id: 42, name: 'big', order: 1, styles: {} },
    ]),
  );
  editor().setSelected('n_title1');
}

describe('class actions', () => {
  beforeEach(() => setUp());

  it('creates a class with a temporary id, at the end, as an undoable step', () => {
    const id = store().createClass('.button');

    expect(id).toMatch(/^tmp_[a-z0-9]+$/);
    expect(store().classes.classes[id!]).toEqual({ id, name: 'button', order: 2, styles: {} });
    expect(store().classes.order).toEqual(['41', '42', id]);
    expect(store().isDirty).toBe(true);
    expect(useHistoryStore.getState().entries.at(-1)?.label).toBe('Create class .button');

    store().undo();
    expect(store().classes.classes[id!]).toBeUndefined();
    expect(store().isDirty).toBe(false);
  });

  it('refuses invalid and taken names', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(store().createClass('Big Card')).toBeNull();
    expect(store().createClass('card')).toBeNull();
    expect(store().renameClass('42', '.card')).toBe(false);
    expect(store().renameClass('42', 'x'.repeat(65))).toBe(false);
    expect(store().isDirty).toBe(false);
    warn.mockRestore();
  });

  it('renames a class', () => {
    expect(store().renameClass('41', '.card-lg')).toBe(true);
    expect(store().classes.classes['41'].name).toBe('card-lg');
    expect(useHistoryStore.getState().entries.at(-1)?.label).toBe('Rename class .card to .card-lg');
  });

  it('deletes a class and takes it off every node, in one step', () => {
    setUp(['41', '42'], ['41']);

    expect(store().deleteClass('41')).toBe(true);
    expect(store().classes.order).toEqual(['42']);
    expect(node('n_title1').classes).toEqual(['42']);
    expect(node('n_other1').classes).toEqual([]);

    store().undo();
    expect(store().classes.order).toEqual(['41', '42']);
    expect(node('n_other1').classes).toEqual(['41']);
  });

  it('sets a class\'s styles, checked like node styles', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(store().setClassStyles('41', { base: { color: 'red' }, states: { hover: { base: { color: 'blue' } } } })).toBe(true);
    expect(classStyles('41')).toEqual({ base: { color: 'red' }, states: { hover: { base: { color: 'blue' } } } });

    expect(store().setClassStyles('41', { base: { position: 'fixed; top: 0' } })).toBe(false);
    expect(store().setClassStyles('41', { base: { notAProperty: '1' } })).toBe(false);
    expect(classStyles('41')).toEqual({ base: { color: 'red' }, states: { hover: { base: { color: 'blue' } } } });
    warn.mockRestore();
  });

  it('assigns only loaded classes, including new ones', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(store().addClass('n_other1', '99')).toBe(false);
    const id = store().createClass('button')!;
    expect(store().addClass('n_other1', id)).toBe(true);
    expect(node('n_other1').classes).toEqual([id]);
    warn.mockRestore();
  });
});

describe('style routing', () => {
  beforeEach(() => setUp());

  it('with a class active, an edit changes only that class\'s styles', () => {
    const before = node('n_title1').styles;
    expect(editor().setActiveTarget('41')).toBe(true);

    expect(store().setStyle('n_title1', 'desktop', 'color', 'red')).toBe(true);
    expect(store().setStyle('n_title1', 'tablet', 'color', 'green')).toBe(true);

    expect(classStyles('41')).toEqual({ base: { color: 'red' }, tablet: { color: 'green' } });
    expect(classStyles('42')).toEqual({});
    expect(node('n_title1').styles).toBe(before);
    expect(useHistoryStore.getState().entries.at(-1)?.label).toBe('Set color on .card (Tablet)');
  });

  it('a hover edit writes to states.hover on the active target', () => {
    editor().setActiveState('hover');
    store().setStyle('n_title1', 'desktop', 'color', 'red');
    expect(node('n_title1').styles.states).toEqual({ hover: { base: { color: 'red' } } });
    expect(node('n_title1').styles.base).toEqual({ fontSize: '64px', lineHeight: '1.1' });

    editor().setActiveTarget('42');
    store().setStyle('n_title1', 'mobile', 'color', 'blue');
    expect(classStyles('42')).toEqual({ states: { hover: { mobile: { color: 'blue' } } } });

    // Removing the last value removes the emptied state and states.
    store().setStyle('n_title1', 'mobile', 'color', null);
    expect(classStyles('42')).toEqual({});
  });

  it('an explicit target overrides the active one', () => {
    editor().setActiveTarget('41');
    store().setStyle('n_title1', 'desktop', 'color', 'red', { target: 'local', state: 'focus' });
    expect(node('n_title1').styles.states).toEqual({ focus: { base: { color: 'red' } } });
    expect(classStyles('41')).toEqual({});
  });

  it('refuses a style the element type does not support on its own styles, not on a class', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // Text supports typography, spacing, background, border and effects, not size.
    expect(store().setStyle('n_title1', 'desktop', 'width', '100px', { target: 'local', state: 'normal' })).toBe(false);
    expect(store().setStyle('n_title1', 'desktop', 'width', '100px', { target: '41', state: 'normal' })).toBe(true);
    expect(classStyles('41')).toEqual({ base: { width: '100px' } });
    warn.mockRestore();
  });

  it('refuses a class the node does not have', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(store().setStyle('n_other1', 'desktop', 'color', 'red', { target: '41', state: 'normal' })).toBe(false);
    expect(classStyles('41')).toEqual({});
    warn.mockRestore();
  });

  it('undo restores a class style edit', () => {
    editor().setActiveTarget('41');
    store().setStyle('n_title1', 'desktop', 'color', 'red');
    store().setStyle('n_title1', 'desktop', 'padding', '8px');
    expect(classStyles('41')).toEqual({ base: { color: 'red', padding: '8px' } });

    store().undo();
    expect(classStyles('41')).toEqual({ base: { color: 'red' } });
    store().undo();
    expect(classStyles('41')).toEqual({});
    expect(store().isDirty).toBe(false);

    store().redo();
    expect(classStyles('41')).toEqual({ base: { color: 'red' } });
  });
});

describe('resolveStyle', () => {
  beforeEach(() => setUp());
  const resolve = (breakpointId = 'desktop', property = 'color') => store().resolveStyle('n_title1', breakpointId, property);

  it('a later class overrides an earlier one, and local overrides both', () => {
    store().setStyle('n_title1', 'desktop', 'color', 'red', { target: '41', state: 'normal' });
    expect(resolve()).toMatchObject({ value: 'red', source: 'class:41' });

    store().setStyle('n_title1', 'desktop', 'color', 'blue', { target: '42', state: 'normal' });
    expect(resolve()).toMatchObject({ value: 'blue', source: 'class:42' });

    store().setStyle('n_title1', 'desktop', 'color', 'green', { target: 'local', state: 'normal' });
    expect(resolve()).toMatchObject({ value: 'green', source: 'local' });

    // The site-wide class order decides between classes, not the node's order.
    store().moveClass('41', null);
    store().setStyle('n_title1', 'desktop', 'color', null, { target: 'local', state: 'normal' });
    expect(resolve()).toMatchObject({ value: 'red', source: 'class:41' });
  });

  it('a value from a wider breakpoint is inherited', () => {
    store().setStyle('n_title1', 'desktop', 'color', 'red', { target: '41', state: 'normal' });
    expect(resolve('mobile')).toMatchObject({ value: 'red', source: 'inherited', sourceTarget: '41', sourceBreakpointId: 'desktop' });
    expect(resolve('tablet', 'fontSize')).toMatchObject({ value: '64px', source: 'inherited', sourceTarget: 'local' });
  });

  it('in a state, the state wins over normal, and the normal value is inherited', () => {
    store().setStyle('n_title1', 'tablet', 'color', 'red', { target: '41', state: 'normal' });
    store().setStyle('n_title1', 'desktop', 'color', 'blue', { target: '41', state: 'hover' });
    editor().setActiveState('hover');

    // Hover set at desktop beats normal set at tablet: state over normal, within the class.
    expect(resolve('tablet')).toMatchObject({ value: 'blue', source: 'inherited', sourceState: 'hover', sourceBreakpointId: 'desktop' });
    expect(resolve('desktop')).toMatchObject({ value: 'blue', source: 'class:41' });

    store().setStyle('n_title1', 'desktop', 'color', null, { target: '41', state: 'hover' });
    expect(resolve('tablet')).toMatchObject({ value: 'red', source: 'inherited', sourceState: 'normal' });
  });

  it('is null when set nowhere', () => {
    expect(resolve('desktop', 'letterSpacing')).toMatchObject({ value: undefined, source: null });
  });
});

describe('active target', () => {
  beforeEach(() => setUp(['41', '42'], ['41']));

  it('is local by default, and only a class of the selected node can be active', () => {
    expect(editor().activeTarget).toBe('local');
    expect(editor().setActiveTarget('99')).toBe(false);
    editor().setSelected('n_other1');
    expect(editor().setActiveTarget('42')).toBe(false);
    expect(editor().activeTarget).toBe('local');
  });

  it('a selection change keeps the active class when the new node has it, else goes back to local', () => {
    editor().setActiveTarget('41');
    editor().setActiveState('hover');

    editor().setSelected('n_other1');
    expect(editor().activeTarget).toBe('41');

    editor().setSelected('n_title1');
    editor().setActiveTarget('42');
    editor().setSelected('n_other1');
    expect(editor().activeTarget).toBe('local');
    expect(editor().activeState).toBe('hover');

    editor().setSelected(null);
    expect(editor().activeTarget).toBe('local');
  });

  it('goes back to local when the active class is removed from the node', () => {
    editor().setActiveTarget('42');
    store().removeClass('n_title1', '42');
    expect(editor().activeTarget).toBe('local');
  });

  it('goes back to local when the active class is deleted', () => {
    editor().setActiveTarget('41');
    store().deleteClass('41');
    expect(editor().activeTarget).toBe('local');
  });

  it('goes back to local when undo takes the class off the node', () => {
    store().removeClass('n_title1', '42');
    store().undo();
    editor().setActiveTarget('42');
    store().redo();
    expect(editor().activeTarget).toBe('local');
  });
});
