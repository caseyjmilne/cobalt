import { describe, expect, it } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import type { Document } from '../document/types';
import { cssIdent, generateCss } from './generateCss';

const fixture = () => structuredClone(minimal) as Document;

/** minimal.json without its mobile overrides: every value applies at every width (one plain rule each). */
const desktopOnly = () => {
  const document = fixture();
  delete document.nodes.n_hero01.layout!.mobile;
  delete document.nodes.n_title1.styles.mobile;
  return document;
};

describe('generateCss', () => {
  it('emits base styles and the frame of a freeform child', () => {
    const css = generateCss(desktopOnly());

    expect(css).toContain('.co-n_hero01.co-n_hero01 {\n  position: relative;\n  min-height: 640px;');
    expect(css).toContain('left: 120px;\n  top: 160px;\n  width: 640px;\n  height: auto;\n  z-index: 1;');
  });

  it('applies frame overrides without changing the document', () => {
    const document = desktopOnly();
    const css = generateCss(document, { n_title1: { breakpointId: 'desktop', values: { x: 300, y: 12 } } });

    expect(css).toContain('left: 300px;\n  top: 12px;');
    expect(document.nodes.n_title1.frame?.base?.x).toBe(120);
  });

  it('emits flex and grid layout', () => {
    const document = fixture();
    document.nodes.n_hero01.layout = { base: { mode: 'flex', direction: 'row', gap: '16px', align: 'center', justify: 'between', wrap: true } };
    document.nodes.root.layout = { base: { mode: 'grid', columns: 'repeat(3, 1fr)', gap: '8px' } };

    const css = generateCss(document);

    expect(css).toContain('display: flex;\n  flex-direction: row;\n  flex-wrap: wrap;\n  gap: 16px;\n  align-items: center;\n  justify-content: space-between;');
    expect(css).toContain('display: grid;\n  grid-template-columns: repeat(3, 1fr);\n  gap: 8px;');
    // The title is no longer framed once its parent is not freeform.
    expect(css).not.toContain('left: 120px');
  });

  it('drops styles off the allowlist and unsafe values', () => {
    const document = fixture();
    document.nodes.n_title1.styles.base = { position: 'fixed', color: 'red; background: blue', fontSize: '20px' };

    const css = generateCss(document);

    expect(css).not.toContain('fixed');
    expect(css).not.toContain('red');
    expect(css).toContain('font-size: 20px');
  });
});

describe('generateCss frame offsets', () => {
  const framed = (styles: Record<string, string>) => {
    const document = desktopOnly();
    document.nodes.n_hero01.styles.base = styles;
    return generateCss(document);
  };

  it('adds the parent padding from the shorthand to x and y', () => {
    expect(framed({ padding: '48px 24px' })).toContain('left: calc(24px + 120px);\n  top: calc(48px + 160px);');
  });

  it('uses the four-value shorthand and keeps functions whole', () => {
    expect(framed({ padding: 'var(--co-space-4) 10px calc(1rem + 2px) 5%' })).toContain(
      'left: calc(5% + 120px);\n  top: calc(var(--co-space-4) + 160px);',
    );
  });

  it('lets longhands override the shorthand', () => {
    expect(framed({ padding: '48px', paddingLeft: '8px' })).toContain('left: calc(8px + 120px);\n  top: calc(48px + 160px);');
  });

  it('leaves positions unchanged without padding or with zero padding', () => {
    expect(framed({ padding: '0' })).toContain('left: 120px;\n  top: 160px;');
    expect(framed({})).toContain('left: 120px;\n  top: 160px;');
  });

  it('subtracts both paddings from fill sizes', () => {
    const document = desktopOnly();
    document.nodes.n_hero01.styles.base = { padding: '10px 20px 30px 40px' };
    document.nodes.n_title1.frame = { base: { x: 0, y: 0, w: 'fill', h: 'fill' } };

    const css = generateCss(document);

    expect(css).toContain('width: calc(100% - 40px - 20px);\n  height: calc(100% - 10px - 30px);');
  });

  it('ignores unsafe padding values', () => {
    expect(framed({ padding: '10px; color: red' })).toContain('left: 120px;\n  top: 160px;');
  });
});

