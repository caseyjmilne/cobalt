import { describe, expect, it } from 'vitest';
import usage from '../../tests/fixtures/fonts/usage.json';
import type { Document } from '../document/types';
import { fontFamilyValue, fontOf, loadFontList, stylesheetUrl } from './googleFonts';

/** tests/fixtures/fonts/usage.json is also checked by GoogleFontsTest.php: both build the same URL. */
const EXPECTED =
  'https://fonts.googleapis.com/css2?family=Molle:ital,wght@1,400&family=Open+Sans:ital,wght@0,300;0,400;0,600;0,700;1,300;1,400;1,600;1,700&family=Playfair+Display:ital,wght@0,400;0,600;0,700;1,400;1,600;1,700&family=Roboto:ital,wght@0,300;0,400;0,600;0,700;1,300;1,400;1,600;1,700&display=swap';

describe('Google fonts', () => {
  it('loads the fonts a page and its classes use, in the weights and styles it uses', async () => {
    const fonts = await loadFontList();
    expect(stylesheetUrl(usage.document as unknown as Document, usage.classes, fonts)).toBe(EXPECTED);
  });

  it('loads nothing once nothing uses a Google font', async () => {
    const fonts = await loadFontList();
    const document = structuredClone(usage.document) as unknown as Document;
    for (const node of Object.values(document.nodes)) node.styles = {};
    expect(stylesheetUrl(document, [], fonts)).toBe('');
  });

  it('finds the family a value starts with, and stores a family with a fallback', async () => {
    const fonts = await loadFontList();
    expect(fontOf("'open sans', Arial", fonts)?.[0]).toBe('Open Sans');
    expect(fontOf('Georgia, serif', fonts)).toBeUndefined();
    expect(fontFamilyValue(fontOf('Lobster', fonts)!)).toBe('"Lobster", sans-serif');
    expect(fontFamilyValue(fontOf('Fira Code', fonts)!)).toBe('"Fira Code", monospace');
  });
});
