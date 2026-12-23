import type { createElement, ReactNode } from 'react';
import type { Props } from '../document/types';
import type { PropDef } from './manifest';
import { sanitizeInlineHtml } from './sanitizeInlineHtml';
import type { NodeAttributes } from './types';

/**
 * An element's markup from element.json `template`, rendered on the canvas. Mirrors
 * includes/Elements/ElementTemplate.php, which renders it on the front end, identically.
 *
 * Nodes: a tag { tag, attrs?, children?, if?, part? } (a part's tag gets the class co-<id>__<part>); text with {{prop}} (escaped); { html: prop }
 * (sanitized inline HTML, its tag's only child); { slot: 'children' }.
 */
export type TemplateNode = string | TemplateTag | { html: string; if?: TemplateCondition } | { slot: 'children' };

export interface TemplateTag {
  tag: string;
  attrs?: Record<string, string>;
  children?: TemplateNode[];
  if?: TemplateCondition;
  /** One of the element's parts (element.json parts): styled on its own. */
  part?: string;
}

export type TemplateCondition = string | { prop: string; is: string | number | boolean | Array<string | number | boolean> };

export const SAFE_TAGS = ['div', 'span', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'section', 'header', 'footer', 'main', 'article', 'aside', 'nav', 'a', 'button', 'strong', 'em', 'small', 'ul', 'ol', 'li', 'figure', 'figcaption', 'img', 'blockquote', 'label', 'time', 'code', 'pre', 'hr', 'br'];
const VOID_TAGS = ['img', 'hr', 'br'];
const ATTRIBUTES = ['href', 'target', 'rel', 'title', 'alt', 'src', 'srcset', 'sizes', 'width', 'height', 'loading', 'decoding', 'role', 'type', 'name', 'datetime', 'cite', 'lang', 'dir', 'download', 'class'];
const URL_ATTRIBUTES = ['href', 'src', 'cite'];
/** Attribute names React spells differently. */
const REACT_NAMES: Record<string, string> = { class: 'className', srcset: 'srcSet', datetime: 'dateTime' };
const PLACEHOLDER = /\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}/g;
const WHOLE_PLACEHOLDER = /^\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}$/;

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

function isAllowedAttribute(name: string): boolean {
  if (/^on/i.test(name) || name.toLowerCase() === 'style') return false;
  return ATTRIBUTES.includes(name) || /^(aria|data)-[a-z][a-z0-9-]*$/.test(name);
}

/** Problems with a template, as "template…: message" lines (as the PHP side words them). */
export function templateErrors(template: unknown, props: Record<string, PropDef>, parts: string[] = []): string[] {
  if (!isObject(template) || !('tag' in template)) return ['template: the root must be a tag node ({ "tag": … })'];
  if ('if' in template) return ['template.if: the root is always rendered'];
  if ('part' in template) return ['template.part: the root is the element itself, not a part'];
  const errors: string[] = [];

  const placeholders = (text: string, path: string) => {
    for (const [, name] of text.matchAll(PLACEHOLDER)) if (!props[name]) errors.push(`${path}: {{${name}}} is not a prop of this element`);
  };
  const condition = (node: Record<string, unknown>, path: string) => {
    if (!('if' in node)) return;
    const value = node.if;
    const prop = typeof value === 'string' ? value : isObject(value) && 'is' in value ? value.prop : undefined;
    if (typeof prop !== 'string' || !props[prop]) errors.push(`${path}.if: must be a prop name or { prop, is } of this element`);
  };
  const check = (node: unknown, path: string) => {
    if (typeof node === 'string') return placeholders(node, path);
    if (!isObject(node)) return void errors.push(`${path}: must be text or a node object`);
    if ('slot' in node) {
      if (node.slot !== 'children' || Object.keys(node).length > 1) errors.push(`${path}: a slot is { "slot": "children" }`);
      return;
    }
    if ('html' in node) {
      if (typeof node.html !== 'string' || !props[node.html]) errors.push(`${path}.html: must name a prop of this element`);
      for (const key of Object.keys(node)) if (key !== 'html' && key !== 'if') errors.push(`${path}.${key}: unknown key`);
      return condition(node, path);
    }
    if (typeof node.tag !== 'string') return void errors.push(`${path}: must be text, a tag, an html or a slot node`);
    for (const key of Object.keys(node)) if (!['tag', 'attrs', 'children', 'if', 'part'].includes(key)) errors.push(`${path}.${key}: unknown key`);
    if ('part' in node && !parts.includes(node.part as string)) errors.push(`${path}.part: must name a part of this element (see parts)`);
    condition(node, path);

    const whole = node.tag.match(WHOLE_PLACEHOLDER);
    if (whole) {
      const prop = props[whole[1]];
      if (!prop || prop.type !== 'enum' || (prop.enum ?? []).some((value) => !SAFE_TAGS.includes(value))) errors.push(`${path}.tag: a tag from a prop needs an enum prop whose values are all allowed tags`);
    } else if (!SAFE_TAGS.includes(node.tag)) {
      errors.push(`${path}.tag: "${node.tag}" is not an allowed tag (${SAFE_TAGS.join(', ')})`);
    }

    const attrs = node.attrs ?? {};
    if (!isObject(attrs)) errors.push(`${path}.attrs: must be an object`);
    else {
      for (const [name, value] of Object.entries(attrs)) {
        if (!isAllowedAttribute(name)) errors.push(`${path}.attrs.${name}: not an allowed attribute (${ATTRIBUTES.join(', ')}, aria-*, data-*)`);
        else if (name === 'class' && path === 'template') errors.push(`${path}.attrs.class: the root's class is the node's (co-<id> and its classes)`);
        else if (typeof value !== 'string') errors.push(`${path}.attrs.${name}: must be a string`);
        else placeholders(value, `${path}.attrs.${name}`);
      }
    }

    const children = node.children ?? [];
    if (!Array.isArray(children)) return void errors.push(`${path}.children: must be a list`);
    if (children.length > 0 && VOID_TAGS.includes(node.tag)) errors.push(`${path}.children: <${node.tag}> has no children`);
    children.forEach((child, index) => {
      if (isObject(child) && 'html' in child && children.length > 1) errors.push(`${path}.children[${index}]: an html node must be its tag's only child`);
      check(child, `${path}.children[${index}]`);
    });
  };

  check(template, 'template');
  return errors;
}

