import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { PropDef } from './manifest';
import { renderTemplate, templateErrors, type TemplateTag } from './template';

/** One case of the parity kit: props in, exact markup out. */
export interface TemplateCase {
  name: string;
  props: Record<string, unknown>;
  html: string;
  /** The root's class; co-n_case0001 if absent. */
  class?: string;
  /** Put <i>child</i> in the children slot. */
  children?: boolean;
  /** The node's link (General > Link), placed as the manifest's "link" says. */
  link?: { url: string; newTab?: boolean };
}

/** The markup a template renders on the canvas, without the editor's data-co-* attributes. */
export function renderTemplateHtml(template: TemplateTag, props: Record<string, PropDef>, item: Omit<TemplateCase, 'name' | 'html'>, linkMode?: 'self' | 'content'): string {
  const container = document.createElement('div');
  const root = createRoot(container);
  const attributes = { className: item.class ?? 'co-n_case0001', 'data-co-id': 'n_case0001', 'data-co-type': 'case' };
  const children = item.children ? createElement('i', null, 'child') : null;
  act(() => root.render(renderTemplate(template, item.props as never, props, attributes, children, createElement, false, item.link, linkMode) as never));
  const html = container.innerHTML.replace(/ data-co-[a-z]+="[^"]*"/g, '');
  act(() => root.unmount());
  return html;
}

/**
 * The parity kit, JS side: checks a manifest's template against cases (their
 * props over the props' defaults, as on the page). The same
 * cases checked in PHP by TemplateCases::check() prove the canvas and the front end
 * agree. Needs a DOM (jsdom). Returns failures by case name; empty when all pass.
 */
export function checkTemplateCases(manifest: { template?: unknown; props?: Record<string, PropDef>; parts?: Record<string, unknown>; link?: 'self' | 'content' }, cases: TemplateCase[]): Record<string, string> {
  const props = manifest.props ?? {};
  const errors = templateErrors(manifest.template, props, Object.keys(manifest.parts ?? {}));
  if (errors.length) return { template: errors.join('; ') };
  const defaults = Object.fromEntries(Object.entries(props).filter(([, def]) => 'default' in def).map(([name, def]) => [name, def.default]));
  const failures: Record<string, string> = {};
  cases.forEach((item, index) => {
    const html = renderTemplateHtml(manifest.template as TemplateTag, props, { ...item, props: { ...defaults, ...item.props } }, manifest.link);
    if (html !== item.html) failures[item.name ?? `case ${index}`] = `expected ${item.html}, got ${html}`;
  });
  return failures;
}
