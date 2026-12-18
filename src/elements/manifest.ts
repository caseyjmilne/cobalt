import type { Styles } from '../document/types';
import { backgroundGroup, spacingGroup, typographyGroup } from './controlGroups';
import type { ControlDef, ControlGroup, ControlType, ElementDefinition, ElementRenderProps } from './types';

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
  /** In the order their controls show in the Content tab. */
  props: Record<string, PropDef>;
  children?: { allowed?: string[] | null };
  /** Style groups the Style tab shows. */
  styles?: Partial<Record<StyleGroupId, boolean>>;
  defaultStyles?: Styles;
}

export type PropType = 'string' | 'rich-text' | 'enum' | 'url' | 'number' | 'boolean';

export interface PropDef {
  type: PropType;
  label?: string;
  default?: string | number | boolean;
  enum?: string[];
  /** Overrides the control the type gives; "none" hides the prop from the Content tab. */
  control?: Exclude<ControlType, 'number+unit' | 'color' | 'sides'> | 'none';
  responsive?: boolean;
}

export type StyleGroupId = 'typography' | 'spacing' | 'background';

/** The style groups, in the order the Style tab shows them. */
export const STYLE_GROUPS: Record<StyleGroupId, ControlGroup> = {
  typography: typographyGroup,
  spacing: spacingGroup,
  background: backgroundGroup,
};

/** What a manifest leaves to code: rendering on the canvas. */
export interface ElementBehaviour {
  render: ElementDefinition['render'];
}

/** The control a prop type gets in the Content tab. */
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
  };
}

/** Problems with a manifest ("path: message"), as the PHP side reports them; empty when valid. */
export function manifestErrors(manifest: ElementManifest): string[] {
  const errors: string[] = [];
  if (typeof manifest?.name !== 'string' || !/^[a-z][a-z0-9_-]*(\/[a-z][a-z0-9_-]*)?$/.test(manifest.name)) errors.push('name: must be a lowercase name, namespaced for third-party elements (vendor/name)');
  if (typeof manifest?.title !== 'string' || manifest.title.trim() === '') errors.push('title: must be a non-empty string');
  if (!manifest?.props || typeof manifest.props !== 'object' || Array.isArray(manifest.props)) errors.push('props: must be an object');
  for (const group of Object.keys(manifest?.styles ?? {})) {
    if (!(group in STYLE_GROUPS)) errors.push(`styles.${group}: unknown style group`);
  }
  return errors;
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

  const style = (Object.keys(STYLE_GROUPS) as StyleGroupId[]).filter((id) => manifest.styles?.[id]).map((id) => STYLE_GROUPS[id]);

  return {
    type: manifest.name,
    label: manifest.title,
    icon: manifest.icon ?? 'box',
    category: manifest.category ?? 'basic',
    inserter: manifest.inserter ?? true,
    defaultProps,
    ...(manifest.defaultStyles && { defaultStyles: manifest.defaultStyles }),
    allowedChildren: manifest.children?.allowed === undefined ? [] : manifest.children.allowed,
    render: behaviour.render,
    controls: { content, style },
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
