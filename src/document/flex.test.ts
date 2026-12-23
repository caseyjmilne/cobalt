import { beforeEach, describe, expect, it } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import { dropInFlow } from '../canvas/dropTarget';
import { getElement } from '../elements/registry';
import { generateCss } from '../renderer/generateCss';
import { insertNode, resolveLayout, setLayout } from './mutations';
import { useDocumentStore } from './store';
import type { Document } from './types';
import { validateDocument } from './validate';

const withFlex = () => insertNode(structuredClone(minimal) as Document, { type: 'flex', parentId: 'root', id: 'n_flex0001' }).document;

describe('Flexbox', () => {
  it('is a container that starts as a row with a gap', () => {
    expect(getElement('flex')).toMatchObject({ label: 'Flexbox', position: 15, allowedChildren: null, layout: { mode: 'flex', settings: ['direction', 'justify', 'align', 'gap', 'columnGap', 'rowGap', 'wrap'] } });
    const document = withFlex();
    expect(document.nodes.n_flex0001.layout).toEqual({ base: { mode: 'flex', direction: 'row', gap: '16px' } });
    expect(validateDocument(document)).toEqual([]);
  });

  it('sets direction and gap per breakpoint: a row on desktop, a column on mobile', () => {
    let document = setLayout(withFlex(), 'n_flex0001', 'mobile', 'direction', 'column');
    document = setLayout(document, 'n_flex0001', 'tablet', 'gap', '8px');
    expect(document.nodes.n_flex0001.layout).toEqual({ base: { mode: 'flex', direction: 'row', gap: '16px' }, tablet: { gap: '8px' }, mobile: { direction: 'column' } });
    expect(resolveLayout(document, 'n_flex0001', 'mobile', 'gap')).toEqual({ value: '8px', sourceBreakpointId: 'tablet' });

    const css = generateCss(document);
    expect(css).toContain('.co-n_flex0001.co-n_flex0001 {\n  display: flex;');
    expect(css).toMatch(/@media \(max-width: 767px\) \{[\s\S]*flex-direction: column;/);

    // Removing the override inherits again, and the emptied breakpoint goes.
    expect(setLayout(document, 'n_flex0001', 'mobile', 'direction', null).nodes.n_flex0001.layout?.mobile).toBeUndefined();
  });

  it('justifies and aligns its children, per breakpoint', () => {
    let document = setLayout(withFlex(), 'n_flex0001', 'desktop', 'justify', 'between');
    document = setLayout(document, 'n_flex0001', 'desktop', 'align', 'center');
    document = setLayout(document, 'n_flex0001', 'mobile', 'justify', 'start');
    expect(document.nodes.n_flex0001.layout).toEqual({ base: { mode: 'flex', direction: 'row', gap: '16px', justify: 'between', align: 'center' }, mobile: { justify: 'start' } });
    const css = generateCss(document);
    expect(css).toContain('align-items: center;');
    expect(css).toMatch(/justify-content: space-between;[\s\S]*@media \(max-width: 767px\) \{[\s\S]*justify-content: flex-start;/);
    expect(() => setLayout(document, 'n_flex0001', 'desktop', 'justify', 'space-between')).toThrow('not a flex justify value');
    expect(() => setLayout(document, 'n_flex0001', 'desktop', 'align', 'middle')).toThrow('not a flex align value');
  });

  it('has separate column and row gaps, which win over gap', () => {
    let document = setLayout(withFlex(), 'n_flex0001', 'desktop', 'columnGap', '24px');
    document = setLayout(document, 'n_flex0001', 'mobile', 'rowGap', '8px');
    const css = generateCss(document);
    expect(css).toContain('gap: 16px;\n  column-gap: 24px;');
    expect(css).toMatch(/@media \(max-width: 767px\) \{[\s\S]*row-gap: 8px;/);
    expect(() => setLayout(document, 'n_flex0001', 'desktop', 'rowGap', '1px; color: red')).toThrow('Unsafe value for "rowGap"');
  });

  it('wraps, per breakpoint; true (older documents) is wrap', () => {
    let document = setLayout(withFlex(), 'n_flex0001', 'mobile', 'wrap', 'wrap');
    document = setLayout(document, 'n_flex0001', 'desktop', 'wrap', 'nowrap');
    const css = generateCss(document);
    expect(css).toContain('flex-wrap: nowrap;');
    expect(css).toMatch(/@media \(max-width: 767px\) \{[\s\S]*flex-wrap: wrap;/);
    expect(() => setLayout(document, 'n_flex0001', 'desktop', 'wrap', 'yes')).toThrow('not a flex wrap value');

    const older = withFlex();
    older.nodes.n_flex0001.layout!.base = { ...older.nodes.n_flex0001.layout!.base, wrap: true };
    expect(generateCss(older)).toContain('flex-wrap: wrap;');
    expect(resolveLayout(older, 'n_flex0001', 'desktop', 'wrap').value).toBe('wrap');
  });

  it('refuses other settings, bad values and elements without a layout', () => {
    expect(() => setLayout(withFlex(), 'n_flex0001', 'desktop', 'direction', 'diagonal')).toThrow('not a flex direction');
    expect(() => setLayout(withFlex(), 'n_flex0001', 'desktop', 'gap', '1px; color: red')).toThrow('Unsafe');
    expect(() => setLayout(withFlex(), 'n_flex0001', 'desktop', 'mode' as never, 'grid')).toThrow('no layout setting');
    expect(() => setLayout(withFlex(), 'n_hero01', 'desktop', 'gap', '4px')).toThrow('no layout setting');
  });

  it('is edited through the store with an undo step per change', () => {
    useDocumentStore.getState().setDocument(withFlex());
    expect(useDocumentStore.getState().setLayout('n_flex0001', 'mobile', 'direction', 'column')).toBe(true);
    expect(useDocumentStore.getState().setLayout('n_flex0001', 'mobile', 'direction', 'sideways')).toBe(false);
    useDocumentStore.getState().undo();
    expect(useDocumentStore.getState().document.nodes.n_flex0001.layout?.mobile).toBeUndefined();
  });

  it('lets its children grow, shrink and align themselves, on the element, on a class, or in a state', () => {
    const document = insertNode(withFlex(), { type: 'text', parentId: 'n_flex0001', id: 'n_child001' }).document;
    useDocumentStore.getState().setDocument(document);
    const store = () => useDocumentStore.getState();
    expect(getElement('text')!.styleProperties).toEqual(expect.arrayContaining(['flexGrow', 'flexShrink', 'flexBasis', 'alignSelf', 'order']));
    expect(store().setStyle('n_child001', 'desktop', 'flexGrow', '1')).toBe(true);
    expect(store().setStyle('n_child001', 'mobile', 'flexBasis', '100%')).toBe(true);
    expect(store().setStyle('n_child001', 'desktop', 'alignSelf', 'center', { target: 'local', state: 'hover' })).toBe(true);

    const classId = store().createClassOn('n_child001', 'grow')!;
    expect(store().setStyle('n_child001', 'desktop', 'order', '2', { target: classId, state: 'normal' })).toBe(true);

    const css = generateCss(store().document, {}, { classes: [{ id: classId, name: 'grow', styles: store().classes.classes[classId].styles }] });
    expect(css).toContain('.grow {\n  order: 2;');
    expect(css).toContain('.co-n_child001.co-n_child001 {\n  flex-grow: 1;');
    expect(css).toContain('.co-n_child001:hover {\n  align-self: center;');
    expect(css).toMatch(/@media \(max-width: 767px\) \{[\s\S]*flex-basis: 100%;/);
  });

  it('drops among the children as they are shown, reversed directions too', () => {
    const container = { x: 0, y: 0, width: 300, height: 100 };
    // Children a, b, c in document order; reversed, they show as c, b, a from the left.
    const shown = { a: { x: 200, y: 0, width: 100, height: 100 }, b: { x: 100, y: 0, width: 100, height: 100 }, c: { x: 0, y: 0, width: 100, height: 100 } };
    const point = { x: 120, y: 50 }; // between c and b as shown: before b in the reversed row, i.e. after b in the document.
    expect(dropInFlow([shown.a, shown.b, shown.c], container, point, { mode: 'flex', direction: 'row-reverse' }).index).toBe(2);
    const forward = [{ x: 0, y: 0, width: 100, height: 100 }, { x: 100, y: 0, width: 100, height: 100 }, { x: 200, y: 0, width: 100, height: 100 }];
    expect(dropInFlow(forward, container, point, { mode: 'flex', direction: 'row' }).index).toBe(1);
  });
});
