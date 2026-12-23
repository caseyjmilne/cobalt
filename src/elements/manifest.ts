import type { Styles } from '../document/types';
import { FEATURE_CONTROLS } from './controlGroups';
import { featureLabel, resolveElementStyleFeatures, resolveStyleFeatures, styleErrors, type StyleFeatureId, type StylesDeclaration } from './styleFeatures';
import { templateErrors, templateHtmlProps, type TemplateTag } from './template';
import type { ControlCondition, ControlDef, ControlGroup, ControlType, ElementDefinition, ElementRenderProps } from './types';

/**
 * An element type's element.json (schema/element.schema.json): everything but its behaviour.
 * The same file is read by the PHP registry (includes/Elements/ElementManifest.php).
 */
export interface ElementManifest {
  name: string;
  title: string;
  description?: string;
  /** A Cobalt icon name (page, box, text, …) or SVG markup. */
  icon?: string;
  category?: string;
  version?: number;
  /** Offered in the Elements panel. Default true. */
  inserter?: boolean;
  /** The place in the Elements panel: lower first (Cobalt's own: Box 10, Text 20). */
  position?: number;
  /** In the order their controls show in the General tab. */
  props: Record<string, PropDef>;
  /** allowed: child types (null: any, []: none); parent: only inside these types; max: most children. */
  children?: { allowed?: string[] | null; parent?: string[] | null; max?: number | null };
  /** The style features the element supports (schema/style-features.json): a preset, or a preset and features. */
  styles?: StylesDeclaration;
  /** The element's markup (template.ts): rendered on the canvas and the front end alike, no renderer code needed. */
  template?: TemplateTag;
  defaultStyles?: Styles;
  /** Where a node's link goes (General > Link): "self" makes the element an <a>; "content" wraps its text in one. Needs a template. */
  link?: 'self' | 'content';
  /** A container always laid out in this mode; users set its settings (flex: direction, gap) per breakpoint. */
  layout?: { mode: LayoutModeName; default?: Partial<Record<LayoutSettingName, string>> };
  /** Inner pieces of the element styled on their own (a template tag names one with `part`). */
  parts?: Record<string, { title: string; styles: StylesDeclaration }>;
}

export type PropType = 'string' | 'rich-text' | 'enum' | 'url' | 'number' | 'boolean';

export interface PropDef {
  type: PropType;
  label?: string;
  default?: string | number | boolean;
  enum?: string[];
  /** Overrides the control the type gives: a registered control (Cobalt's or a plugin's vendor/name), or "none" to hide the prop. */
  control?: ControlType | 'none';
  responsive?: boolean;
  placeholder?: string;
  /** Quick values offered under the control. */
  presets?: Array<{ value: string | number | boolean; label?: string }>;
  /** Show the control only while another prop has one of these values. */
  when?: ControlCondition;
}

/**
 * The Style tab groups for an element's style features: each feature's controls whose property
 * the element supports (a sides control by its shorthand: "padding").
 */
export function styleGroups(features: Partial<Record<StyleFeatureId, string[]>>): ControlGroup[] {
  return (Object.entries(features) as Array<[StyleFeatureId, string[]]>).flatMap(([id, properties]) => {
    const controls = FEATURE_CONTROLS[id].filter((control) => properties.includes(control.key));
    return controls.length > 0 ? [{ id, label: featureLabel(id), controls }] : [];
  });
}

/** What a manifest leaves to code: rendering on the canvas, unless its template does it. */
export interface ElementBehaviour {
  render: ElementDefinition['render'];
}

/** The control a prop type gets in the General tab. */
const CONTROL_FOR: Record<PropType, ControlType> = {
  string: 'text',
  'rich-text': 'rich-text',
  enum: 'select',
  url: 'text',
  number: 'text',
  boolean: 'select',
};

function contentControl(key: string, prop: PropDef): ControlDef | null {
  const control = prop.control ?? CONTROL_FOR[prop.type];
  if (control === 'none') return null;
  const options =
    prop.type === 'enum'
      ? (prop.enum ?? []).map((value) => ({ value, label: value }))
      : prop.type === 'boolean'
        ? [
            { value: 'true', label: 'Yes' },
            { value: 'false', label: 'No' },
          ]
        : undefined;
  return {
    key,
    label: prop.label ?? key,
    control,
    ...(options && { options }),
    ...(prop.default !== undefined && { default: String(prop.default) }),
    ...(prop.responsive !== undefined && { responsive: prop.responsive }),
    ...((prop.type === 'number' || prop.type === 'boolean') && { valueType: prop.type }),
    ...(prop.placeholder !== undefined && { placeholder: prop.placeholder }),
    ...(prop.presets && { presets: prop.presets.map((preset) => ({ value: String(preset.value), ...(preset.label !== undefined && { label: preset.label }) })) }),
    ...(prop.when && { when: prop.when }),
  };
}

