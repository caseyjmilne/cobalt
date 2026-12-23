import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import minimal from '../../../tests/fixtures/documents/minimal.json';
import { useDocumentStore } from '../../document/store';
import type { Document } from '../../document/types';
import { useEditorStore } from '../../editor/editorStore';
import CodeInput from './CodeInput';

describe('the CSS code editor', () => {
  it('numbers its lines, highlights declarations, indents with Tab and commits on blur', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const commit = vi.fn();
    act(() => root.render(<CodeInput label="Custom CSS" value={'color: red;\n/* note */'} commit={commit} />));

    expect([...container.querySelectorAll('.cobalt-code__gutter div')].map((line) => line.textContent)).toEqual(['1', '2']);
    expect(container.querySelector('.cobalt-code__property')!.textContent).toBe('color');
    expect(container.querySelector('.cobalt-code__value')!.textContent).toBe(' red');
    expect(container.querySelector('.cobalt-code__comment')!.textContent).toBe('/* note */');

    const area = container.querySelector('textarea')!;
    area.setSelectionRange(0, 0);
    act(() => area.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })));
    expect(area.value).toBe('  color: red;\n/* note */');
    act(() => area.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
    expect(commit).toHaveBeenCalledWith('  color: red;\n/* note */');

    act(() => root.unmount());
    container.remove();
  });
});

describe('custom CSS in the store', () => {
  it('is a style like any other, and refuses CSS that could leave its rule', () => {
    useDocumentStore.getState().setDocument(structuredClone(minimal) as Document);
    useEditorStore.setState({ activeTarget: 'local', activeState: 'normal', activePart: null });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(useDocumentStore.getState().setStyle('n_title1', 'tablet', 'customCss', 'color: red;\ntext-shadow: 0 1px #000;')).toBe(true);
    expect(useDocumentStore.getState().document.nodes.n_title1.styles.tablet).toMatchObject({ customCss: 'color: red;\ntext-shadow: 0 1px #000;' });
    for (const unsafe of ['} body { display: none', 'color: red</style><script>', '@import url(x.css)', 'background: url(javascript:alert(1))']) {
      expect(useDocumentStore.getState().setStyle('n_title1', 'desktop', 'customCss', unsafe)).toBe(false);
    }
    warn.mockRestore();
  });
});
