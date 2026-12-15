import { describe, expect, it } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import type { Document } from '../document/types';
import { generateCss } from './generateCss';

const fixture = () => structuredClone(minimal) as Document;

describe('generateCss', () => {
  it('emits base styles and the frame of a freeform child', () => {
    const css = generateCss(fixture());

    expect(css).toContain('.pb-n_hero01 {\n  position: relative;\n  min-height: 640px;');
    expect(css).toContain('left: 120px;\n  top: 160px;\n  width: 640px;\n  height: auto;\n  z-index: 1;');
  });

  it('applies frame overrides without changing the document', () => {
    const document = fixture();
    const css = generateCss(document, { n_title1: { x: 300, y: 12 } });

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
    const document = fixture();
    document.nodes.n_hero01.styles.base = styles;
    return generateCss(document);
  };

  it('adds the parent padding from the shorthand to x and y', () => {
    expect(framed({ padding: '48px 24px' })).toContain('left: calc(24px + 120px);\n  top: calc(48px + 160px);');
  });

  it('uses the four-value shorthand and keeps functions whole', () => {
    expect(framed({ padding: 'var(--pb-space-4) 10px calc(1rem + 2px) 5%' })).toContain(
      'left: calc(5% + 120px);\n  top: calc(var(--pb-space-4) + 160px);',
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
    const document = fixture();
    document.nodes.n_hero01.styles.base = { padding: '10px 20px 30px 40px' };
    document.nodes.n_title1.frame = { base: { x: 0, y: 0, w: 'fill', h: 'fill' } };

    const css = generateCss(document);

    expect(css).toContain('width: calc(100% - 40px - 20px);\n  height: calc(100% - 10px - 30px);');
  });

  it('ignores unsafe padding values', () => {
    expect(framed({ padding: '10px; color: red' })).toContain('left: 120px;\n  top: 160px;');
  });
});