/** Problems with a manifest ("path: message"), as the PHP side reports them; empty when valid. */
export function manifestErrors(manifest: ElementManifest): string[] {
  const errors: string[] = [];
  if (typeof manifest?.name !== 'string' || !/^[a-z][a-z0-9_-]*(\/[a-z][a-z0-9_-]*)?$/.test(manifest.name)) errors.push('name: must be a lowercase name, namespaced for third-party elements (vendor/name)');
  if (typeof manifest?.title !== 'string' || manifest.title.trim() === '') errors.push('title: must be a non-empty string');
  if (!manifest?.props || typeof manifest.props !== 'object' || Array.isArray(manifest.props)) errors.push('props: must be an object');
  if (manifest?.children !== undefined) errors.push(...childrenErrors(manifest.children));
  if (manifest?.position != null && (!Number.isInteger(manifest.position) || manifest.position < 0)) errors.push('position: must be an integer of 0 or more');
  if (manifest?.styles !== undefined) errors.push(...styleErrors(manifest.styles));
  if (manifest?.parts !== undefined) errors.push(...partsErrors(manifest.parts));
  if (manifest?.link != null && manifest.link !== 'self' && manifest.link !== 'content') errors.push('link: must be "self" (the element is the link) or "content" (its text is)');
  else if (manifest?.link != null && !manifest.template) errors.push('link: needs a template (it renders the link)');
  if (manifest?.layout != null) errors.push(...layoutErrors(manifest.layout, manifest.children?.allowed === undefined ? [] : manifest.children.allowed));
  if (manifest?.template !== undefined && manifest.props && typeof manifest.props === 'object') errors.push(...templateErrors(manifest.template, manifest.props, Object.keys(manifest.parts ?? {})));
  return errors;
}

/** The layouts an element can have, and the settings users edit in each (as ElementManifest.php). */
export const LAYOUT_MODES = { flex: ['direction', 'justify', 'align', 'gap', 'columnGap', 'rowGap', 'wrap'] } as const;
export type LayoutSettingName = (typeof LAYOUT_MODES)['flex'][number];
export type LayoutModeName = keyof typeof LAYOUT_MODES;
export const FLEX_DIRECTIONS = ['row', 'column', 'row-reverse', 'column-reverse'] as const;
/** justify-content and align-items, as layout values (the CSS compilers map them). */
export const FLEX_JUSTIFY = ['start', 'center', 'end', 'between', 'around', 'evenly'] as const;
export const FLEX_ALIGN = ['start', 'center', 'end', 'stretch', 'baseline'] as const;
/** The values an enumerated layout setting takes. */
export const FLEX_WRAP = ['nowrap', 'wrap', 'wrap-reverse'] as const;
export const LAYOUT_VALUES: Partial<Record<LayoutSettingName, readonly string[]>> = { direction: FLEX_DIRECTIONS, justify: FLEX_JUSTIFY, align: FLEX_ALIGN, wrap: FLEX_WRAP };

