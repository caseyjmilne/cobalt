import { beforeEach, describe, expect, it, vi } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import { MutationError, setStyle, updateProps } from './mutations';
import { useDocumentStore } from './store';
import { resolveStyle } from './styles';
import type { Document } from './types';
import { validateDocument } from './validate';

const fixture = () => structuredClone(minimal) as Document;

describe('setStyle', () => {
  it('writes desktop to base', () => {
    const document = setStyle(fixture(), 'n_title1', 'desktop', 'color', '#111');
    expect(document.nodes.n_title1.styles.base).toEqual({ fontSize: '64px', lineHeight: '1.1', color: '#111' });
  });

  it('on tablet does not touch base', () => {
    const before = fixture();
    const document = setStyle(before, 'n_title1', 'tablet', 'fontSize', '48px');

    expect(validateDocument(document)).toEqual([]);
    expect(document.nodes.n_title1.styles.tablet).toEqual({ fontSize: '48px' });
    expect(document.nodes.n_title1.styles.base).toEqual(before.nodes.n_title1.styles.base);
    expect(document.nodes.n_title1.styles.mobile).toEqual(before.nodes.n_title1.styles.mobile);
  });

  it('reset removes only that breakpoint key', () => {
    let document = setStyle(fixture(), 'n_title1', 'tablet', 'fontSize', '48px');
    document = setStyle(document, 'n_title1', 'tablet', 'color', 'red');
    document = setStyle(document, 'n_title1', 'tablet', 'fontSize', null);

    expect(document.nodes.n_title1.styles.tablet).toEqual({ color: 'red' });
    expect(document.nodes.n_title1.styles.base?.fontSize).toBe('64px');
    expect(document.nodes.n_title1.styles.mobile).toEqual({ fontSize: '36px' });
  });

  it('removes the key for empty input and drops an emptied breakpoint', () => {
    const document = setStyle(fixture(), 'n_title1', 'mobile', 'fontSize', '  ');
    expect('mobile' in document.nodes.n_title1.styles).toBe(false);
    expect(JSON.stringify(document)).not.toContain('""');
  });

  it('rejects a disallowed property', () => {
    expect(() => setStyle(fixture(), 'n_title1', 'desktop', 'position', 'fixed')).toThrow(MutationError);
    expect(() => setStyle(fixture(), 'n_title1', 'desktop', 'behavior', 'url(x)')).toThrow(MutationError);
  });

  it.each(['red; background: blue', 'red}body{color:red', '1px {', '<script>', 'expression(alert(1))'])(
    'rejects the unsafe value %s',
    (value) => {
      expect(() => setStyle(fixture(), 'n_title1', 'desktop', 'color', value)).toThrow(MutationError);
    },
  );

  it('rejects an unknown breakpoint', () => {
    expect(() => setStyle(fixture(), 'n_title1', 'wide', 'color', 'red')).toThrow(MutationError);
  });
});

describe('resolveStyle', () => {
  it('on mobile inherits the tablet value', () => {
    const document = setStyle(fixture(), 'n_title1', 'tablet', 'color', 'red');
    expect(resolveStyle(document, 'n_title1', 'mobile', 'color')).toMatchObject({ value: 'red', sourceBreakpointId: 'tablet', source: 'inherited' });
  });

  it('prefers the breakpoint own value, then wider ones, then base', () => {
    const document = fixture();
    expect(resolveStyle(document, 'n_title1', 'mobile', 'fontSize')).toMatchObject({ value: '36px', sourceBreakpointId: 'mobile', source: 'local' });
    expect(resolveStyle(document, 'n_title1', 'tablet', 'fontSize')).toMatchObject({ value: '64px', sourceBreakpointId: 'desktop', source: 'inherited' });
    expect(resolveStyle(document, 'n_title1', 'desktop', 'fontSize')).toMatchObject({ value: '64px', sourceBreakpointId: 'desktop', source: 'local' });
    expect(resolveStyle(document, 'n_title1', 'mobile', 'color')).toMatchObject({ value: undefined, sourceBreakpointId: undefined, source: null });
  });
});

describe('updateProps', () => {
  it('merges and removes props', () => {
    let document = updateProps(fixture(), 'n_title1', { tag: 'h2' });
    expect(document.nodes.n_title1.props).toEqual({ tag: 'h2', content: 'Welcome' });

    document = updateProps(document, 'n_title1', { tag: null });
    expect(document.nodes.n_title1.props).toEqual({ content: 'Welcome' });
  });

  it('rejects props the element does not declare', () => {
    expect(() => updateProps(fixture(), 'n_title1', { href: '#' })).toThrow(MutationError);
  });
});

describe('store style actions', () => {
  beforeEach(() => useDocumentStore.getState().setDocument(fixture()));

  it('marks the document dirty and resolves through the store', () => {
    const store = useDocumentStore.getState();
    expect(store.setStyle('n_title1', 'tablet', 'color', 'red')).toBe(true);
    expect(useDocumentStore.getState().isDirty).toBe(true);
    expect(useDocumentStore.getState().resolveStyle('n_title1', 'mobile', 'color').sourceBreakpointId).toBe('tablet');
  });

  it('returns false and leaves the document unchanged for a rejected value', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const before = useDocumentStore.getState().document;

    expect(useDocumentStore.getState().setStyle('n_title1', 'desktop', 'color', 'red;')).toBe(false);
    expect(useDocumentStore.getState().document).toBe(before);
    warn.mockRestore();
  });
});
