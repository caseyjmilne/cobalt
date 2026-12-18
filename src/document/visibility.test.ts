import { beforeEach, describe, expect, it, vi } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import { generateCss } from '../renderer/generateCss';
import { MutationError, setVisibility } from './mutations';
import { hiddenAt, resolveVisibility } from './responsive';
import { useDocumentStore } from './store';
import type { Document } from './types';
import { validateDocument } from './validate';

const fixture = () => structuredClone(minimal) as Document;

describe('setVisibility', () => {
  it('stores a breakpoint setting and removes it again', () => {
    let document = setVisibility(fixture(), 'n_title1', 'desktop', true);
    document = setVisibility(document, 'n_title1', 'tablet', false);
    expect(document.nodes.n_title1.visibility).toEqual({ base: { hidden: true }, tablet: { hidden: false } });
    expect(validateDocument(document)).toEqual([]);

    document = setVisibility(document, 'n_title1', 'tablet', null);
    document = setVisibility(document, 'n_title1', 'desktop', null);
    expect('visibility' in document.nodes.n_title1).toBe(false);
  });

  it('cannot hide the page, or use an unknown breakpoint', () => {
    expect(() => setVisibility(fixture(), 'root', 'desktop', true)).toThrow(MutationError);
    expect(() => setVisibility(fixture(), 'n_title1', 'wide', true)).toThrow(MutationError);
  });

  it('is checked by the validator', () => {
    const document = fixture();
    document.nodes.n_title1.visibility = { wide: { hidden: true } };
    expect(validateDocument(document).map((error) => error.path)).toEqual(['nodes.n_title1.visibility.wide']);
  });
});

describe('visibility cascade', () => {
  it('"show only on tablet": hidden on desktop, shown on tablet, hidden on mobile', () => {
    let document = setVisibility(fixture(), 'n_title1', 'desktop', true);
    document = setVisibility(document, 'n_title1', 'tablet', false);
    document = setVisibility(document, 'n_title1', 'mobile', true);
    const node = document.nodes.n_title1;

    expect([0, 1, 2].map((index) => hiddenAt(document, node, index))).toEqual([true, false, true]);
    expect(resolveVisibility(document, node, 'mobile')).toEqual({ hidden: true, sourceBreakpointId: 'mobile' });
  });

  it('narrower breakpoints inherit', () => {
    const document = setVisibility(fixture(), 'n_title1', 'tablet', true);
    expect(resolveVisibility(document, document.nodes.n_title1, 'mobile')).toEqual({ hidden: true, sourceBreakpointId: 'tablet' });
    expect(resolveVisibility(document, document.nodes.n_title1, 'desktop')).toEqual({ hidden: false, sourceBreakpointId: undefined });
  });

  it('becomes display: none only where hidden', () => {
    let document = setVisibility(fixture(), 'n_hero01', 'mobile', true);
    document = setVisibility(document, 'n_title1', 'desktop', true);
    document = setVisibility(document, 'n_title1', 'tablet', false);
    const css = generateCss(document);

    // The hero is flex on mobile in minimal.json: hiding it there replaces that display.
    expect(css).toContain('@media (max-width: 767px) {\n  .co-n_hero01.co-n_hero01 {\n    display: none;');
    expect(css).not.toContain('display: flex');
    expect(css).toContain('@media (min-width: 1025px) {\n  .co-n_title1.co-n_title1 {\n    display: none;');
  });
});

describe('store setVisibility', () => {
  beforeEach(() => useDocumentStore.getState().setDocument(fixture()));

  it('is an undoable, labelled step', () => {
    expect(useDocumentStore.getState().setVisibility('n_title1', 'tablet', true)).toBe(true);
    expect(useDocumentStore.getState().document.nodes.n_title1.visibility).toEqual({ tablet: { hidden: true } });
    useDocumentStore.getState().undo();
    expect(useDocumentStore.getState().document.nodes.n_title1.visibility).toBeUndefined();
  });

  it('refuses the page', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(useDocumentStore.getState().setVisibility('root', 'desktop', true)).toBe(false);
    warn.mockRestore();
  });
});
