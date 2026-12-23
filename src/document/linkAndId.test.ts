import { describe, expect, it } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import { insertNode, setHtmlId, setLink } from './mutations';
import type { Document } from './types';
import { validateDocument } from './validate';
import { generateCss } from '../renderer/generateCss';

/** root > hero (box) > title (text), plus a flexbox with a text inside. */
function document(): Document {
  let doc = insertNode(structuredClone(minimal) as Document, { type: 'flex', parentId: 'root', id: 'n_flex0001' }).document;
  doc = insertNode(doc, { type: 'text', parentId: 'n_flex0001', id: 'n_text0001' }).document;
  return doc;
}

describe('element IDs', () => {
  it('are valid HTML ids, unique in the document, and removable', () => {
    const doc = setHtmlId(document(), 'n_title1', 'intro');
    expect(doc.nodes.n_title1.htmlId).toBe('intro');
    expect(() => setHtmlId(doc, 'n_hero01', 'intro')).toThrow('already the ID');
    expect(() => setHtmlId(doc, 'n_hero01', '1st')).toThrow('starts with a letter');
    expect(() => setHtmlId(doc, 'n_hero01', 'two words')).toThrow('starts with a letter');
    expect(() => setHtmlId(doc, 'root', 'page')).toThrow('The page has no ID');
    expect(setHtmlId(doc, 'n_title1', '').nodes.n_title1.htmlId).toBeUndefined();
    expect(validateDocument(doc)).toEqual([]);
  });

  it('are checked by the validator', () => {
    const doc = document();
    doc.nodes.n_title1.htmlId = 'same';
    doc.nodes.n_hero01.htmlId = 'same';
    doc.nodes.n_text0001.htmlId = '9lives';
    expect(validateDocument(doc).map((error) => error.path).sort()).toEqual(['nodes.n_text0001.htmlId', 'nodes.n_title1.htmlId'].sort());
  });
});

describe('links', () => {
  it('go on elements that have one, to safe URLs, with new tab optional', () => {
    const doc = setLink(document(), 'n_title1', { url: ' https://example.com ', newTab: true });
    expect(doc.nodes.n_title1.link).toEqual({ url: 'https://example.com', newTab: true });
    expect(() => setLink(doc, 'n_title1', { url: 'javascript:alert(1)' })).toThrow('relative, #, http(s), mailto or tel');
    expect(setLink(doc, 'n_title1', { url: '' }).nodes.n_title1.link).toBeUndefined();
    expect(validateDocument(doc)).toEqual([]);
  });

  it('keep a linked box a block (it renders as an <a>, which is inline)', () => {
    const css = generateCss(setLink(document(), 'n_hero01', { url: '/about' }));
    // Freeform here (block) on desktop and tablet; flex on mobile. Same as CssCompiler (ElementTypesTest.php).
    expect(css).toContain('@media (min-width: 768px) {\n  .co-n_hero01.co-n_hero01 {\n    position: relative;\n    display: block;');
    expect(generateCss(setLink(document(), 'n_flex0001', { url: '/about' }))).not.toMatch(/co-n_flex0001 \{\n  display: block/);
  });

  it('never nest: not inside a link, nor around one', () => {
    const outer = setLink(document(), 'n_flex0001', { url: '/a' });
    expect(() => setLink(outer, 'n_text0001', { url: '/b' })).toThrow('inside another link');
    const inner = setLink(document(), 'n_text0001', { url: '/b' });
    expect(() => setLink(inner, 'n_flex0001', { url: '/a' })).toThrow('inside another link');

    const nested = structuredClone(outer);
    nested.nodes.n_text0001.link = { url: '/b' };
    expect(validateDocument(nested).map((error) => [error.path, error.message])).toEqual([['nodes.n_text0001.link', 'is inside another link']]);
  });
});