describe('generateCss breakpoints', () => {
  const TABLET = '@media (max-width: 1024px) and (min-width: 768px)';
  const MOBILE = '@media (max-width: 767px)';
  const DESKTOP = '@media (min-width: 1025px)';

  it('puts a value that differs at a breakpoint only where it applies', () => {
    const document = desktopOnly();
    document.nodes.n_title1.styles.tablet = { fontSize: '48px' };

    expect(generateCss(document)).toContain(
      `${DESKTOP} {\n  .co-n_title1.co-n_title1 {\n    font-size: 64px;\n  }\n}\n\n@media (max-width: 1024px) {\n  .co-n_title1.co-n_title1 {\n    font-size: 48px;\n  }\n}`,
    );
  });

  it('lets mobile inherit a tablet override, and override it again', () => {
    const document = desktopOnly();
    document.nodes.n_title1.styles.tablet = { fontSize: '48px', color: 'red' };
    document.nodes.n_title1.styles.mobile = { fontSize: '32px' };
    const css = generateCss(document);

    // color: set on tablet, inherited by mobile.
    expect(css).toContain('@media (max-width: 1024px) {\n  .co-n_title1.co-n_title1 {\n    color: red;\n  }\n}');
    // font-size: one value per breakpoint.
    expect(css).toContain(`${DESKTOP} {\n  .co-n_title1.co-n_title1 {\n    font-size: 64px;\n  }\n}`);
    expect(css).toContain(`${TABLET} {\n  .co-n_title1.co-n_title1 {\n    font-size: 48px;\n  }\n}`);
    expect(css).toContain(`${MOBILE} {\n  .co-n_title1.co-n_title1 {\n    font-size: 32px;\n  }\n}`);
    // Still one plain rule for what never changes.
    expect(css).toContain('.co-n_title1.co-n_title1 {\n  margin: 0;\n  line-height: 1.1;');
  });

  it('moves a framed child per breakpoint, inheriting the rest of its frame', () => {
    const document = desktopOnly();
    document.nodes.n_title1.frame!.tablet = { x: 40, w: 'fill' };
    const css = generateCss(document);

    expect(css).toContain(`${DESKTOP} {\n  .co-n_title1.co-n_title1 {\n    left: 120px;\n    width: 640px;\n  }\n}`);
    expect(css).toContain('@media (max-width: 1024px) {\n  .co-n_title1.co-n_title1 {\n    left: 40px;\n    width: 100%;\n  }\n}');
    expect(css).toMatch(/\.co-n_title1 \{\n  margin: 0;[^}]*top: 160px;/);
  });

  it('drops the frame where the parent stops being freeform, with nothing to undo', () => {
    const css = generateCss(fixture()); // minimal.json: the hero is flex on mobile.

    expect(css).toContain('@media (min-width: 768px) {\n  .co-n_hero01.co-n_hero01 {\n    position: relative;\n  }');
    expect(css).toContain('  .co-n_title1.co-n_title1 {\n    margin: 0;\n    font-size: 64px;\n    position: absolute;\n    left: 120px;');
    expect(css).toContain(`${MOBILE} {\n  .co-n_hero01.co-n_hero01 {\n    display: flex;\n    flex-direction: column;\n    gap: 16px;\n  }\n\n  .co-n_title1.co-n_title1 {\n    font-size: 36px;\n  }\n}`);
    expect(css).not.toContain('static');
  });

  it('shows a drag preview at the dragged breakpoint only', () => {
    const css = generateCss(desktopOnly(), { n_title1: { breakpointId: 'mobile', values: { x: 5, y: 6 } } });

    expect(css).toContain(`${MOBILE} {\n  .co-n_title1.co-n_title1 {\n    left: 5px;\n    top: 6px;\n  }\n}`);
    expect(css).toContain('@media (min-width: 768px) {\n  .co-n_title1.co-n_title1 {\n    left: 120px;\n    top: 160px;\n  }\n}');
  });
});


describe('states and classes', () => {
  const doc = () => {
    const document = structuredClone(minimal) as Document;
    document.nodes.n_title1.styles.states = { hover: { base: { color: 'blue' } } };
    return document;
  };

  it('emits a :hover rule for the node', () => {
    expect(generateCss(doc())).toContain('.co-n_title1:hover {\n  color: blue;\n}');
  });

  it('forces the edited state on the selected node in the editor, with the specificity of the pseudo-class', () => {
    const css = generateCss(doc(), {}, { forcedStates: { n_title1: 'hover' } });
    expect(css).toContain('.co-n_title1:hover, .co-n_title1.co-n_title1 {\n  color: blue;\n}');
    expect(generateCss(doc(), {}, { forcedStates: { n_title1: 'focus' } })).not.toContain(':hover, .co-n_title1.co-n_title1');
  });

  it('outputs class rules under the class name, before the node own rules', () => {
    const document = doc();
    document.nodes.n_title1.classes = ['7'];
    const css = generateCss(document, {}, { classes: [{ id: '7', name: 'card', styles: { base: { color: 'red' }, states: { hover: { base: { color: 'green' } } } } }] });
    expect(css.indexOf('.card {\n  color: red;\n}')).toBeGreaterThanOrEqual(0);
    expect(css.indexOf('.card:hover {\n  color: green;\n}')).toBeGreaterThan(css.indexOf('.card {'));
    expect(css.indexOf('.co-n_title1.co-n_title1 {')).toBeGreaterThan(css.indexOf('.card:hover {'));
    expect(css.indexOf('.co-n_title1:hover {')).toBeGreaterThan(css.indexOf('.co-n_title1.co-n_title1 {'));
  });

  it('forces a class state on the selected node only', () => {
    const document = doc();
    document.nodes.n_title1.classes = ['7'];
    const css = generateCss(document, {}, { classes: [{ id: '7', name: 'card', styles: { states: { hover: { base: { color: 'green' } } } } }], forcedStates: { n_title1: 'hover' } });
    expect(css).toContain('.card:hover, .co-n_title1.card {\n  color: green;\n}');
  });

  it('escapes class names that start with a digit', () => {
    expect(cssIdent('1col')).toBe('\\31 col');
    expect(cssIdent('-2x')).toBe('-\\32 x');
    expect(cssIdent('-')).toBe('\\-');
    expect(cssIdent('card_2')).toBe('card_2');
  });

});
