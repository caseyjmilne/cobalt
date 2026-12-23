import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it } from 'vitest';
import minimal from '../../tests/fixtures/documents/minimal.json';
import classesStates from '../../tests/fixtures/render/classes-states.json';
import classesStatesCss from '../../tests/fixtures/render/classes-states.css?raw';
import classesStatesHtml from '../../tests/fixtures/render/classes-states.html?raw';
import { classStateFrom } from '../document/classes';
import kitchenSink from '../../tests/fixtures/render/kitchen-sink.json';
import kitchenSinkCss from '../../tests/fixtures/render/kitchen-sink.css?raw';
import kitchenSinkHtml from '../../tests/fixtures/render/kitchen-sink.html?raw';
import minimalCss from '../../tests/fixtures/render/minimal.css?raw';
import minimalHtml from '../../tests/fixtures/render/minimal.html?raw';
import parts from '../../tests/fixtures/render/parts.json';
import customCss from '../../tests/fixtures/render/custom-css.json';
import customCssExpected from '../../tests/fixtures/render/custom-css.css?raw';
import partsCss from '../../tests/fixtures/render/parts.css?raw';
import { useDocumentStore } from '../document/store';
import type { Document } from '../document/types';
import DocumentRenderer from './DocumentRenderer';
import { generateCss, type CssClass } from './generateCss';

/**
 * The editor canvas and the PHP front end (includes/Render/) must produce the same markup and CSS
 * for the same document. Both test suites check their output against tests/fixtures/render/.
 */
const cases = [
  { name: 'minimal', document: minimal as Document, css: minimalCss, html: minimalHtml },
  { name: 'kitchen-sink', document: kitchenSink as Document, css: kitchenSinkCss, html: kitchenSinkHtml },
];

describe.each(cases)('front-end parity: $name', ({ document, css, html }) => {
  beforeEach(() => useDocumentStore.getState().setDocument(document));

  it('generates the same CSS as the PHP CssCompiler', () => {
    expect(generateCss(document) + '\n').toBe(css);
  });

  it('renders the same markup as the PHP DocumentRenderer, apart from the editor data-co-* attributes', () => {
    // Rendered as on the canvas (server rendering would read the store's initial state).
    const container = window.document.createElement('div');
    const root = createRoot(container);
    act(() => root.render(<DocumentRenderer />));
    const markup = container.innerHTML.replace(/ data-co-[a-z]+="[^"]*"/g, '');
    act(() => root.unmount());

    expect(markup + '\n').toBe(html);
  });
});

describe('front-end parity: custom CSS', () => {
  it('generates the same custom CSS as the PHP CssCompiler: declarations last, unsafe CSS dropped', () => {
    const css = generateCss(customCss.document as Document, {}, { classes: customCss.classes as unknown as CssClass[] });
    expect(css + '\n').toBe(customCssExpected);
    expect(css).not.toContain('display: none');
  });
});

describe('front-end parity: parts', () => {
  it('generates the same part CSS as the PHP CssCompiler', () => {
    expect(generateCss(parts as Document) + '\n').toBe(partsCss);
  });

  it('shows the edited state on the selected node\'s parts', () => {
    expect(generateCss(parts as Document, {}, { forcedStates: { n_hero01: 'hover' } })).toContain('.co-n_hero01:hover .co-n_hero01__icon, .co-n_hero01.co-n_hero01 .co-n_hero01__icon {\n  color: #0000ff;');
  });
});

describe('front-end parity: classes and states', () => {
  it('generates the same CSS as the PHP CssCompiler', () => {
    expect(generateCss(classesStates.document as Document, {}, { classes: classesStates.classes as unknown as CssClass[] }) + '\n').toBe(classesStatesCss);
  });

  it('renders the class names in the markup, as the PHP DocumentRenderer does', () => {
    const classes = classStateFrom(classesStates.classes.map((item, order) => ({ id: Number(item.id), name: item.name, order, styles: item.styles as never })));
    useDocumentStore.getState().setDocument(classesStates.document as Document, classes);
    const container = window.document.createElement('div');
    const root = createRoot(container);
    act(() => root.render(<DocumentRenderer />));
    const markup = container.innerHTML.replace(/ data-co-[a-z]+="[^"]*"/g, '');
    act(() => root.unmount());

    expect(markup + '\n').toBe(classesStatesHtml);
  });
});