function stringValue(value: unknown): string {
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  return typeof value === 'string' ? value : '';
}

function interpolate(text: string, props: Props): string {
  return text.replace(PLACEHOLDER, (_match, name: string) => stringValue(props[name]));
}

export function conditionHolds(condition: TemplateCondition, props: Props): boolean {
  if (typeof condition === 'string') {
    const value = props[condition];
    return !(value === null || value === undefined || value === false || value === '' || value === 0);
  }
  const expected = Array.isArray(condition.is) ? condition.is : [condition.is];
  return expected.some((candidate) => stringValue(candidate) === stringValue(props[condition.prop]));
}

/** Relative URLs, #fragments, and http(s), mailto and tel: no javascript:, data: or other schemes. */
export function isSafeUrl(url: string): boolean {
  const scheme = url.trim().match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  return !scheme || ['http', 'https', 'mailto', 'tel'].includes(scheme[1].toLowerCase());
}

/** A tag from a prop: its value if it is one of the enum's, else the prop's default, else the first value. */
function resolveTag(tag: string, props: Props, defs: Record<string, PropDef>): string {
  const whole = tag.match(WHOLE_PLACEHOLDER);
  if (!whole) return tag;
  const def = defs[whole[1]];
  const values = def?.enum ?? ['div'];
  const value = props[whole[1]];
  if (typeof value === 'string' && values.includes(value)) return value;
  return typeof def?.default === 'string' && values.includes(def.default) ? def.default : values[0];
}

/** The props a template renders as inline HTML ({ html: prop }), in template order. */
export function templateHtmlProps(template: TemplateNode): string[] {
  if (typeof template === 'string' || 'slot' in template) return [];
  if ('html' in template) return [template.html];
  return [...new Set((template.children ?? []).flatMap(templateHtmlProps))];
}

/**
 * Renders a template as React elements: the root gets the node's attributes (class, data-co-*), a
 * part's tag the class co-<id>__<part>.
 */
export function renderTemplate(
  template: TemplateTag,
  props: Props,
  defs: Record<string, PropDef>,
  attributes: NodeAttributes,
  children: ReactNode,
  h: typeof createElement,
  /** Editor: mark the tags holding inline HTML (data-co-edit="<prop>"), where typing goes. */
  editable = false,
  /** The node's link, and where it goes (element.json "link"): "self" makes the root an <a>; "content" wraps the inline HTML in one. */
  link?: { url?: string; newTab?: boolean } | null,
  linkMode?: 'self' | 'content',
): ReactNode {
  const url = typeof link?.url === 'string' ? link.url.trim() : '';
  const linkAttrs = url !== '' && isSafeUrl(url) && linkMode ? { href: url, ...(link?.newTab && { target: '_blank', rel: 'noopener' }) } : null;

  const renderNode = (node: TemplateNode, key: number | undefined, root: boolean): ReactNode => {
    if (typeof node === 'string') return interpolate(node, props);
    if ('if' in node && node.if !== undefined && !conditionHolds(node.if, props)) return null;
    if ('slot' in node) return children;
    if ('html' in node) return null; // Rendered by its tag (its only child).

    const element: Record<string, unknown> = root ? { ...attributes } : { key };
    // The element itself is the link: its root renders as an <a>.
    const selfLink = root && linkAttrs && linkMode === 'self';
    if (selfLink) Object.assign(element, linkAttrs);
    if (node.part) {
      // A part's class first, then the template's own.
      const own = node.attrs?.class ? interpolate(node.attrs.class, props).trim() : '';
      element.className = `co-${attributes['data-co-id'] ?? 'node'}__${node.part}${own ? ` ${own}` : ''}`;
    }
    for (const [name, value] of Object.entries(node.attrs ?? {})) {
      if (node.part && name === 'class') continue;
      const interpolated = interpolate(value, props);
      if (URL_ATTRIBUTES.includes(name) && !isSafeUrl(interpolated)) continue;
      element[REACT_NAMES[name] ?? name] = interpolated;
    }

    const tag = selfLink ? 'a' : resolveTag(node.tag, props, defs);
    if (VOID_TAGS.includes(tag)) return h(tag, element);
    const kids = node.children ?? [];
    const html = kids.length === 1 && typeof kids[0] === 'object' && 'html' in kids[0] ? kids[0] : null;
    if (html) {
      const shown = html.if === undefined || conditionHolds(html.if, props);
      const inner = { __html: shown ? sanitizeInlineHtml(stringValue(props[html.html])) : '' };
      // The content is the link: an <a> inside the tag holds it (and takes the typing).
      if (linkAttrs && linkMode === 'content') return h(tag, element, h('a', { ...linkAttrs, ...(editable && { 'data-co-edit': html.html }), dangerouslySetInnerHTML: inner }));
      return h(tag, { ...element, ...(editable && { 'data-co-edit': html.html }), dangerouslySetInnerHTML: inner });
    }
    return h(tag, element, ...kids.map((child, index) => renderNode(child, index, false)));
  };

  return renderNode(template, undefined, true);
}
