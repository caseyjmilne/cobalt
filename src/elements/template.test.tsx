import { describe, expect, it } from 'vitest';
import conformance from '../../tests/fixtures/templates/conformance.json';
import textCases from '../../tests/fixtures/templates/text.json';
import textManifest from '../../elements/text/element.json';
import flexManifest from '../../elements/flex/element.json';
import flexCases from '../../tests/fixtures/templates/flex.json';
import type { PropDef } from './manifest';
import { checkTemplateCases, renderTemplateHtml } from './templateCases';
import { isSafeUrl, renderTemplate, templateErrors, type TemplateTag } from './template';

/**
 * Templates render the same markup on the canvas as in PHP: the cases in
 * tests/fixtures/templates/conformance.json are also checked by ElementTemplateTest.php.
 */
const template = conformance.template as unknown as TemplateTag;
const props = conformance.props as unknown as Record<string, PropDef>;

describe('template conformance', () => {
  it('the conformance template is valid', () => {
    expect(templateErrors(template, props, Object.keys(conformance.parts))).toEqual([]);
  });

  it.each(conformance.cases.map((item) => [item.name, item] as const))('%s', (_name, item) => {
    expect(renderTemplateHtml(template, props, item)).toBe(item.html);
  });

  it('the parity kit passes the conformance cases and reports a mismatch', () => {
    expect(checkTemplateCases({ template, props, parts: conformance.parts }, conformance.cases)).toEqual({});
    const failures = checkTemplateCases({ template, props, parts: conformance.parts }, [{ name: 'wrong', props: {}, html: '<p></p>' }]);
    expect(failures.wrong).toMatch(/^expected <p><\/p>, got /);
  });

  it('the built-in Text passes its cases (also checked in PHP)', () => {
    expect(checkTemplateCases(textManifest as never, textCases.cases as never)).toEqual({});
  });

  it('the built-in Flexbox passes its cases, links included (also checked in PHP)', () => {
    expect(checkTemplateCases(flexManifest as never, flexCases.cases as never)).toEqual({});
  });
});

describe('template validation', () => {
  const text = { text: { type: 'string' } } as Record<string, PropDef>;
  it.each([
    ['not a tag root', 'text', 'template: the root must be a tag node'],
    ['unsafe tag', { tag: 'script' }, 'template.tag: "script" is not an allowed tag'],
    ['tag from a string', { tag: '{{text}}' }, 'template.tag: a tag from a prop needs an enum prop'],
    ['event attribute', { tag: 'div', attrs: { onclick: 'x' } }, 'template.attrs.onclick: not an allowed attribute'],
    ['root class', { tag: 'div', attrs: { class: 'x' } }, "template.attrs.class: the root's class"],
    ['unknown placeholder', { tag: 'div', children: ['Hi {{name}}'] }, 'template.children[0]: {{name}} is not a prop'],
    ['html not alone', { tag: 'div', children: ['x', { html: 'text' }] }, "template.children[1]: an html node must be its tag's only child"],
    ['void with children', { tag: 'div', children: [{ tag: 'img', children: ['x'] }] }, 'template.children[0].children: <img> has no children'],
  ])('refuses %s', (_name, value, error) => {
    expect(templateErrors(value, text).join('\n')).toContain(error);
  });

  it('allows safe URLs only', () => {
    expect(['#top', '/about', 'https://x.test', 'mailto:a@b.test', 'tel:+1', ''].every(isSafeUrl)).toBe(true);
    expect(['javascript:alert(1)', ' JavaScript:x', 'data:text/html,x', 'vbscript:x'].some(isSafeUrl)).toBe(false);
  });
});