function layoutErrors(layout: unknown, allowed: string[] | null): string[] {
  if (!layout || typeof layout !== 'object' || Array.isArray(layout)) return ['layout: must be { mode, default? }'];
  const { mode, default: defaults = {}, ...rest } = layout as Record<string, unknown>;
  const errors = Object.keys(rest).map((key) => `layout.${key}: unknown key`);
  if (typeof mode !== 'string' || !(mode in LAYOUT_MODES)) return [...errors, `layout.mode: must be one of ${Object.keys(LAYOUT_MODES).join(', ')}`];
  if (Array.isArray(allowed) && allowed.length === 0) errors.push('layout: the element takes no children (see children.allowed)');
  if (!defaults || typeof defaults !== 'object' || Array.isArray(defaults)) return [...errors, 'layout.default: must be an object'];
  const settings: readonly string[] = LAYOUT_MODES[mode as LayoutModeName];
  for (const [key, value] of Object.entries(defaults)) {
    if (!settings.includes(key)) errors.push(`layout.default.${key}: not a ${mode} setting (${settings.join(', ')})`);
    else if (LAYOUT_VALUES[key as LayoutSettingName] && !(LAYOUT_VALUES[key as LayoutSettingName] as readonly unknown[]).includes(value)) errors.push(`layout.default.${key}: must be one of ${LAYOUT_VALUES[key as LayoutSettingName]!.join(', ')}`);
    else if (['gap', 'columnGap', 'rowGap'].includes(key) && (typeof value !== 'string' || /[;{}<]|url\(|expression\(/i.test(value))) errors.push(`layout.default.${key}: must be a CSS length, e.g. "16px"`);
  }
  return errors;
}

function partsErrors(parts: unknown): string[] {
  if (!parts || typeof parts !== 'object' || Array.isArray(parts)) return ['parts: must be an object'];
  const errors: string[] = [];
  for (const [name, part] of Object.entries(parts as Record<string, unknown>)) {
    const path = `parts.${name}`;
    if (!/^[a-z][a-z0-9-]*$/.test(name)) errors.push(`${path}: a part name is lowercase letters, digits and hyphens, starting with a letter`);
    if (!part || typeof part !== 'object' || Array.isArray(part)) {
      errors.push(`${path}: must be { title, styles }`);
      continue;
    }
    const { title, styles, ...rest } = part as Record<string, unknown>;
    errors.push(...Object.keys(rest).map((key) => `${path}.${key}: unknown key`));
    if (typeof title !== 'string' || title.trim() === '') errors.push(`${path}.title: must be a non-empty string`);
    if (styles === undefined) errors.push(`${path}.styles: required (a preset or style features, as the element's styles)`);
    else errors.push(...styleErrors(styles as ElementManifest['styles']).map((error) => `${path}.${error}`));
  }
  return errors;
}

function childrenErrors(children: unknown): string[] {
  if (!children || typeof children !== 'object' || Array.isArray(children)) return ['children: must be an object'];
  const { allowed, parent, max } = children as Record<string, unknown>;
  const isTypeList = (types: unknown) => Array.isArray(types) && types.every((type) => typeof type === 'string');
  const errors = Object.keys(children).filter((key) => !['allowed', 'parent', 'max'].includes(key)).map((key) => `children.${key}: unknown key`);
  if (allowed !== undefined && allowed !== null && !isTypeList(allowed)) errors.push('children.allowed: must be null (any type) or a list of element types');
  if (parent !== undefined && parent !== null && (!isTypeList(parent) || (parent as unknown[]).length === 0)) errors.push('children.parent: must be null (anywhere) or a non-empty list of element types');
  if (max !== undefined && max !== null) {
    if (!Number.isInteger(max) || (max as number) < 1) errors.push('children.max: must be an integer of 1 or more');
    else if (allowed === undefined || (Array.isArray(allowed) && allowed.length === 0)) errors.push('children.max: the element takes no children (see children.allowed)');
  }
  return errors;
}

/** Orders by position (none last), then by name. */
export function compareByPosition(a: { position?: number | null; name: string }, b: { position?: number | null; name: string }): number {
  const rank = (position: number | null | undefined) => position ?? Number.POSITIVE_INFINITY;
  return rank(a.position) - rank(b.position) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
}

/** An element definition (as the editor uses it) from a manifest and its behaviour. */
export function definitionFromManifest(manifest: ElementManifest, behaviour: ElementBehaviour): ElementDefinition {
  const defaultProps: Record<string, string | number | boolean> = {};
  const content: ControlDef[] = [];
  for (const [key, prop] of Object.entries(manifest.props)) {
    if (prop.default !== undefined) defaultProps[key] = prop.default;
    const control = contentControl(key, prop);
    if (control) content.push(control);
  }

  const features = resolveElementStyleFeatures(manifest.styles);

  return {
    type: manifest.name,
    label: manifest.title,
    icon: manifest.icon ?? 'box',
    category: manifest.category ?? 'basic',
    inserter: manifest.inserter ?? true,
    position: manifest.position ?? null,
    defaultProps,
    ...(manifest.defaultStyles && { defaultStyles: manifest.defaultStyles }),
    allowedChildren: manifest.children?.allowed === undefined ? [] : manifest.children.allowed,
    allowedParents: manifest.children?.parent ?? null,
    maxChildren: manifest.children?.max ?? null,
    render: behaviour.render,
    styleProperties: [...new Set(Object.values(features).flat())],
    controls: { content, style: styleGroups(features) },
    // Typed in place: the template's first inline HTML prop, or (code-rendered) the first rich-text prop.
    inlineEdit: manifest.template ? templateHtmlProps(manifest.template)[0] : content.find((control) => control.control === 'rich-text')?.key,
    link: manifest.link ?? null,
    layout: manifest.layout ? { mode: manifest.layout.mode, settings: [...LAYOUT_MODES[manifest.layout.mode]], default: { ...manifest.layout.default } } : null,
    parts: Object.entries(manifest.parts ?? {}).map(([name, part]) => {
      const partFeatures = resolveStyleFeatures(part.styles);
      return { name, title: part.title, styleProperties: [...new Set(Object.values(partFeatures).flat())], style: styleGroups(partFeatures) };
    }),
  };
}

/**
 * Shown on the canvas for an element whose editor script did not register a renderer: its title,
 * in a dashed box, so the page can still be edited around it.
 */
export function placeholderRender(title: string): ElementDefinition['render'] {
  return function Placeholder({ attributes, h }: ElementRenderProps) {
    return h('div', { ...attributes, style: { padding: '12px', border: '1px dashed #9ca3af', color: '#6b7280', font: '12px sans-serif' } }, `${title} (no editor preview)`);
  };
}
