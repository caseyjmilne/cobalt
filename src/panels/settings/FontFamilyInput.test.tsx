import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadFontList } from '../../fonts/googleFonts';
import FontFamilyInput, { searchFonts } from './FontFamilyInput';

let container: HTMLDivElement;
let root: Root;
const commit = vi.fn();

beforeAll(async () => {
  await loadFontList();
});

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  commit.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.head.querySelectorAll('[data-cobalt-font-preview]').forEach((link) => link.remove());
  vi.useRealTimers();
});

const render = (value: string) => act(() => root.render(<FontFamilyInput label="Font" value={value} commit={commit} />));
const open = () => act(() => container.querySelector<HTMLButtonElement>('button')!.click());
const options = () => [...document.querySelectorAll<HTMLElement>('.cobalt-font__option')];
const search = (text: string) => {
  const input = document.querySelector<HTMLInputElement>('.cobalt-font__search')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  return input;
};
const previews = () => [...document.head.querySelectorAll<HTMLLinkElement>('[data-cobalt-font-preview]')].map((link) => link.dataset.cobaltFontPreview);

describe('the font picker', () => {
  it('shows the chosen family in its own font, or the theme default', () => {
    render('"Open Sans", sans-serif');
    expect(container.textContent).toBe('Open Sans');
    expect(container.querySelector<HTMLElement>('.cobalt-select__value')!.style.fontFamily).toContain('Open Sans');
    expect(previews()).toContain('Open Sans');
    render('');
    expect(container.textContent).toBe('Theme default');
  });

  it('lists every Google font but renders only the rows in view', () => {
    render('');
    open();
    expect(document.querySelector('.cobalt-font__search')!.getAttribute('placeholder')).toMatch(/^Search \d{4} fonts$/);
    expect(options().length).toBeLessThan(25);
    expect(options()[0].textContent).toBe('Theme default');
  });

  it('previews only the fonts in view, once scrolling pauses', () => {
    vi.useFakeTimers();
    render('');
    open();
    act(() => vi.advanceTimersByTime(200));
    const loaded = previews();
    expect(loaded.length).toBeGreaterThan(5);
    expect(loaded.length).toBeLessThan(15);
    expect(loaded).toContain('Roboto');
    expect(document.head.querySelector<HTMLLinkElement>('[data-cobalt-font-preview="Roboto"]')!.href).toBe('https://fonts.googleapis.com/css2?family=Roboto&text=Roboto&display=swap');
  });

  it('searches, and stores the family with a fallback of its kind', () => {
    render('');
    open();
    search('lobst');
    expect(options().map((option) => option.textContent)).toEqual(expect.arrayContaining(['LobsterDisplay', 'Lobster TwoDisplay']));
    search('lobster');
    expect(options()[0].textContent).toBe('LobsterDisplay');
    act(() => options()[0].click());
    expect(commit).toHaveBeenCalledWith('"Lobster", sans-serif');
  });

  it('is driven from the keyboard', () => {
    render('"Roboto", sans-serif');
    open();
    const input = search('fira code');
    act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(commit).toHaveBeenCalledWith('"Fira Code", monospace');
  });

  it('keeps a value that is not a Google font, and offers the theme default', () => {
    render('Georgia, serif');
    expect(container.textContent).toBe('Georgia');
    open();
    expect(options().slice(0, 2).map((option) => option.textContent)).toEqual(['Theme default', 'Georgia, serif']);
    act(() => options()[0].click());
    expect(commit).toHaveBeenCalledWith('');
  });
});

describe('searchFonts', () => {
  it('puts names starting with the search first', () => {
    const fonts = [['Noto Sans', 'sans-serif', [400], []], ['Sansita', 'sans-serif', [400], []], ['Open Sans', 'sans-serif', [400], []]] as never;
    expect(searchFonts(fonts, 'sans').map((font: string[]) => font[0])).toEqual(['Sansita', 'Noto Sans', 'Open Sans']);
  });
});
